import { Injectable } from '@nestjs/common';
import type { ClientSession } from 'mongoose';
import { AuditAction } from '../enums/audit-action.enum';
import {
  AuditEntry as ModerationAuditEntry,
  AuditLogger,
} from '../reports/audit/audit-logger';
import { AuditService } from './audit.service';

/** Moderation action names (Member 6) mapped to the admin audit log's actions. */
const ACTIONS: Record<string, AuditAction> = {
  'report.dismiss': AuditAction.REPORT_RESOLVED,
  'content.hide': AuditAction.CONTENT_HIDDEN,
  'content.unhide': AuditAction.CONTENT_UNHIDDEN,
  'content.delete': AuditAction.CONTENT_DELETED,
};

/** Writes moderation audit entries into the admin audit log, in the moderation transaction. */
@Injectable()
export class AdminAuditLogger extends AuditLogger {
  constructor(private readonly audit: AuditService) {
    super();
  }

  async log(entry: ModerationAuditEntry, session?: ClientSession): Promise<void> {
    const action = ACTIONS[entry.action];
    if (!action) throw new Error(`Unmapped moderation audit action: ${entry.action}`);
    await this.audit.log(
      {
        actorId: entry.actorId.toString(),
        action,
        targetType: entry.targetType,
        targetId: entry.targetId.toString(),
        details: { ...entry.details, moderationAction: entry.action },
      },
      session,
    );
  }
}
