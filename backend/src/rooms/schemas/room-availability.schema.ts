import { Schema, Types } from 'mongoose';
export interface AvailabilityRecord {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  start: string;
  end: string;
  kind: 'bookable' | 'blocked';
}
export const RoomAvailabilitySchema = new Schema<AvailabilityRecord>(
  {
    roomId: { type: Schema.Types.ObjectId, required: true },
    start: { type: String, required: true },
    end: { type: String, required: true },
    kind: { type: String, enum: ['bookable', 'blocked'], required: true },
  },
  { timestamps: true, collection: 'roomAvailability' },
);
RoomAvailabilitySchema.index({ roomId: 1, start: 1, end: 1 });
