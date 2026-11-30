import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type CountryDocument = HydratedDocument<Country>;

/**
 * Countries reference data (Member 6, seeded from the official Countries.csv).
 * Model name 'Country' is what Member 5's itineraries reference (ref: 'Country').
 * The seed upserts by `code`, so a country's _id never changes between runs.
 */
@Schema({ collection: 'countries' })
export class Country {
  /** ISO 3166-1 alpha-2 code from the CSV, e.g. "EG". Official id. */
  @Prop({ type: String, required: true, uppercase: true, unique: true })
  code!: string;

  @Prop({ type: String, required: true })
  name!: string;

  /** ISO 4217 currency code, e.g. "EGP". The supported currencies come from here. */
  @Prop({ type: String, required: true, uppercase: true, index: true })
  currency!: string;
}

export const CountrySchema = SchemaFactory.createForClass(Country);
