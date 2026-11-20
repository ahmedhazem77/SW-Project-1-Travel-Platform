import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type AirportDocument = HydratedDocument<Airport>;

/**
 * Airports reference data (owned by Member 6, seeded from the official
 * Airports.csv). Field names are exactly the ones Member 2's flights module
 * reads, so Member 2 only changes their import to this file.
 *
 * CSV mapping: iata_code -> iataCode, name -> name, city_id -> city (slug,
 * e.g. "cairo"), country_code -> country (ISO code, e.g. "EG"),
 * time_zone -> timezone.
 */
@Schema({ collection: 'airports' })
export class Airport {
  /** Unique: also the seed's upsert key, so re-running the seed adds no duplicates. */
  @Prop({ type: String, required: true, uppercase: true, unique: true })
  iataCode!: string;

  @Prop({ type: String, required: true })
  name!: string;

  /** City slug from the official dataset, e.g. "cairo". */
  @Prop({ type: String })
  city?: string;

  /** ISO 3166-1 alpha-2 country code, e.g. "EG". */
  @Prop({ type: String })
  country?: string;

  /** IANA zone, for example Africa/Cairo. */
  @Prop({ type: String, required: true })
  timezone!: string;
}

export const AirportSchema = SchemaFactory.createForClass(Airport);
