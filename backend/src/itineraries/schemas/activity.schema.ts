
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

@Schema()
export class ActivityImage {
  @Prop({ required: true })
  url!: string;

  @Prop({ type: Date, default: Date.now })
  uploadedAt!: Date;

  @Prop({ type: String })
filename?: string;

@Prop({ type: String })
mimeType?: string;

@Prop({ type: Number })
size?: number;
}

export const ActivityImageSchema =
  SchemaFactory.createForClass(ActivityImage);

@Schema()
export class Activity {
  @Prop({
    type: String,
    required: true,
    trim: true,
  })
  title!: string;

  @Prop({ type: String, trim: true })
  description?: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Attraction',
    default: null,
  })
  attractionId?: Types.ObjectId | null;

  @Prop({
    type: [ActivityImageSchema],
    default: [],
  })
  images!: ActivityImage[];
}

export const ActivitySchema =
  SchemaFactory.createForClass(Activity);
