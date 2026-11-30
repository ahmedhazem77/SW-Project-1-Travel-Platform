import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type AirlineDocument = HydratedDocument<Airline>;

export enum AirlineStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

// FLT-08: extra bag price and limit. Free bags per cabin live on the flight.
@Schema({ _id: false })
export class BaggagePolicy {
  // goes up on every change, bookings remember the version they accepted
  @Prop({ type: Number, default: 0 })
  version!: number;

  @Prop({ type: Number, default: 0 })
  extraBagPriceMinor!: number;

  @Prop({ type: Number, default: 0 })
  maxExtraBags!: number;
}
export const BaggagePolicySchema = SchemaFactory.createForClass(BaggagePolicy);

// FLT-09
@Schema({ _id: false })
export class CancellationTier {
  @Prop({ type: Number, required: true, min: 0 })
  daysBeforeDeparture!: number;

  @Prop({ type: Number, required: true, min: 0, max: 100 })
  refundPercent!: number;
}
export const CancellationTierSchema =
  SchemaFactory.createForClass(CancellationTier);

@Schema({ _id: false })
export class CancellationPolicy {
  @Prop({ type: Number, default: 0 })
  version!: number;

  @Prop({ type: [CancellationTierSchema], default: [] })
  tiers!: CancellationTier[];
}
export const CancellationPolicySchema =
  SchemaFactory.createForClass(CancellationPolicy);

@Schema({ timestamps: true, collection: 'airlines' })
export class Airline {
  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, unique: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ type: String, trim: true })
  logoUrl?: string;

  // ACC-15: an inactive airline is hidden from search and can't be booked
  @Prop({
    type: String,
    enum: Object.values(AirlineStatus),
    default: AirlineStatus.ACTIVE,
  })
  status!: AirlineStatus;

  @Prop({ type: BaggagePolicySchema, default: () => ({}) })
  baggagePolicy!: BaggagePolicy;

  @Prop({ type: CancellationPolicySchema, default: () => ({}) })
  cancellationPolicy!: CancellationPolicy;
}

export const AirlineSchema = SchemaFactory.createForClass(Airline);
