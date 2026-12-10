import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { ModeratorAssignmentsService } from '../admin/moderator-assignments.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { SkipPasswordChange } from './decorators/skip-password-change.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import type { AuthUser } from './auth.types';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearAuthCookies,
  setAuthCookies,
} from './cookie.util';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
    private readonly assignments: ModeratorAssignmentsService,
  ) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, accessToken, refreshToken } =
      await this.authService.login(dto);
    setAuthCookies(res, accessToken, refreshToken);
    return user;
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, refreshToken } = await this.authService.refresh(
      req.cookies?.[REFRESH_COOKIE],
    );
    setAuthCookies(res, accessToken, refreshToken);
    return { message: 'Token refreshed' };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(
  req.cookies?.[REFRESH_COOKIE],
  req.cookies?.[ACCESS_COOKIE],
);
    clearAuthCookies(res);
    return { message: 'Logged out' };
  }

  @Patch('change-password')
  @ApiCookieAuth(ACCESS_COOKIE)
  @UseGuards(JwtAuthGuard)
  @SkipPasswordChange()
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.usersService.changePassword(
      user.userId,
      dto.currentPassword,
      dto.newPassword,
      user.sessionId,
    );
    return { message: 'Password changed' };
  }

  @Get('me')
  @ApiCookieAuth(ACCESS_COOKIE)
  @UseGuards(JwtAuthGuard)
  @SkipPasswordChange()
  async me(@CurrentUser() user: AuthUser) {
    const profile = await this.usersService.findById(user.userId);
    const assignment = await this.assignments.findActiveByUserId(user.userId);
    if (!assignment) return profile;
    return {
      ...profile.toJSON(),
      providerType: assignment.providerType,
      providerId: assignment.providerId.toString(),
    };
  }
}
