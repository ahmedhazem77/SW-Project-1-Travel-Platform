import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type AirportDocument = HydratedDocument<Airport>;

// Read-only view of the airports reference collection. Member 6 seeds it from
// Airports.csv. Replace this with their schema once it is merged, the field
// names below are what flights need.
@Schema({ collection: 'airports' })
export class Airport {
  @Prop({ type: String, required: true, uppercase: true })
  iataCode!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String })
  city?: string;

  @Prop({ type: String })
  country?: string;

  // IANA zone, for example Africa/Cairo
  @Prop({ type: String, required: true })
  timezone!: string;
}

export const AirportSchema = SchemaFactory.createForClass(Airport);
