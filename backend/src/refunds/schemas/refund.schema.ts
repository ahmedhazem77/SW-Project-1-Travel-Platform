import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BOOKING_TYPES } from '../../payments/bookings/payable-booking.interface';
import type { BookingType } from '../../payments/bookings/payable-booking.interface';

// PAY-03: the three refund statuses
export enum RefundStatus {
  PENDING = 'PENDING',
  REFUNDED = 'REFUNDED',
  FAILED = 'FAILED',
}

export enum RefundReason {
  USER_CANCELLATION = 'USER_CANCELLATION', // uses provider tiers
  PROVIDER_CANCELLATION = 'PROVIDER_CANCELLATION', // always 100%
}

export type RefundDocument = HydratedDocument<Refund>;

@Schema({ timestamps: true })
export class Refund {
  @Prop({ type: Types.ObjectId, ref: 'Payment', required: true, index: true })
  paymentId: Types.ObjectId;

  @Prop({ type: String, enum: BOOKING_TYPES, required: true })
  bookingType: BookingType;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({ type: String, required: true, lowercase: true })
  currency: string;

  // Which percentage was applied, e.g. 50 (so the user can see why)
  @Prop({ type: Number, required: true, min: 0, max: 100 })
  refundPercent: number;

  @Prop({ type: String, enum: RefundReason, required: true })
  reason: RefundReason;

  // Stripe's refund id, e.g. "re_3Q..."
  @Prop({ type: String, default: null })
  stripeRefundId: string | null;

  @Prop({
    type: String,
    enum: RefundStatus,
    default: RefundStatus.PENDING,
  })
  status: RefundStatus;

  @Prop({ type: String, default: null })
  failureMessage: string | null;
}

export const RefundSchema = SchemaFactory.createForClass(Refund);
