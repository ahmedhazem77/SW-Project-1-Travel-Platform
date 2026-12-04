
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

export enum BudgetCategory {
  FOOD = 'food',
  ACCOMMODATION = 'accommodation',
  LOCAL_TRANSPORTATION = 'local_transportation',
  ACTIVITIES = 'activities',
}

@Schema()
export class BudgetEntry {
  @Prop({
    type: String,
    enum: Object.values(BudgetCategory),
    required: true,
  })
  category!: BudgetCategory;

  @Prop({
    type: String,
    trim: true,
  })
  description?: string;

  @Prop({
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: Number.isInteger,
      message: 'Amount must be an integer',
    },
  })
  amountMinor!: number;

  @Prop({
    type: String,
    required: true,
    uppercase: true,
    match: /^[A-Z]{3}$/,
  })
  currency!: string;

  // ITN-27: set on the budget entry created together with a linked booking activity.
  @Prop({ type: MongooseSchema.Types.ObjectId })
  bookingId?: Types.ObjectId;
}

export const BudgetEntrySchema =
  SchemaFactory.createForClass(BudgetEntry);
