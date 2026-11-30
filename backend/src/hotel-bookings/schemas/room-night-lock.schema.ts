import { Schema, Types } from 'mongoose';
export interface LockRecord {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  localDate: string;
  bookingId: Types.ObjectId;
}
export const RoomNightLockSchema = new Schema<LockRecord>(
  {
    roomId: { type: Schema.Types.ObjectId, required: true },
    localDate: { type: String, required: true },
    bookingId: { type: Schema.Types.ObjectId, required: true },
  },
  { collection: 'roomNightLocks' },
);
RoomNightLockSchema.index({ roomId: 1, localDate: 1 }, { unique: true });
RoomNightLockSchema.index({ bookingId: 1 });
