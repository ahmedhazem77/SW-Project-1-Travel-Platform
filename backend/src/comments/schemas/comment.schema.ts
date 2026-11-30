import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { USER_MODEL_NAME } from '../../common/user-directory';

export type CommentDocument = HydratedDocument<Comment>;

/**
 * Flat comment on a post. Separate collection (not embedded in the post) because
 * comments are unbounded and are paginated, edited and moderated on their own.
 *
 * Registered by BlogModule (so post deletion can remove comments in the same
 * transaction); CommentsModule imports BlogModule to use it.
 */
@Schema({ timestamps: true, collection: 'comments' })
export class Comment {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Post', required: true })
  post: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: USER_MODEL_NAME, required: true })
  author: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  content: string;

  /** Set by admin moderation (Phase 4). Hidden comments are excluded from lists and from commentCount. */
  @Prop({ type: Boolean, default: false })
  isHidden: boolean;

  /** Set when the author edits the comment; null if never edited. */
  @Prop({ type: Date, default: null })
  editedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const CommentSchema = SchemaFactory.createForClass(Comment);

/** Listing a post's visible comments in order; its `post` prefix also serves deleting a post's comments. */
CommentSchema.index({ post: 1, isHidden: 1, createdAt: 1 });
/** Finding a user's comments (moderation, account deletion). */
CommentSchema.index({ author: 1, createdAt: -1 });
