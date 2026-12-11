import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../enums/role.enum';
import { ACCESS_COOKIE } from '../auth/cookie.util';
import { AdminAnalyticsService } from './admin-analytics.service';
import { QueryAnalyticsDto } from './dto/query-analytics.dto';

@ApiTags('admin')
@ApiCookieAuth(ACCESS_COOKIE)
@ApiResponse({ status: 401, description: 'Not signed in' })
@ApiResponse({ status: 403, description: 'Admin role required' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin/analytics')
export class AdminAnalyticsController {
  constructor(private readonly analytics: AdminAnalyticsService) {}

  @Get()
  @ApiOperation({ summary: 'Bookings and revenue per provider over a period (BON-01)' })
  @ApiResponse({ status: 400, description: 'Invalid period' })
  get(@Query() query: QueryAnalyticsDto) {
    return this.analytics.analytics(query);
  }
}
