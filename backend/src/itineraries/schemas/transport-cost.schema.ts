
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

@Schema()
export class TransportCost {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
  })
  dayId?: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'City',
    required: true,
  })
  fromCityId!: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'City',
    required: true,
  })
  toCityId!: Types.ObjectId;

  @Prop({
    type: String,
    trim: true,
    minlength: 1,
    maxlength: 50,
  })
  mode?: string;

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

export const TransportCostSchema =
  SchemaFactory.createForClass(TransportCost);
