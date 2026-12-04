import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { USER_MODEL_NAME } from '../../common/user-directory';

export enum PostStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
}

/**
 * Image embedded in its post. Embedded (not a separate collection) because images
 * are bounded (max 10), owned by exactly one post, and always read with it:
 * deleting the post removes them in the same write.
 */
@Schema({ timestamps: false })
export class PostImage {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: String, required: true })
  filename: string;

  @Prop({ type: String, required: true })
  mimeType: string;

  @Prop({ type: Number, required: true })
  size: number;

  @Prop({ type: Date, required: true })
  uploadedAt: Date;
}
export const PostImageSchema = SchemaFactory.createForClass(PostImage);

export type PostDocument = HydratedDocument<Post>;

@Schema({ timestamps: true, collection: 'posts' })
export class Post {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, required: true })
  content: string;

  /** Referenced, not embedded: users change independently of posts. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: USER_MODEL_NAME, required: true })
  author: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(PostStatus), default: PostStatus.DRAFT })
  status: PostStatus;

  /** Normalized tag slugs (lowercase, unique). A plain array: one query, multikey index. */
  @Prop({ type: [String], default: [] })
  tags: string[];

  @Prop({ type: [PostImageSchema], default: [] })
  images: Types.DocumentArray<PostImage>;

  /** BLG-13: optional itinerary of the author attached to the post (owned by itineraries). */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Itinerary', default: null })
  itineraryId?: Types.ObjectId | null;

  /** Counters kept in sync with $inc (Phase 3) so lists can sort by them without joins. */
  @Prop({ type: Number, default: 0, min: 0 })
  likeCount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  commentCount: number;

  /** Set by admin moderation (Phase 4). Hidden posts are excluded from every public query. */
  @Prop({ type: Boolean, default: false })
  isHidden: boolean;

  /** First time the post was published; kept if it is unpublished later. */
  @Prop({ type: Date, default: null })
  publishedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export const PostSchema = SchemaFactory.createForClass(Post);

/** Public listing: newest / oldest. */
PostSchema.index({ status: 1, isHidden: 1, publishedAt: -1 });
/** Public listing: most liked / most commented. */
PostSchema.index({ status: 1, isHidden: 1, likeCount: -1 });
PostSchema.index({ status: 1, isHidden: 1, commentCount: -1 });
/** Tag pages (multikey index on the array). */
PostSchema.index({ tags: 1, status: 1, publishedAt: -1 });
/** Author pages and GET /posts/mine. */
PostSchema.index({ author: 1, status: 1, publishedAt: -1 });
PostSchema.index({ author: 1, createdAt: -1 });
/** Full-text search (only one text index is allowed per collection). Title matches weigh most. */
PostSchema.index(
  { title: 'text', tags: 'text', content: 'text' },
  { weights: { title: 5, tags: 3, content: 1 }, name: 'post_text_search' },
);
