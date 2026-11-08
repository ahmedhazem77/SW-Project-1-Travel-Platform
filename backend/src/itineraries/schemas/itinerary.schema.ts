
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';

import {
  ItineraryDay,
  ItineraryDaySchema,
} from './day.schema';

import {
  TransportCost,
  TransportCostSchema,
} from './transport-cost.schema';

export type ItineraryDocument = HydratedDocument<Itinerary>;

export enum ItineraryVisibility {
  PRIVATE = 'private',
  PUBLIC = 'public',
}

@Schema({
  timestamps: true,
  collection: 'itineraries',
})
export class Itinerary {

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  ownerId!: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    trim: true,
  })
  title!: string;

  @Prop({
    type: [MongooseSchema.Types.ObjectId],
    ref: 'Country',
    default: [],
  })
  countryIds!: Types.ObjectId[];

  @Prop({
    type: Date,
    required: true,
  })
  startDate!: Date;

  @Prop({
    type: String,
    enum: Object.values(ItineraryVisibility),
    default: ItineraryVisibility.PRIVATE,
  })
  visibility!: ItineraryVisibility;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Itinerary',
    default: null,
  })
  clonedFromId?: Types.ObjectId | null;

  @Prop({
  type: [ItineraryDaySchema],
  default: [],
})
days!: ItineraryDay[];

@Prop({
  type: [TransportCostSchema],
  default: [],
})
transportCosts!: TransportCost[];

}

export const ItinerarySchema =
  SchemaFactory.createForClass(Itinerary);
