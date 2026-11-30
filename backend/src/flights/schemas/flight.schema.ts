import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';

export type FlightDocument = HydratedDocument<Flight>;

// FLT-30
export enum FlightStatus {
  SCHEDULED = 'scheduled',
  CANCELLED = 'cancelled',
  DEPARTED = 'departed',
}

// FLT-04
export enum CabinClass {
  ECONOMY = 'economy',
  PREMIUM_ECONOMY = 'premium_economy',
  BUSINESS = 'business',
  FIRST = 'first',
}

// total = available + held + booked, kept true by atomic $inc updates only
@Schema({ _id: true })
export class Cabin {
  _id!: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(CabinClass), required: true })
  cabinClass!: CabinClass;

  @Prop({ type: Number, required: true, min: 1 })
  totalSeats!: number;

  @Prop({ type: Number, required: true, min: 0 })
  availableSeats!: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  heldSeats!: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  bookedSeats!: number;

  // fare per adult or child in minor units; infants pay 10% of it
  @Prop({ type: Number, required: true, min: 1 })
  priceMinor!: number;

  @Prop({ type: Number, required: true, min: 0 })
  freeBags!: number;

  @Prop({ type: Number, required: true, min: 1 })
  maxBagKg!: number;
}
export const CabinSchema = SchemaFactory.createForClass(Cabin);

@Schema({ timestamps: true, collection: 'flights' })
export class Flight {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Airline', required: true, index: true })
  airlineId!: Types.ObjectId;

  @Prop({ type: String, required: true, uppercase: true, trim: true })
  flightNumber!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Airport', required: true })
  originAirportId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Airport', required: true })
  destinationAirportId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  departureUtc!: Date;

  @Prop({ type: Date, required: true })
  arrivalUtc!: Date;

  // departure date at the origin airport, used for the duplicate rule in FLT-03
  @Prop({ type: String, required: true })
  departureLocalDate!: string;

  @Prop({ type: Number, required: true })
  durationMinutes!: number;

  @Prop({
    type: String,
    enum: Object.values(FlightStatus),
    default: FlightStatus.SCHEDULED,
  })
  status!: FlightStatus;

  @Prop({ type: [CabinSchema], default: [] })
  cabins!: Types.DocumentArray<Cabin>;

  // goes up on each time change so notification ids stay unique
  @Prop({ type: Number, default: 0 })
  scheduleRevision!: number;

  @Prop({ type: Date })
  cancelledAt?: Date;

  @Prop({ type: String })
  cancellationReason?: string;
}

export const FlightSchema = SchemaFactory.createForClass(Flight);
FlightSchema.index({ originAirportId: 1, destinationAirportId: 1, departureUtc: 1 });
FlightSchema.index(
  { airlineId: 1, flightNumber: 1, departureLocalDate: 1 },
  { unique: true },
);
