import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BOOKING_TYPES } from '../bookings/payable-booking.interface';
import type { BookingType } from '../bookings/payable-booking.interface';

export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export type PaymentDocument = HydratedDocument<Payment>;

// PAY-01: we store ONLY Stripe's id, amount, currency and status.
// No card numbers are ever stored.
@Schema({ timestamps: true })
export class Payment {
  @Prop({ type: String, enum: BOOKING_TYPES, required: true })
  bookingType: BookingType;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  // In platform currency, e.g. 250.5 (PAY-04)
  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({ type: String, required: true, lowercase: true })
  currency: string;

  // Stripe's PaymentIntent id, e.g. "pi_3Q..."
  @Prop({ type: String, unique: true, sparse: true })
  stripePaymentIntentId?: string;

  @Prop({
    type: String,
    enum: PaymentStatus,
    default: PaymentStatus.PENDING,
    index: true,
  })
  status: PaymentStatus;

  // Short reason shown to the user, e.g. "Your card was declined."
  @Prop({ type: String, default: null })
  failureMessage: string | null;

  // How many times the user tried to pay (first try + retries)
  @Prop({ type: Number, default: 1 })
  attempts: number;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
