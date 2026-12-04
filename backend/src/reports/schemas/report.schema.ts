import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { USER_MODEL_NAME } from '../../common/user-directory';
import {
  ModerationAction,
  ReportCloseReason,
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from '../reports.constants';

/**
 * Copy of the reported content taken when the report is created, so admins can
 * still see what was reported after the content is edited or deleted.
 */
@Schema({ _id: false })
export class ReportSnapshot {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: USER_MODEL_NAME, required: true })
  authorId: Types.ObjectId;

  /** Post title (null for comments). */
  @Prop({ type: String, default: null })
  title: string | null;

  /** First 200 characters of the content. */
  @Prop({ type: String, required: true })
  excerpt: string;
}
export const ReportSnapshotSchema = SchemaFactory.createForClass(ReportSnapshot);

export type ReportDocument = HydratedDocument<Report>;

/**
 * A user's report about a post, comment or (later) hotel review.
 * targetId is a plain ObjectId (not a `ref`) because it can point to different
 * collections depending on targetType.
 */
@Schema({ timestamps: true, collection: 'reports' })
export class Report {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: USER_MODEL_NAME, required: true })
  reporter: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(ReportTargetType), required: true })
  targetType: ReportTargetType;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  targetId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(ReportReason), required: true })
  reason: ReportReason;

  @Prop({ type: String, default: null })
  description: string | null;

  @Prop({ type: ReportSnapshotSchema, required: true })
  snapshot: ReportSnapshot;

  @Prop({ type: String, enum: Object.values(ReportStatus), default: ReportStatus.PENDING })
  status: ReportStatus;

  /** Set when an admin resolves it (dismiss / hide / delete). */
  @Prop({ type: String, enum: [...Object.values(ModerationAction), null], default: null })
  action: ModerationAction | null;

  /** Set when the report was closed automatically (status = closed). */
  @Prop({ type: String, enum: [...Object.values(ReportCloseReason), null], default: null })
  closeReason: ReportCloseReason | null;

  /** Optional admin note. Not shown to the reporter. */
  @Prop({ type: String, default: null })
  resolutionNote: string | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: USER_MODEL_NAME, default: null })
  resolvedBy: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  resolvedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const ReportSchema = SchemaFactory.createForClass(Report);

/**
 * GEN-09: one report per user per piece of content, ever (any status). A unique
 * index rejects duplicates even under concurrent requests. Databases that
 * already hold duplicate reports cannot build it: Mongoose logs the failure and
 * the app keeps running (the service also checks before inserting), so remove
 * old duplicates to enable the index.
 */
ReportSchema.index(
  { reporter: 1, targetType: 1, targetId: 1 },
  { unique: true, name: 'one_report_per_user_per_item' },
);
/** Admin queue: newest pending first, filtered by status/type. */
ReportSchema.index({ status: 1, targetType: 1, createdAt: -1 });
/** Closing all pending reports of one piece of content. */
ReportSchema.index({ targetType: 1, targetId: 1, status: 1 });
/** GET /reports/mine */
ReportSchema.index({ reporter: 1, createdAt: -1 });
