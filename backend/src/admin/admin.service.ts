import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { UsersService } from '../users/users.service';
import { Role } from '../enums/role.enum';
import { QueryUsersDto } from '../users/dto/query-users.dto';
import { ModeratorAssignmentsService } from './moderator-assignments.service';
import { ProviderType } from '../enums/provider-type.enum';
import { AuditService } from './audit.service';
import { AuditAction } from '../enums/audit-action.enum';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto';
import { AdminIntegrationsService } from './admin-integrations.service';
import { ContentType } from './enums/content-type.enum';
import { MailService } from '../notifications/mail.service';
import { CreateModeratorDto } from './dto/create-moderator.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { QueryBookingsDto } from './dto/query-bookings.dto';
import { QueryReportsDto } from './dto/query-reports.dto';
import { ResolveReportDto } from './dto/resolve-report.dto';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly assignmentsService: ModeratorAssignmentsService,
    private readonly auditService: AuditService,
    private readonly integrations: AdminIntegrationsService,
    private readonly mailService: MailService,
  ) {}

  async createModerator(dto: CreateModeratorDto, adminId: string) {
    const providerType =
      dto.role === Role.HOTEL_MODERATOR
        ? ProviderType.HOTEL
        : ProviderType.AIRLINE;

    if (!(await this.integrations.providerExists(providerType, dto.providerId))) {
      throw new NotFoundException(`${providerType} not found`);
    }

    const user = await this.usersService.create({
      name: dto.name,
      email: dto.email,
      password: dto.temporaryPassword,
      role: dto.role,
      mustChangePassword: true,
    });
    try {
      await this.assignmentsService.create(user.id, providerType, dto.providerId);
      await this.auditService.log({
        actorId: adminId,
        action: AuditAction.MODERATOR_CREATED,
        targetType: 'user',
        targetId: user.id,
        details: { role: dto.role, providerType, providerId: dto.providerId },
      });
    } catch (err) {
      // No half-created moderator: drop the account and any assignment.
      await this.assignmentsService.removeForUser(user.id);
      await this.usersService.remove(user.id);
      throw err;
    }
    // Fire-and-forget: a mail problem must not fail or undo the creation
    void this.mailService.send(
      user.email,
      'You have been invited as a moderator',
      `Hello ${dto.name}, an administrator created a ${dto.role} account for you. Sign in with this email and the temporary password you were given; you must change it on first login.`,
    ).catch(() => undefined);
    return user;
  }

  listAccounts(query: QueryUsersDto) {
    return this.usersService.findAll(query);
  }

  /** State has already changed: a notification failure is logged, never surfaced. */
  private async notifyBestEffort(
    ...args: Parameters<AdminIntegrationsService['notify']>
  ): Promise<void> {
    try {
      await this.integrations.notify(...args);
    } catch (err) {
      this.logger.warn(
        `Notification '${args[1]}' to ${args[0]} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async suspend(targetId: string, adminId: string) {
    const user = await this.usersService.suspend(targetId);
    await this.auditService.log({
      actorId: adminId,
      action: AuditAction.USER_SUSPENDED,
      targetType: 'user',
      targetId,
    });
    await this.notifyBestEffort(
      targetId,
      'account_suspended',
      'Account suspended',
      'Your account has been suspended by an administrator.',
    );
    return user;
  }

  async reactivate(targetId: string, adminId: string) {
    const user = await this.usersService.reactivate(targetId);
    await this.auditService.log({
      actorId: adminId,
      action: AuditAction.USER_REACTIVATED,
      targetType: 'user',
      targetId,
    });
    await this.notifyBestEffort(
      targetId,
      'account_reactivated',
      'Account reactivated',
      'Your account has been reactivated.',
    );
    return user;
  }

  async resetPassword(targetId: string, dto: ResetPasswordDto, adminId: string) {
    const generated = !dto.temporaryPassword;
    const temporaryPassword =
      dto.temporaryPassword ?? `${randomBytes(6).toString('hex')}Aa1`;

    await this.usersService.setTemporaryPassword(targetId, temporaryPassword);
    await this.auditService.log({
      actorId: adminId,
      action: AuditAction.PASSWORD_RESET,
      targetType: 'user',
      targetId,
    });

    return generated
      ? { message: 'Password reset', temporaryPassword }
      : { message: 'Password reset' };
  }

  async setProviderActive(
    type: ProviderType,
    providerId: string,
    active: boolean,
    adminId: string,
  ) {
    if (!(await this.integrations.providerExists(type, providerId))) {
      throw new NotFoundException(`${type} not found`);
    }

    await this.integrations.setProviderStatus(
      type,
      providerId,
      active ? 'active' : 'inactive',
      adminId,
    );
    await this.auditService.log({
      actorId: adminId,
      action: active
        ? AuditAction.PROVIDER_REACTIVATED
        : AuditAction.PROVIDER_DEACTIVATED,
      targetType: type,
      targetId: providerId,
    });

    const moderators = await this.assignmentsService.findActiveByProvider(
      type,
      providerId,
    );
    await Promise.all(
      moderators.map((m) =>
        this.notifyBestEffort(
          m.userId.toString(),
          active ? 'provider_reactivated' : 'provider_deactivated',
          active ? 'Provider reactivated' : 'Provider deactivated',
          `Your ${type} has been ${active ? 'reactivated' : 'deactivated'} by an administrator.`,
        ),
      ),
    );

    return { message: `${type} ${active ? 'reactivated' : 'deactivated'}` };
  }

  listBookings(query: QueryBookingsDto) {
    return this.integrations.listBookings(query);
  }

  listReports(query: QueryReportsDto) {
    return this.integrations.listReports(query);
  }

  /** Moderation audits itself in the same transaction (see AdminAuditLogger). */
  async resolveReport(reportId: string, dto: ResolveReportDto, adminId: string) {
    await this.integrations.resolveReport(reportId, dto.action, adminId);
    return { message: `Report ${dto.action} applied` };
  }

  async hideContent(type: ContentType, id: string, adminId: string) {
    await this.integrations.hideContent(type, id, adminId);
    return { message: 'Content hidden' };
  }

  async deleteContent(type: ContentType, id: string, adminId: string) {
    await this.integrations.deleteContent(type, id, adminId);
    return { message: 'Content deleted' };
  }

  listAuditLogs(query: QueryAuditLogsDto) {
    return this.auditService.findAll(query);
  }
}
