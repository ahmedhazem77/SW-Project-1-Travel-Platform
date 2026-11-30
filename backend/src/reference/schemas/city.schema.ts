import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

export type CityDocument = HydratedDocument<City>;

/**
 * Cities reference data (Member 6, seeded from the official Cities.csv).
 * Model name 'City' is what Member 5's itineraries reference (ref: 'City').
 * Linked to its country twice: the official code (kept for evaluation) and an
 * ObjectId ref (for populate). The seed upserts by `code`, so _id is stable.
 */
@Schema({ collection: 'cities' })
export class City {
  /** Official city_id from the CSV, e.g. "cairo". */
  @Prop({ type: String, required: true, lowercase: true, unique: true })
  code!: string;

  @Prop({ type: String, required: true })
  name!: string;

  /** Official country code, e.g. "EG". */
  @Prop({ type: String, required: true, uppercase: true })
  countryCode!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Country', required: true, index: true })
  country!: Types.ObjectId;
}

export const CitySchema = SchemaFactory.createForClass(City);
