import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BOOKING_TYPES } from '../bookings/payable-booking.interface';
import type { BookingType } from '../bookings/payable-booking.interface';

export type PolicyAcceptanceDocument = HydratedDocument<PolicyAcceptance>;

// PAY-02: proof that the user accepted the provider's policies, with a timestamp
@Schema({ timestamps: true })
export class PolicyAcceptance {
  @Prop({ type: String, enum: BOOKING_TYPES, required: true })
  bookingType: BookingType;

  @Prop({ type: Types.ObjectId, required: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  // A copy of the policies at the moment of acceptance
  // (if the airline changes its policy later, we still know what was accepted)
  @Prop({ type: Object, required: true })
  policies: Record<string, unknown>;

  @Prop({ type: Date, required: true, default: () => new Date() })
  acceptedAt: Date;
}

export const PolicyAcceptanceSchema =
  SchemaFactory.createForClass(PolicyAcceptance);

// One acceptance per booking
PolicyAcceptanceSchema.index(
  { bookingType: 1, bookingId: 1 },
  { unique: true },
);
