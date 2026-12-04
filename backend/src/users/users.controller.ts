import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { DeactivateAccountDto } from './dto/deactivate-account.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.types';
import { ACCESS_COOKIE, clearAuthCookies } from '../auth/cookie.util';

@ApiTags('users')
@ApiCookieAuth(ACCESS_COOKIE)
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiOperation({ summary: 'Get own profile (ACC-11)' })
  @ApiResponse({ status: 200, description: 'Profile' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @Get('me')
  getProfile(@CurrentUser() user: AuthUser) {
    return this.usersService.findById(user.userId);
  }

  @ApiOperation({ summary: 'Update own profile (ACC-09)' })
  @ApiResponse({ status: 200, description: 'Updated profile' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @Patch('me')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(user.userId, dto);
  }

  @ApiOperation({ summary: 'Deactivate own account (ACC-12)' })
  @ApiResponse({ status: 200, description: 'Account deactivated' })
  @ApiResponse({ status: 400, description: 'Admin accounts cannot be deactivated' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 409,
    description: 'Already deactivated, or upcoming confirmed bookings exist',
  })
  @ApiResponse({
    status: 503,
    description: 'Booking check unavailable; the account is left unchanged',
  })
  @Delete('me')
  @HttpCode(200)
  async deactivate(
    @CurrentUser() user: AuthUser,
    @Body() _dto: DeactivateAccountDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.usersService.deactivateSelf(user.userId);
    clearAuthCookies(res);
    return { message: 'Account deactivated' };
  }
}
