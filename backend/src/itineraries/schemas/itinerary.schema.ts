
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

import {
  LinkedBooking,
  LinkedBookingSchema,
} from './linked-booking.schema';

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
    minlength: 1,
    maxlength: 100,
  })
  title!: string;

  @Prop({
    type: [MongooseSchema.Types.ObjectId],
    ref: 'Country',
    required: true,
    validate: {
      validator: (ids: Types.ObjectId[]) =>
        Array.isArray(ids) &&
        ids.length > 0 &&
        new Set(ids.map((id) => id.toString())).size === ids.length,
      message: 'At least one unique country must be selected',
    },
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

  // Only moderation may change this flag; owner visibility updates cannot clear it.
  @Prop({ type: Boolean, default: false })
  isHidden?: boolean;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Itinerary',
    default: null,
  })
  clonedFromId?: Types.ObjectId | null;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    default: null,
  })
  originalOwnerId?: Types.ObjectId | null;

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

  @Prop({
    type: [LinkedBookingSchema],
    default: [],
  })
  linkedBookings!: LinkedBooking[];

  createdAt!: Date;
  updatedAt!: Date;
}

export const ItinerarySchema =
  SchemaFactory.createForClass(Itinerary);

// Optimize public itinerary retrieval
ItinerarySchema.index({
  visibility: 1,
  createdAt: -1,
  _id: -1,
});

// Calculate each itinerary day's date from its order
// and the itinerary start date.
ItinerarySchema.set('toJSON', {
  virtuals: true,

  transform: (_doc, ret) => {
    const result = ret as unknown as {
      startDate: Date;
      days: Array<{
        order: number;
        date?: string;
      }>;
    };

    if (
      !(result.startDate instanceof Date) ||
      !Array.isArray(result.days)
    ) {
      return ret;
    }

    for (const day of result.days) {
      if (
        !Number.isInteger(day.order) ||
        day.order < 1
      ) {
        continue;
      }

      const calculatedDate = new Date(result.startDate);

      calculatedDate.setUTCDate(
        calculatedDate.getUTCDate() + day.order - 1,
      );

      day.date = calculatedDate
        .toISOString()
        .slice(0, 10);
    }

    return ret;
  },
});
