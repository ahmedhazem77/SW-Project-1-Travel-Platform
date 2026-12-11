import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

/**
 * Running totals of VISIBLE reviews per hotel (HTL-24). Updated with $inc in the
 * same transaction as every review create / rating edit / delete / hide / unhide,
 * so the rating is never stale. Average = sum / count (computed on read).
 *
 * A separate collection (not fields on Member 3's Hotel) so Member 6 owns its
 * writes, and so search can read many hotels' ratings in one indexed query.
 */
@Schema({ collection: 'hotel_review_stats', timestamps: { createdAt: false, updatedAt: true } })
export class HotelReviewStats {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Hotel', required: true, unique: true })
  hotel: Types.ObjectId;

  /** Number of visible reviews. */
  @Prop({ type: Number, default: 0, min: 0 })
  count: number;

  /** Sum of the ratings of visible reviews. */
  @Prop({ type: Number, default: 0, min: 0 })
  sum: number;
}

export const HotelReviewStatsSchema = SchemaFactory.createForClass(HotelReviewStats);
