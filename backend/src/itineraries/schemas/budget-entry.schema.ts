
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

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
}

export const BudgetEntrySchema =
  SchemaFactory.createForClass(BudgetEntry);
