import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

// GEN-01: the events that create an in-app notification
export enum NotificationType {
  BOOKING_CONFIRMED = 'BOOKING_CONFIRMED',
  BOOKING_CANCELLED = 'BOOKING_CANCELLED',
  BOOKING_EXPIRED = 'BOOKING_EXPIRED',
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  REFUND_UPDATE = 'REFUND_UPDATE',
  FLIGHT_SCHEDULE_CHANGED = 'FLIGHT_SCHEDULE_CHANGED',
  FLIGHT_CHANGED = 'FLIGHT_CHANGED',
  FLIGHT_CANCELLED = 'FLIGHT_CANCELLED',
  ACCOUNT_SUSPENDED = 'ACCOUNT_SUSPENDED',
  ACCOUNT_REACTIVATED = 'ACCOUNT_REACTIVATED',
  PROVIDER_DEACTIVATED = 'PROVIDER_DEACTIVATED',
  PROVIDER_REACTIVATED = 'PROVIDER_REACTIVATED',
    // Member 6 (blog & community)
  POST_COMMENTED = 'POST_COMMENTED',
  CONTENT_HIDDEN = 'CONTENT_HIDDEN',
  CONTENT_DELETED = 'CONTENT_DELETED',
  CONTENT_RESTORED = 'CONTENT_RESTORED',
  REPORT_RESOLVED = 'REPORT_RESOLVED',
}

export type NotificationDocument = HydratedDocument<Notification>;

// timestamps: true -> MongoDB adds createdAt and updatedAt automatically
@Schema({ timestamps: true })
export class Notification {
  // Who receives the notification
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: NotificationType, required: true })
  type: NotificationType;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, required: true, trim: true })
  message: string;

  // Extra info, e.g. { bookingId: '...', bookingType: 'flight' }
  @Prop({ type: Object, default: {} })
  data: Record<string, unknown>;

  @Prop({ type: Boolean, default: false })
  isRead: boolean;

  @Prop({ type: Date, default: null })
  readAt: Date | null;

  // Id of the action that created it, e.g. "flight:<id>:confirmation-notification".
  // Unique = the same action can never create two notifications.
  @Prop({ type: String, unique: true, sparse: true })
  sourceKey?: string;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);

// Makes "my notifications, newest first" queries fast
NotificationSchema.index({ userId: 1, createdAt: -1 });
