import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export const FAVORITE_TYPES = ['hotel', 'itinerary'] as const;
export type FavoriteType = (typeof FAVORITE_TYPES)[number];

@Schema({ timestamps: true })
export class Favorite {
  @Prop({ type: Types.ObjectId, required: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, enum: FAVORITE_TYPES, required: true })
  type!: FavoriteType;

  @Prop({ type: Types.ObjectId, required: true })
  targetId!: Types.ObjectId;

  // Managed by `timestamps: true`.
  createdAt!: Date;
}

export type FavoriteDocument = HydratedDocument<Favorite>;
export const FavoriteSchema = SchemaFactory.createForClass(Favorite);

// One favourite per user and target; makes saving idempotent under races.
FavoriteSchema.index({ userId: 1, type: 1, targetId: 1 }, { unique: true });
