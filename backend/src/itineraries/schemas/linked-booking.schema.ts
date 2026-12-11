import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

export const LINKED_BOOKING_KINDS = ['flight', 'hotel'] as const;
export type LinkedBookingKind = (typeof LINKED_BOOKING_KINDS)[number];

// ITN-27: a snapshot of a confirmed booking attached to an itinerary day.
@Schema({ timestamps: { createdAt: 'linkedAt', updatedAt: false } })
export class LinkedBooking {
  @Prop({ type: String, enum: LINKED_BOOKING_KINDS, required: true })
  kind!: LinkedBookingKind;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  dayId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  label!: string;

  @Prop({ type: String })
  reference?: string;

  @Prop({ type: Number, required: true, min: 0 })
  amountMinor!: number;

  @Prop({ type: String, required: true, uppercase: true })
  currency!: string;

  linkedAt?: Date;
}

export const LinkedBookingSchema =
  SchemaFactory.createForClass(LinkedBooking);
