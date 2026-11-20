
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

import {
  Activity,
  ActivitySchema,
} from './activity.schema';

import {
  BudgetEntry,
  BudgetEntrySchema,
} from './budget-entry.schema';

@Schema()
export class ItineraryDay {
  date?: string;

  @Prop({
    type: Number,
    required: true,
    min: 1,
  })
  order!: number;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'City',
    required: true,
  })
  cityId!: Types.ObjectId;

  @Prop({
    type: String,
    trim: true,
    default: '',
  })
  notes!: string;

  @Prop({
    type: [ActivitySchema],
    default: [],
  })
  activities!: Activity[];

  @Prop({
    type: [BudgetEntrySchema],
    default: [],
  })
  budgets!: BudgetEntry[];
}

export const ItineraryDaySchema =
  SchemaFactory.createForClass(ItineraryDay);
