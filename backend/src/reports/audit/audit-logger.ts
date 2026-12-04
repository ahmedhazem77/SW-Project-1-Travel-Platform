import type { ClientSession, Types } from 'mongoose';

export interface AuditEntry {
  actorId: Types.ObjectId;
  /** e.g. 'report.dismiss', 'content.hide', 'content.unhide', 'content.delete' */
  action: string;
  targetType: string;
  targetId: Types.ObjectId;
  details?: Record<string, unknown>;
}

/**
 * Records important moderation actions (GEN-07, GEN-10).
 * Abstract class = DI token, so the implementation can be swapped in one line.
 * Bound to Member 1's admin audit log (AdminAuditLogger) in ReportsModule.
 */
export abstract class AuditLogger {
  /** Pass `session` to record the entry in the same transaction as the action. */
  abstract log(entry: AuditEntry, session?: ClientSession): Promise<void>;
}
