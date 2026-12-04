import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { CabinClass } from '../../flights/schemas/flight.schema';

export type FlightSeatDocument = HydratedDocument<FlightSeat>;

// FLT-28: one document per taken seat. The unique index on
// {flightId, cabinClass, seat} is what stops two passengers sharing a seat.
@Schema({ timestamps: true, collection: 'flightSeats' })
export class FlightSeat {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Flight', required: true })
  flightId!: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(CabinClass), required: true })
  cabinClass!: CabinClass;

  @Prop({ type: String, required: true })
  seat!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'FlightBooking', required: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0 })
  passengerIndex!: number;

  @Prop({ type: Number, required: true, min: 0 })
  legIndex!: number;
}

export const FlightSeatSchema = SchemaFactory.createForClass(FlightSeat);
FlightSeatSchema.index({ flightId: 1, cabinClass: 1, seat: 1 }, { unique: true });
// a passenger holds one seat per leg
FlightSeatSchema.index({ bookingId: 1, passengerIndex: 1, legIndex: 1 }, { unique: true });
