import {
  BadRequestException,
  Body,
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
import {
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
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
  ) {}

  @ApiOperation({ summary: 'Register a traveler account (ACC-01)' })
  @ApiResponse({ status: 201, description: 'Account created' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 409, description: 'Email already registered' })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @ApiOperation({
    summary: 'Verify an email address from the emailed link (ACC-02)',
  })
  @ApiQuery({ name: 'token', required: true })
  @ApiResponse({ status: 200, description: 'Email verified' })
  @ApiResponse({
    status: 400,
    description: 'Token missing, invalid, expired or already used',
  })
  @Get('verify-email')
  verifyEmail(@Query('token') token?: string) {
    if (typeof token !== 'string' || !token) {
      throw new BadRequestException('Invalid or expired verification link');
    }
    return this.authService.verifyEmail(token);
  }

  @ApiOperation({ summary: 'Request a password reset email (ACC-07)' })
  @ApiResponse({
    status: 200,
    description: 'Same response whether or not the email is registered',
  })
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  @ApiOperation({
    summary: 'Set a new password with an emailed token (ACC-07)',
  })
  @ApiResponse({ status: 200, description: 'Password reset; sessions revoked' })
  @ApiResponse({
    status: 400,
    description: 'Invalid, expired or used token, or weak password',
  })
  @Post('reset-password')
  @HttpCode(200)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.password);
  }

  @ApiOperation({ summary: 'Log in and set auth cookies (ACC-04, ACC-05)' })
  @ApiResponse({
    status: 200,
    description: 'Logged in; access and refresh cookies set',
  })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  @ApiResponse({ status: 403, description: 'Account suspended' })
  @ApiResponse({
    status: 423,
    description: 'Account temporarily locked after repeated failed logins',
  })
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

  @ApiOperation({ summary: 'Rotate the refresh token and reissue cookies' })
  @ApiResponse({ status: 200, description: 'Token refreshed' })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid or expired refresh token',
  })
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

  @ApiOperation({ summary: 'Log out and clear auth cookies (ACC-06)' })
  @ApiResponse({
    status: 200,
    description: 'Logged out; always succeeds, even without a valid session',
  })
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(
      req.cookies?.[REFRESH_COOKIE],
      req.cookies?.[ACCESS_COOKIE],
    );
    clearAuthCookies(res);
    return { message: 'Logged out' };
  }

  @ApiOperation({ summary: 'Change the current password (ACC-08)' })
  @ApiResponse({ status: 200, description: 'Password changed' })
  @ApiResponse({
    status: 400,
    description: 'Validation failed or current password is incorrect',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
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

  @ApiOperation({ summary: 'Get the authenticated account (ACC-04, ACC-19)' })
  @ApiResponse({ status: 200, description: 'Current account' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @Get('me')
  @ApiCookieAuth(ACCESS_COOKIE)
  @UseGuards(JwtAuthGuard)
  @SkipPasswordChange()
  me(@CurrentUser() user: AuthUser) {
    return this.usersService.findById(user.userId);
  }
}
