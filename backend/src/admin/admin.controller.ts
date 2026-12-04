import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { AnalyticsService } from './analytics.service';
import { AnalyticsDto, QueryAnalyticsDto } from './dto/analytics.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/auth.types';
import { Role } from '../enums/role.enum';
import { QueryUsersDto } from '../users/dto/query-users.dto';
import { ProviderType } from '../enums/provider-type.enum';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto';
import { ContentType } from './enums/content-type.enum';
import { CreateModeratorDto } from './dto/create-moderator.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { QueryBookingsDto } from './dto/query-bookings.dto';
import { QueryReportsDto } from './dto/query-reports.dto';
import { ResolveReportDto } from './dto/resolve-report.dto';
import { ACCESS_COOKIE } from '../auth/cookie.util';

@ApiTags('admin')
@ApiCookieAuth(ACCESS_COOKIE)
@ApiResponse({ status: 401, description: 'Not signed in' })
@ApiResponse({ status: 403, description: 'Admin role required' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly analytics: AnalyticsService,
  ) {}

  @Get('analytics')
  @ApiOperation({ summary: 'Bookings and revenue per airline and hotel for a period (BON-01)',
    description:
      'Bookings confirmed between from and to (inclusive instants), including ones cancelled later. Refunded counts refunds with status REFUNDED for those bookings, even if made after the period. One row per provider and currency.',
  })
  @ApiResponse({ status: 200, type: AnalyticsDto })
  @ApiResponse({ status: 400, description: 'Invalid dates or from after to' })
  getAnalytics(@Query() query: QueryAnalyticsDto) {
    return this.analytics.revenue(query.from, query.to);
  }

  @Post('moderators')
  @ApiOperation({ summary: 'Create a hotel/airline moderator for a provider (ACC-13)' })
  @ApiResponse({ status: 201, description: 'Created' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Conflict' })
  createModerator(
    @Body() dto: CreateModeratorDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.createModerator(dto, admin.userId);
  }

  @Get('accounts')
  @ApiOperation({ summary: 'List accounts (ACC-14)' })
  @ApiResponse({ status: 200, description: 'Paginated accounts' })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  listAccounts(@Query() query: QueryUsersDto) {
    return this.adminService.listAccounts(query);
  }

  @Patch('accounts/:id/suspend')
  @ApiOperation({ summary: 'Suspend an account (ACC-15, ACC-16)' })
  @ApiResponse({ status: 200, description: 'Account suspended; the user is notified on a best-effort basis' })
  @ApiResponse({ status: 400, description: 'Invalid id' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Cannot suspend this account' })
  suspend(@Param('id') id: string, @CurrentUser() admin: AuthUser) {
    return this.adminService.suspend(id, admin.userId);
  }

  @Patch('accounts/:id/reactivate')
  @ApiOperation({ summary: 'Reactivate an account (ACC-15, ACC-16)' })
  @ApiResponse({ status: 200, description: 'Account reactivated; the user is notified on a best-effort basis' })
  @ApiResponse({ status: 400, description: 'Invalid id' })
  @ApiResponse({ status: 404, description: 'Not found' })
  reactivate(@Param('id') id: string, @CurrentUser() admin: AuthUser) {
    return this.adminService.reactivate(id, admin.userId);
  }

  @Post('users/:id/reset-password')
  @ApiOperation({ summary: 'Reset a user password (ACC-07a)' })
  @ApiResponse({ status: 201, description: 'Password reset; a generated temporary password is returned only when none was supplied' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 404, description: 'Not found' })
  resetPassword(
    @Param('id') id: string,
    @Body() dto: ResetPasswordDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.resetPassword(id, dto, admin.userId);
  }

  @Patch('providers/:type/:id/deactivate')
  @ApiOperation({ summary: 'Deactivate a hotel or airline (ACC-15)' })
  @ApiResponse({ status: 200, description: 'Provider deactivated; moderators are notified on a best-effort basis' })
  @ApiResponse({ status: 400, description: 'Invalid provider type' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Provider state conflict' })
  deactivateProvider(
    @Param('type', new ParseEnumPipe(ProviderType)) type: ProviderType,
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.setProviderActive(type, id, false, admin.userId);
  }

  @Patch('providers/:type/:id/reactivate')
  @ApiOperation({ summary: 'Reactivate a hotel or airline (ACC-15)' })
  @ApiResponse({ status: 200, description: 'Provider reactivated; moderators are notified on a best-effort basis' })
  @ApiResponse({ status: 400, description: 'Invalid provider type' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Provider state conflict' })
  reactivateProvider(
    @Param('type', new ParseEnumPipe(ProviderType)) type: ProviderType,
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.setProviderActive(type, id, true, admin.userId);
  }

  @Get('bookings')
  @ApiOperation({ summary: 'List flight and hotel bookings (ACC-17)',
    description:
      'With type=flight or type=hotel the body is one page of that type. Without type the body is { flights, hotels }, one page of each.',
  })
  @ApiResponse({ status: 200, description: 'One page of bookings, or { flights, hotels } when no type is given' })
  @ApiResponse({ status: 400, description: 'Invalid type, status, dates or page' })
  listBookings(@Query() query: QueryBookingsDto) {
    return this.adminService.listBookings(query);
  }

  @Get('reports')
  @ApiOperation({ summary: 'List content reports (open or resolved) (GEN-09, GEN-10)' })
  @ApiResponse({ status: 200, description: 'Paginated reports' })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  listReports(@Query() query: QueryReportsDto) {
    return this.adminService.listReports(query);
  }

  @Patch('reports/:id')
  @ApiOperation({ summary: 'Dismiss a report, or hide/delete its content (GEN-10)' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 404, description: 'Not found' })
  @ApiResponse({ status: 409, description: 'Conflict' })
  resolveReport(
    @Param('id') id: string,
    @Body() dto: ResolveReportDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.resolveReport(id, dto, admin.userId);
  }

  @Patch('content/:type/:id/hide')
  @ApiOperation({ summary: 'Hide reported content (post, comment, review) (GEN-10)' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 404, description: 'Not found' })
  hideContent(
    @Param('type', new ParseEnumPipe(ContentType)) type: ContentType,
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.hideContent(type, id, admin.userId);
  }

  @Delete('content/:type/:id')
  @ApiOperation({ summary: 'Delete content (post, comment, review) (GEN-10)' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 404, description: 'Not found' })
  deleteContent(
    @Param('type', new ParseEnumPipe(ContentType)) type: ContentType,
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.deleteContent(type, id, admin.userId);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'List the audit log (GEN-07)' })
  @ApiResponse({ status: 200, description: 'Paginated audit entries' })
  @ApiResponse({ status: 400, description: 'Invalid query' })
  listAuditLogs(@Query() query: QueryAuditLogsDto) {
    return this.adminService.listAuditLogs(query);
  }
}
