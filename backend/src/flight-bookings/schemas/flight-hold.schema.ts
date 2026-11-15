import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { CabinClass } from '../../flights/schemas/flight.schema';

export type FlightHoldDocument = HydratedDocument<FlightHold>;

export enum FlightHoldStatus {
  ACTIVE = 'active',
  CONVERTED = 'converted', // became a pending_payment booking
  EXPIRED = 'expired', // ran out, seats given back by the worker
  RELEASED = 'released', // given back early, for example the flight was cancelled
}

@Schema({ _id: false })
export class PassengerCounts {
  @Prop({ type: Number, required: true, min: 1 }) adults!: number;
  @Prop({ type: Number, required: true, min: 0 }) children!: number;
  @Prop({ type: Number, required: true, min: 0 }) infants!: number;
}
export const PassengerCountsSchema = SchemaFactory.createForClass(PassengerCounts);

// One flight in the trip. The fare is fixed here and copied to the booking.
@Schema({ _id: false })
export class HoldLeg {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Flight', required: true })
  flightId!: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(CabinClass), required: true })
  cabinClass!: CabinClass;

  // adults + children, infants don't take a seat
  @Prop({ type: Number, required: true, min: 1 })
  seats!: number;

  @Prop({ type: Number, required: true })
  priceMinor!: number;

  @Prop({ type: Number, required: true })
  fareMinor!: number;
}
export const HoldLegSchema = SchemaFactory.createForClass(HoldLeg);

@Schema({ timestamps: true, collection: 'flightHolds' })
export class FlightHold {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: [HoldLegSchema], required: true })
  legs!: HoldLeg[];

  @Prop({ type: PassengerCountsSchema, required: true })
  passengers!: PassengerCounts;

  @Prop({ type: Number, required: true })
  fareTotalMinor!: number;

  @Prop({ type: String, required: true })
  currency!: string;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  @Prop({
    type: String,
    enum: Object.values(FlightHoldStatus),
    default: FlightHoldStatus.ACTIVE,
  })
  status!: FlightHoldStatus;

  // a retry with the same key gets the same hold back
  @Prop({ type: String, required: true })
  idempotencyKey!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'FlightBooking' })
  bookingId?: Types.ObjectId;

  @Prop({ type: String })
  releaseReason?: string;
}

export const FlightHoldSchema = SchemaFactory.createForClass(FlightHold);
FlightHoldSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
FlightHoldSchema.index({ status: 1, expiresAt: 1 });
FlightHoldSchema.index({ 'legs.flightId': 1, status: 1 });
