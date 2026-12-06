import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { BOOKING_TYPES } from '../../payments/gateways/booking-gateway';
import type { BookingType } from '../../payments/gateways/booking-gateway';

// PAY-03: the three refund statuses
export enum RefundStatus {
  PENDING = 'PENDING',
  REFUNDED = 'REFUNDED',
  FAILED = 'FAILED',
}

export enum RefundReason {
  // A booking was cancelled (by the user or the provider).
  // Members 2 and 3 calculate the amount from their tiers.
  CANCELLATION = 'CANCELLATION',
  // Money arrived after the hold expired -> give it all back
  LATE_PAYMENT = 'LATE_PAYMENT',
}

export type RefundDocument = HydratedDocument<Refund>;

@Schema({ timestamps: true })
export class Refund {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Payment', required: true, index: true })
  paymentId: Types.ObjectId;

  @Prop({ type: String, enum: BOOKING_TYPES, required: true })
  bookingType: BookingType;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true })
  bookingId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  // In cents
  @Prop({ type: Number, required: true, min: 1 })
  amountMinor: number;

  @Prop({ type: String, required: true, uppercase: true })
  currency: string;

  @Prop({ type: String, enum: RefundReason, required: true })
  reason: RefundReason;

  // The action id that asked for this refund, e.g.
  // "flight:<bookingId>:refund-request". Unique = never refund twice.
  @Prop({ type: String, unique: true, sparse: true })
  sourceActionId?: string;

  // Stripe's refund id, e.g. "re_3Q..."
  @Prop({ type: String, default: null, index: true })
  stripeRefundId: string | null;

  @Prop({ type: String, enum: RefundStatus, default: RefundStatus.PENDING })
  status: RefundStatus;

  @Prop({ type: String, default: null })
  failureMessage: string | null;
}

export const RefundSchema = SchemaFactory.createForClass(Refund);
