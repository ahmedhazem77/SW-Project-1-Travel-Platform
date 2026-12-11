import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum FavouriteType {
  HOTEL = 'hotel',
  ITINERARY = 'itinerary',
}

export type FavouriteDocument = HydratedDocument<Favourite>;

@Schema({ timestamps: true })
export class Favourite {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(FavouriteType), required: true })
  targetType: FavouriteType;

  @Prop({ type: Types.ObjectId, required: true })
  targetId: Types.ObjectId;
}

export const FavouriteSchema = SchemaFactory.createForClass(Favourite);

// One entry per user and target; also makes saving twice harmless
FavouriteSchema.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true });
FavouriteSchema.index({ userId: 1, createdAt: -1 });
