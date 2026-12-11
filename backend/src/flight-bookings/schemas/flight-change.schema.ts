import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import {
  AcceptedPolicy,
  AcceptedPolicySchema,
  BookingLeg,
  BookingLegSchema,
  ExtraBaggage,
  ExtraBaggageSchema,
} from './flight-booking.schema';

export type FlightChangeDocument = HydratedDocument<FlightChange>;

export enum FlightChangeStatus {
  PENDING_PAYMENT = 'pending_payment',
  APPLIED = 'applied',
  EXPIRED = 'expired',
}

// FLT-27: one request to move a leg of a confirmed booking to another flight.
// When the new flight costs more it waits here, with the new seats held, until
// the difference is paid. A change that costs the same or less is applied at once.
@Schema({ timestamps: true, collection: 'flightChanges' })
export class FlightChange {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'FlightBooking', required: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: Number, required: true })
  legIndex!: number;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Flight', required: true })
  fromFlightId!: Types.ObjectId;

  @Prop({ type: BookingLegSchema, required: true })
  newLeg!: BookingLeg;

  // the booking's whole baggage list as it will be after the change
  @Prop({ type: [ExtraBaggageSchema], default: [] })
  baggage!: ExtraBaggage[];

  // new leg price minus old leg price; positive means the user pays
  @Prop({ type: Number, required: true })
  differenceMinor!: number;

  @Prop({ type: Number, required: true })
  fareDeltaMinor!: number;

  @Prop({ type: Number, required: true })
  baggageDeltaMinor!: number;

  @Prop({ type: String, required: true })
  currency!: string;

  @Prop({ type: String, enum: Object.values(FlightChangeStatus), default: FlightChangeStatus.PENDING_PAYMENT })
  status!: FlightChangeStatus;

  @Prop({ type: Date, required: true })
  paymentDeadline!: Date;

  @Prop({ type: AcceptedPolicySchema, default: () => ({ acceptedAt: null }) })
  acceptedPolicy!: AcceptedPolicy;

  @Prop({ type: String }) paymentId?: string;
  @Prop({ type: String }) expiryReason?: string;

  createdAt?: Date;
}

export const FlightChangeSchema = SchemaFactory.createForClass(FlightChange);
FlightChangeSchema.index(
  { bookingId: 1 },
  { unique: true, partialFilterExpression: { status: FlightChangeStatus.PENDING_PAYMENT } },
);
FlightChangeSchema.index({ status: 1, paymentDeadline: 1 });
