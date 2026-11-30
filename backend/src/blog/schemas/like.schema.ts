import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { USER_MODEL_NAME } from '../../common/user-directory';

export type LikeDocument = HydratedDocument<Like>;

/**
 * One document per (post, user) like. A separate collection (not an array of
 * user ids inside the post) because likes are unbounded and the post document
 * would keep growing. The UNIQUE index below is what guarantees "at most once"
 * (BLG-06): even two simultaneous requests can't both insert.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'likes' })
export class Like {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Post', required: true })
  post: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: USER_MODEL_NAME, required: true })
  user: Types.ObjectId;

  createdAt: Date;
}

export const LikeSchema = SchemaFactory.createForClass(Like);

/** At most one like per user per post. Also serves "which of these posts did I like?" lookups. */
LikeSchema.index({ post: 1, user: 1 }, { unique: true });
