import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { CancellationTier, CancellationTierSchema } from '../../airlines/schemas/airline.schema';
import type { FlightActionKind } from '../../flights/flight-dependencies';
import { CabinClass } from '../../flights/schemas/flight.schema';
import { PassengerCounts, PassengerCountsSchema } from './flight-hold.schema';

export type FlightBookingDocument = HydratedDocument<FlightBooking>;

// Same names the team agreed on in the DB design.
export enum FlightBookingStatus {
  PENDING_PAYMENT = 'pending_payment',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  EXPIRED = 'expired',
}

export enum CancelledBy {
  USER = 'user',
  AIRLINE = 'airline',
}

@Schema({ _id: false })
export class AirportSnapshot {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Airport', required: true }) airportId!: Types.ObjectId;
  @Prop({ type: String, required: true }) iataCode!: string;
  @Prop({ type: String, required: true }) name!: string;
  @Prop({ type: String }) city?: string;
  @Prop({ type: String, required: true }) timezone!: string;
}
export const AirportSnapshotSchema = SchemaFactory.createForClass(AirportSnapshot);

// The airline's terms as they were when the user booked.
@Schema({ _id: false })
export class LegPolicy {
  @Prop({ type: Number, required: true }) baggageVersion!: number;
  @Prop({ type: Number, required: true }) cancellationVersion!: number;
  @Prop({ type: [CancellationTierSchema], default: [] }) cancellationTiers!: CancellationTier[];
  @Prop({ type: Number, required: true }) freeBags!: number;
  @Prop({ type: Number, required: true }) maxBagKg!: number;
  @Prop({ type: Number, required: true }) extraBagPriceMinor!: number;
  @Prop({ type: Number, required: true }) maxExtraBags!: number;
}
export const LegPolicySchema = SchemaFactory.createForClass(LegPolicy);

@Schema({ _id: false })
export class BookingLeg {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Flight', required: true }) flightId!: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Airline', required: true }) airlineId!: Types.ObjectId;
  @Prop({ type: String, required: true }) airlineName!: string;
  @Prop({ type: String, required: true }) airlineCode!: string;
  @Prop({ type: String, required: true }) flightNumber!: string;
  @Prop({ type: String, enum: Object.values(CabinClass), required: true }) cabinClass!: CabinClass;
  @Prop({ type: Number, required: true }) seats!: number;
  @Prop({ type: AirportSnapshotSchema, required: true }) origin!: AirportSnapshot;
  @Prop({ type: AirportSnapshotSchema, required: true }) destination!: AirportSnapshot;
  @Prop({ type: Date, required: true }) departureUtc!: Date;
  @Prop({ type: Date, required: true }) arrivalUtc!: Date;
  @Prop({ type: Number, required: true }) fareMinor!: number;
  @Prop({ type: Number, default: 0 }) baggageMinor!: number;
  @Prop({ type: LegPolicySchema, required: true }) policy!: LegPolicy;
}
export const BookingLegSchema = SchemaFactory.createForClass(BookingLeg);

// Passenger snapshot. The type comes from the date of birth, not the client.
@Schema({ _id: true })
export class Passenger {
  _id!: Types.ObjectId;
  @Prop({ type: String, enum: ['adult', 'child', 'infant'], required: true }) type!: 'adult' | 'child' | 'infant';
  @Prop({ type: String, required: true, trim: true }) fullName!: string;
  @Prop({ type: Date, required: true }) dateOfBirth!: Date;
  @Prop({ type: String, required: true, trim: true }) documentNumber!: string;
}
export const PassengerSchema = SchemaFactory.createForClass(Passenger);

@Schema({ _id: false })
export class ExtraBaggage {
  @Prop({ type: Number, required: true }) passengerIndex!: number;
  @Prop({ type: Number, required: true }) legIndex!: number;
  @Prop({ type: Number, required: true }) extraBags!: number;
  @Prop({ type: Number, required: true }) priceMinor!: number;
}
export const ExtraBaggageSchema = SchemaFactory.createForClass(ExtraBaggage);

// PAY-02: payment is blocked until acceptedAt is set
@Schema({ _id: false })
export class AcceptedPolicy {
  @Prop({ type: Date, default: null }) acceptedAt!: Date | null;
  @Prop({ type: [Number], default: [] }) baggageVersions!: number[];
  @Prop({ type: [Number], default: [] }) cancellationVersions!: number[];
}
export const AcceptedPolicySchema = SchemaFactory.createForClass(AcceptedPolicy);

@Schema({ _id: false })
export class BookingCancellation {
  @Prop({ type: Date, required: true }) cancelledAt!: Date;
  @Prop({ type: String, enum: Object.values(CancelledBy), required: true }) cancelledBy!: CancelledBy;
  @Prop({ type: Number, required: true }) refundPercent!: number;
  @Prop({ type: Number, required: true }) refundAmountMinor!: number;
}
export const BookingCancellationSchema = SchemaFactory.createForClass(BookingCancellation);

// Work for Member 4 (payments, refunds, notifications). It is written in the
// same update as the booking change, so it can't be lost, and it stays here
// until the receiver accepted it.
@Schema({ _id: false })
export class BookingAction {
  @Prop({ type: String, required: true }) id!: string;
  @Prop({ type: String, required: true }) kind!: FlightActionKind;
  @Prop({ type: String, enum: ['pending', 'delivered'], default: 'pending' }) status!: 'pending' | 'delivered';
  @Prop({ type: Number, default: 0 }) attempts!: number;
  @Prop({ type: String }) paymentId?: string;
  @Prop({ type: Number }) amountMinor?: number;
  @Prop({ type: String }) currency?: string;
  // the id the payment was made against, when it is not the booking (a flight change)
  @Prop({ type: MongooseSchema.Types.ObjectId }) refId?: Types.ObjectId;
  @Prop({ type: Date }) deliveredAt?: Date;
}
export const BookingActionSchema = SchemaFactory.createForClass(BookingAction);

// FLT-28: the seat of one passenger on one leg. The unique lock lives in flightSeats.
@Schema({ _id: false })
export class SeatAssignment {
  @Prop({ type: Number, required: true }) passengerIndex!: number;
  @Prop({ type: Number, required: true }) legIndex!: number;
  @Prop({ type: String, required: true }) seat!: string;
}
export const SeatAssignmentSchema = SchemaFactory.createForClass(SeatAssignment);

@Schema({ _id: false })
export class PaymentPartRecord {
  @Prop({ type: String, required: true }) paymentId!: string;
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true }) refId!: Types.ObjectId;
  @Prop({ type: Number, required: true }) amountMinor!: number;
  @Prop({ type: Number, default: 0 }) refundedMinor!: number;
}
export const PaymentPartRecordSchema = SchemaFactory.createForClass(PaymentPartRecord);

// FLT-27: what a flight change replaced. The old leg stays here as it was bought.
@Schema({ _id: false })
export class BookingChangeRecord {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true }) changeId!: Types.ObjectId;
  @Prop({ type: Date, required: true }) changedAt!: Date;
  @Prop({ type: Number, required: true }) legIndex!: number;
  @Prop({ type: BookingLegSchema, required: true }) fromLeg!: BookingLeg;
  @Prop({ type: Number, required: true }) differenceMinor!: number;
}
export const BookingChangeRecordSchema = SchemaFactory.createForClass(BookingChangeRecord);

@Schema({ timestamps: true, collection: 'flightBookings' })
export class FlightBooking {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  bookingReference!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'FlightHold', required: true, unique: true })
  holdId!: Types.ObjectId;

  // one leg for one-way, two for a round trip
  @Prop({ type: [BookingLegSchema], required: true })
  legs!: BookingLeg[];

  @Prop({ type: PassengerCountsSchema, required: true })
  passengerCounts!: PassengerCounts;

  @Prop({ type: [PassengerSchema], required: true })
  passengers!: Types.DocumentArray<Passenger>;

  @Prop({ type: [ExtraBaggageSchema], default: [] })
  baggage!: ExtraBaggage[];

  @Prop({ type: Number, required: true }) fareTotalMinor!: number;
  @Prop({ type: Number, required: true }) baggageTotalMinor!: number;
  @Prop({ type: Number, required: true }) totalPriceMinor!: number;
  @Prop({ type: String, required: true }) currency!: string;

  @Prop({
    type: String,
    enum: Object.values(FlightBookingStatus),
    default: FlightBookingStatus.PENDING_PAYMENT,
  })
  status!: FlightBookingStatus;

  // end of the 10 minute hold
  @Prop({ type: Date, required: true })
  paymentDeadline!: Date;

  @Prop({ type: AcceptedPolicySchema, default: () => ({ acceptedAt: null }) })
  acceptedPolicy!: AcceptedPolicy;

  @Prop({ type: Date }) confirmedAt?: Date;
  @Prop({ type: String }) paymentId?: string;
  @Prop({ type: Date }) expiredAt?: Date;
  @Prop({ type: String }) expiryReason?: string;
  @Prop({ type: BookingCancellationSchema }) cancellation?: BookingCancellation;

  @Prop({ type: [BookingActionSchema], default: [] })
  actions!: BookingAction[];

  @Prop({ type: [SeatAssignmentSchema], default: [] })
  seats!: SeatAssignment[];

  @Prop({ type: [PaymentPartRecordSchema], default: [] })
  payments!: PaymentPartRecord[];

  @Prop({ type: [BookingChangeRecordSchema], default: [] })
  changes!: BookingChangeRecord[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const FlightBookingSchema = SchemaFactory.createForClass(FlightBooking);
FlightBookingSchema.index({ userId: 1, createdAt: -1 });
FlightBookingSchema.index({ 'legs.flightId': 1, status: 1 });
FlightBookingSchema.index({ status: 1, paymentDeadline: 1 });
FlightBookingSchema.index({ 'actions.status': 1 });
