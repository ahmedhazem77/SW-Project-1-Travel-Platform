import { Schema, Types } from 'mongoose';
import type { PolicyTier } from '../hotel.types';
export interface HotelRecord {
  _id: Types.ObjectId;
  name: string;
  address: string;
  description: string;
  cityId: Types.ObjectId;
  countryId: Types.ObjectId;
  photos: { id: string; url: string }[];
  starClass: number;
  amenities: string[];
  timeZone: string;
  currency: string;
  active: boolean;
  checkInTime: string;
  checkOutTime: string;
  tiers: PolicyTier[];
  policyVersion: number;
  inventoryRevision: number;
}
export const HotelSchema = new Schema<HotelRecord>(
  {
    name: { type: String, required: true },
    address: { type: String, default: '' },
    description: { type: String, default: '' },
    cityId: { type: Schema.Types.ObjectId, required: true },
    countryId: { type: Schema.Types.ObjectId, required: true },
    photos: [{ _id: false, id: String, url: String }],
    starClass: { type: Number, default: 1 },
    amenities: [String],
    timeZone: { type: String, required: true },
    currency: { type: String, required: true },
    active: { type: Boolean, default: true },
    checkInTime: { type: String, default: '14:00' },
    checkOutTime: { type: String, default: '12:00' },
    tiers: [{ _id: false, daysBefore: Number, refundPercent: Number }],
    policyVersion: { type: Number, default: 1 },
    inventoryRevision: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'hotels' },
);
HotelSchema.index({ active: 1, cityId: 1 });
HotelSchema.index({ active: 1, countryId: 1 });
