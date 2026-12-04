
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

  @Prop({
    type: String,
    match: /^([01]\d|2[0-3]):[0-5]\d$/,
  })
  time?: string;

  @Prop({
    type: Number,
    min: 0,
    validate: {
      validator: Number.isInteger,
      message: 'Cost must be an integer',
    },
  })
  costMinor?: number;

  @Prop({
    type: String,
    uppercase: true,
    match: /^[A-Z]{3}$/,
  })
  costCurrency?: string;

  // ITN-27: set when the activity was created by linking a booking.
  @Prop({ type: String, enum: ['flight', 'hotel'] })
  bookingType?: 'flight' | 'hotel';

  @Prop({ type: MongooseSchema.Types.ObjectId })
  bookingId?: Types.ObjectId;
}

export const ActivitySchema =
  SchemaFactory.createForClass(Activity);
