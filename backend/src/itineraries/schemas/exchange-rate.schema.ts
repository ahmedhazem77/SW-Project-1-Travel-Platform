import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type ExchangeRateDocument = HydratedDocument<ExchangeRate>;

@Schema({ timestamps: true, collection: 'itinerary_exchange_rates' })
export class ExchangeRate {
  @Prop({ type: String, required: true, uppercase: true, trim: true })
  baseCurrency!: string;

  @Prop({ type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  rateDate!: string;

  @Prop({ type: String, match: /^\d{4}-\d{2}-\d{2}$/ })
  providerDate?: string;

  @Prop({ type: Object, required: true })
  rates!: Record<string, number>;
}

export const ExchangeRateSchema =
  SchemaFactory.createForClass(ExchangeRate);

ExchangeRateSchema.index(
  { baseCurrency: 1, rateDate: -1 },
  { unique: true },
);
