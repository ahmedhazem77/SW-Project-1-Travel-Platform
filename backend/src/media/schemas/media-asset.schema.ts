import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

export type MediaAssetDocument = HydratedDocument<MediaAsset>;

/**
 * One record per image stored by MediaService (GEN-08). Lets other modules
 * (e.g. Member 3's hotel photos) trust an image's URL, type, size and uploader
 * through MediaLookupService instead of trusting client-supplied values.
 */
@Schema({ collection: 'media_assets', versionKey: false })
export class MediaAsset {
  /**
   * Uploader. Optional: callers that don't pass an owner to saveImages() create
   * records only an admin can resolve.
   */
  @Prop({ type: MongooseSchema.Types.ObjectId, index: true })
  ownerId?: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  filename: string;

  @Prop({ type: String, required: true })
  url: string;

  /** Detected from the file's bytes: image/jpeg or image/png (image/webp only on older records). */
  @Prop({ type: String, required: true })
  mimeType: string;

  /** Bytes. */
  @Prop({ type: Number, required: true })
  size: number;

  @Prop({ type: Date, required: true })
  uploadedAt: Date;

  /** Set when the image is deleted (the file itself is removed too). */
  @Prop({ type: Date })
  deletedAt?: Date;
}

export const MediaAssetSchema = SchemaFactory.createForClass(MediaAsset);
