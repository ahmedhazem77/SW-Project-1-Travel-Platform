import { Schema, Types } from 'mongoose';
export interface RoomRecord {
  _id: Types.ObjectId;
  hotelId: Types.ObjectId;
  roomNumber: string;
  type: string;
  beds: number;
  occupancy: number;
  nightlyPrice: number;
  active: boolean;
  everReserved: boolean;
  inventoryRevision: number;
}
export const RoomSchema = new Schema<RoomRecord>(
  {
    hotelId: { type: Schema.Types.ObjectId, required: true },
    roomNumber: { type: String, required: true },
    type: { type: String, required: true },
    beds: { type: Number, required: true, min: 1 },
    occupancy: { type: Number, required: true, min: 1 },
    nightlyPrice: { type: Number, required: true, min: 1 },
    active: { type: Boolean, default: true },
    everReserved: { type: Boolean, default: false },
    inventoryRevision: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'rooms' },
);
RoomSchema.index({ hotelId: 1, roomNumber: 1 }, { unique: true });
