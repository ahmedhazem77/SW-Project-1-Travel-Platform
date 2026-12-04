import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { USER_MODEL_NAME } from '../../common/user-directory';

export type ReviewDocument = HydratedDocument<Review>;

/**
 * A guest's review of a completed hotel stay (HTL-23).
 * References (not embedded) because reviews are listed, paginated and moderated
 * on their own; the hotel and booking belong to Member 3.
 */
@Schema({ timestamps: true, collection: 'hotel_reviews' })
export class Review {
  _id: Types.ObjectId;

  /** Member 3's Hotel id. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Hotel', required: true })
  hotel: Types.ObjectId;

  /** Member 3's HotelBooking id. Unique: one review per booking (see index). Never exposed publicly. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'HotelBooking', required: true })
  booking: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: USER_MODEL_NAME, required: true })
  author: Types.ObjectId;

  /** Whole number 1-5. */
  @Prop({ type: Number, required: true, min: 1, max: 5 })
  rating: number;

  @Prop({ type: String, required: true, trim: true })
  comment: string;

  /** "YYYY-MM" of the booking's checkout date, shown publicly instead of exact dates. */
  @Prop({ type: String, required: true })
  stayMonth: string;

  /** Set by admin moderation. Hidden reviews are excluded from lists AND from the hotel's rating. */
  @Prop({ type: Boolean, default: false })
  isHidden: boolean;

  @Prop({ type: Date, default: null })
  editedAt: Date | null;

  /** HTL-26: the hotel's one reply, written by a moderator assigned to the hotel. */
  @Prop({
    type: { text: String, moderatorId: MongooseSchema.Types.ObjectId, at: Date },
    _id: false,
    default: null,
  })
  reply: { text: string; moderatorId: Types.ObjectId; at: Date } | null;

  createdAt: Date;
  updatedAt: Date;
}

export const ReviewSchema = SchemaFactory.createForClass(Review);

/**
 * One review per booking (HTL-23). The unique index rejects a second review even
 * when two requests arrive at the same time. After a review is deleted the slot
 * is free again, so the owner may write a new one (agreed policy).
 */
ReviewSchema.index({ booking: 1 }, { unique: true, name: 'one_review_per_booking' });
/** GET /hotels/:id/reviews sorted newest / highest / lowest. */
ReviewSchema.index({ hotel: 1, isHidden: 1, createdAt: -1 });
ReviewSchema.index({ hotel: 1, isHidden: 1, rating: -1, createdAt: -1 });
/** A user's reviews (moderation, account deletion). */
ReviewSchema.index({ author: 1, createdAt: -1 });
