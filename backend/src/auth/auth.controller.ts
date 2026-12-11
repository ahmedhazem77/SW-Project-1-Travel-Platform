import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Query,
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
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordWithTokenDto } from './dto/reset-password.dto';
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

  @Get('verify-email')
  async verifyEmail(@Query('token') token?: string) {
    if (!token) throw new BadRequestException('Token is required');
    await this.authService.verifyEmail(token);
    return { message: 'Email verified' };
  }

  @Post('resend-verification')
  @HttpCode(200)
  @ApiCookieAuth(ACCESS_COOKIE)
  @UseGuards(JwtAuthGuard)
  @SkipPasswordChange()
  async resendVerification(@CurrentUser() user: AuthUser) {
    const profile = await this.usersService.findById(user.userId);
    if (profile.emailVerified !== false) {
      throw new ConflictException('Email is already verified');
    }
    await this.authService.sendVerification(profile);
    return { message: 'Verification email sent' };
  }

  @Post('forgot-password')
  @HttpCode(200)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.forgotPassword(dto.email);
    return { message: 'If that email is registered, a reset link has been sent' };
  }

  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body() dto: ResetPasswordWithTokenDto) {
    await this.authService.resetPassword(dto.token, dto.newPassword);
    return { message: 'Password updated' };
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
