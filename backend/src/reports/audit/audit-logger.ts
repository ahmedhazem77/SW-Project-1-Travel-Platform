import { Injectable } from '@nestjs/common';
import { InjectModel, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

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
 *
 * TODO: integrate with Member 1. When their audit-log service exists, bind
 * AuditLogger to an adapter that calls it (ReportsModule providers), and the
 * temporary collection below can be dropped.
 */
export abstract class AuditLogger {
  /** Pass `session` to record the entry in the same transaction as the action. */
  abstract log(entry: AuditEntry, session?: ClientSession): Promise<void>;
}

/** TEMP storage for audit entries until Member 1's audit log exists. */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'moderation_audit_logs' })
export class ModerationAuditLog {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true })
  actorId: Types.ObjectId;

  @Prop({ type: String, required: true })
  action: string;

  @Prop({ type: String, required: true })
  targetType: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  targetId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  details: Record<string, unknown>;

  createdAt: Date;
}
export const ModerationAuditLogSchema = SchemaFactory.createForClass(ModerationAuditLog);
ModerationAuditLogSchema.index({ createdAt: -1 });

/** TEMP implementation: writes to Member 6's own `moderation_audit_logs` collection. */
@Injectable()
export class MongoAuditLogger extends AuditLogger {
  constructor(@InjectModel(ModerationAuditLog.name) private readonly logs: Model<ModerationAuditLog>) {
    super();
  }

  async log(entry: AuditEntry, session?: ClientSession): Promise<void> {
    await this.logs.create([{ ...entry, details: entry.details ?? {} }], { session });
  }
}
