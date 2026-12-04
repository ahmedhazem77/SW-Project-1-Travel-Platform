import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BOOKING_TYPES } from '../gateways/booking-gateway';
import type { BookingType } from '../gateways/booking-gateway';

export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export type PaymentDocument = HydratedDocument<Payment>;

// PAY-01: we store ONLY Stripe's id, amount, currency and status
// (plus which booking/user it belongs to). No card data, ever.
@Schema({ timestamps: true })
export class Payment {
  @Prop({ type: String, enum: BOOKING_TYPES, required: true })
  bookingType: BookingType;

  @Prop({ type: Types.ObjectId, required: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  // In cents (minor units), like Members 2 and 3: 25050 = 250.50
  @Prop({ type: Number, required: true, min: 1 })
  amountMinor: number;

  // Platform currency in capitals, e.g. "USD" (PAY-04)
  @Prop({ type: String, required: true, uppercase: true })
  currency: string;

  // Stripe's PaymentIntent id, e.g. "pi_3Q..."
  @Prop({ type: String, unique: true, sparse: true })
  stripePaymentIntentId?: string;

  @Prop({
    type: String,
    enum: PaymentStatus,
    default: PaymentStatus.PENDING,
  })
  status: PaymentStatus;

  // Short reason shown to the user, e.g. "Your card was declined."
  @Prop({ type: String, default: null })
  failureMessage: string | null;

  // First try + retries
  @Prop({ type: Number, default: 1 })
  attempts: number;

  // True once the booking module (Member 2/3) has handled this successful
  // payment (confirmed the booking, or asked us to refund a late payment)
  @Prop({ type: Boolean, default: false })
  bookingSettled: boolean;

  // ── Safety fields (no card data) ──

  // Total of all refunds that are PENDING or REFUNDED, in cents.
  // Increased in ONE atomic database step before calling Stripe, so two
  // refunds at the same moment can never go above amountMinor.
  @Prop({ type: Number, default: 0, min: 0 })
  refundedMinor: number;

  // A short "lock" while one request confirms the booking with
  // Members 2/3, so the webhook, GET and the background job never
  // settle the same payment at the same time.
  @Prop({ type: Date, default: null })
  settleLockUntil: Date | null;

  // How many times settling with the booking module failed (for the job)
  @Prop({ type: Number, default: 0 })
  settleAttempts: number;

  @Prop({ type: String, default: null })
  lastSettleError: string | null;

  // Set when the job stopped retrying: a succeeded charge whose booking was
  // never confirmed. A person must look at it (query: reconcileGaveUpAt set).
  @Prop({ type: Date, default: null })
  reconcileGaveUpAt: Date | null;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);

// Lets the background job quickly find stuck payments
PaymentSchema.index({ status: 1, bookingSettled: 1, updatedAt: 1 });

// Only ONE active payment per booking (stops double charging,
// even if two requests arrive at the same moment)
PaymentSchema.index(
  { bookingType: 1, bookingId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: {
        $in: [
          PaymentStatus.PENDING,
          PaymentStatus.SUCCEEDED,
          PaymentStatus.FAILED,
        ],
      },
    },
  },
);
