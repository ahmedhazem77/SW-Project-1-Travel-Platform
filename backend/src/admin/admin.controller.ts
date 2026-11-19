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
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AdminService } from './admin.service';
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
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Post('moderators')
  createModerator(
    @Body() dto: CreateModeratorDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.createModerator(dto, admin.userId);
  }

  @Get('accounts')
  listAccounts(@Query() query: QueryUsersDto) {
    return this.adminService.listAccounts(query);
  }

  @Patch('accounts/:id/suspend')
  suspend(@Param('id') id: string, @CurrentUser() admin: AuthUser) {
    return this.adminService.suspend(id, admin.userId);
  }

  @Patch('accounts/:id/reactivate')
  reactivate(@Param('id') id: string, @CurrentUser() admin: AuthUser) {
    return this.adminService.reactivate(id, admin.userId);
  }

  @Post('users/:id/reset-password')
  resetPassword(
    @Param('id') id: string,
    @Body() dto: ResetPasswordDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.resetPassword(id, dto, admin.userId);
  }

  @Patch('providers/:type/:id/deactivate')
  deactivateProvider(
    @Param('type', new ParseEnumPipe(ProviderType)) type: ProviderType,
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.setProviderActive(type, id, false, admin.userId);
  }

  @Patch('providers/:type/:id/reactivate')
  reactivateProvider(
    @Param('type', new ParseEnumPipe(ProviderType)) type: ProviderType,
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.setProviderActive(type, id, true, admin.userId);
  }

  @Get('bookings')
  listBookings(@Query() query: QueryBookingsDto) {
    return this.adminService.listBookings(query);
  }

  @Get('reports')
  listReports(@Query() query: QueryReportsDto) {
    return this.adminService.listReports(query);
  }

  @Patch('reports/:id')
  resolveReport(
    @Param('id') id: string,
    @Body() dto: ResolveReportDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.resolveReport(id, dto, admin.userId);
  }

  @Patch('content/:type/:id/hide')
  hideContent(
    @Param('type', new ParseEnumPipe(ContentType)) type: ContentType,
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.hideContent(type, id, admin.userId);
  }

  @Delete('content/:type/:id')
  deleteContent(
    @Param('type', new ParseEnumPipe(ContentType)) type: ContentType,
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.adminService.deleteContent(type, id, admin.userId);
  }

  @Get('audit-logs')
  listAuditLogs(@Query() query: QueryAuditLogsDto) {
    return this.adminService.listAuditLogs(query);
  }
}
