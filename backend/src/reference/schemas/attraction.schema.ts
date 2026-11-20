import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

export type AttractionDocument = HydratedDocument<Attraction>;

/**
 * Attractions reference data (Member 6, seeded from the official Attractions.csv).
 * Model name 'Attraction' is what Member 5's activities reference (ref: 'Attraction').
 * Linked to its city by the official code and an ObjectId ref. The seed
 * upserts by `code`, so _id is stable.
 */
@Schema({ collection: 'attractions' })
export class Attraction {
  /** Official attraction_id from the CSV, e.g. "att-1". */
  @Prop({ type: String, required: true, lowercase: true, unique: true })
  code!: string;

  @Prop({ type: String, required: true })
  name!: string;

  /** Official city code, e.g. "cairo". */
  @Prop({ type: String, required: true, lowercase: true })
  cityCode!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'City', required: true, index: true })
  city!: Types.ObjectId;
}

export const AttractionSchema = SchemaFactory.createForClass(Attraction);
