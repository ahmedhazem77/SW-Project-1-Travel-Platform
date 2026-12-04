import { Schema, Types } from 'mongoose';
import type { BookingStatus, PolicyTier } from '../../hotels/hotel.types';
export interface RoomSnapshot {
  roomId: string;
  roomNumber: string;
  type: string;
  beds: number;
  occupancy: number;
  nightlyPrice: number;
  adults: number;
  childrenAges: number[];
}
export interface BookingTerms {
  hotelName: string;
  address: string;
  timeZone: string;
  checkInTime: string;
  checkOutTime: string;
  tiers: PolicyTier[];
  policyVersion: number;
  rooms: RoomSnapshot[];
}
export interface CancellationQuote {
  id: string;
  bookingId: string;
  daysRemaining: number;
  refundPercent: number;
  refundAmount: number;
  total: number;
  currency: string;
  rounding: 'floor';
  policyVersion: number;
}
export type ActionKind =
  | 'confirmation-notification'
  | 'expiry-intent-cancellation'
  | 'cancellation-notification'
  | 'refund-request';
export interface BookingAction {
  id: string;
  kind: ActionKind;
  bookingId: string;
  ownerId: string;
  paymentId?: string;
  amount?: number;
  currency: string;
  reference?: string;
}
export interface StoredAction extends BookingAction {
  state: 'pending' | 'delivered';
  attempts: number;
  nextAttemptAt: Date;
  claimToken?: string;
  leaseUntil?: Date;
  lastError?: string;
}
export interface BookingRecord {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  hotelId: Types.ObjectId;
  roomIds: Types.ObjectId[];
  checkIn: string;
  checkOut: string;
  guestCount: number;
  total: number;
  currency: string;
  terms: BookingTerms;
  status: BookingStatus;
  holdExpiresAt: Date;
  createdAt: Date;
  idempotencyKey: string;
  requestHash: string;
  acceptedAt?: Date;
  confirmedAt?: Date;
  paymentId?: string;
  reference?: string;
  quote?: CancellationQuote;
  cancellation?: CancellationQuote;
  actions: StoredAction[];
}
const roomSnapshot = new Schema(
  {
    roomId: String,
    roomNumber: String,
    type: String,
    beds: Number,
    occupancy: Number,
    nightlyPrice: Number,
    adults: Number,
    childrenAges: [Number],
  },
  { _id: false },
);
const terms = new Schema(
  {
    hotelName: String,
    address: String,
    timeZone: String,
    checkInTime: String,
    checkOutTime: String,
    tiers: [{ _id: false, daysBefore: Number, refundPercent: Number }],
    policyVersion: Number,
    rooms: [roomSnapshot],
  },
  { _id: false },
);
const action = new Schema(
  {
    id: String,
    kind: String,
    bookingId: String,
    ownerId: String,
    paymentId: String,
    amount: Number,
    currency: String,
    reference: String,
    state: { type: String, enum: ['pending', 'delivered'] },
    attempts: Number,
    nextAttemptAt: Date,
    claimToken: String,
    leaseUntil: Date,
    lastError: String,
  },
  { _id: false },
);
export const HotelBookingSchema = new Schema<BookingRecord>(
  {
    ownerId: { type: Schema.Types.ObjectId, required: true },
    hotelId: { type: Schema.Types.ObjectId, required: true },
    roomIds: [{ type: Schema.Types.ObjectId, required: true }],
    checkIn: { type: String, required: true },
    checkOut: { type: String, required: true },
    guestCount: { type: Number, required: true },
    total: { type: Number, required: true },
    currency: { type: String, required: true },
    terms: { type: terms, required: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'expired', 'cancelled', 'completed'],
      required: true,
    },
    holdExpiresAt: { type: Date, required: true },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    acceptedAt: Date,
    confirmedAt: Date,
    paymentId: String,
    reference: String,
    quote: Schema.Types.Mixed,
    cancellation: Schema.Types.Mixed,
    actions: { type: [action], default: [] },
  },
  { timestamps: true, collection: 'hotelBookings' },
);
HotelBookingSchema.index({ ownerId: 1, idempotencyKey: 1 }, { unique: true });
HotelBookingSchema.index(
  { reference: 1 },
  { unique: true, partialFilterExpression: { reference: { $type: 'string' } } },
);
HotelBookingSchema.index({ ownerId: 1, checkIn: -1 });
HotelBookingSchema.index({ hotelId: 1, checkIn: -1 });
HotelBookingSchema.index({ status: 1, holdExpiresAt: 1 });
HotelBookingSchema.index({ status: 1, checkOut: 1 });
HotelBookingSchema.index({ 'actions.state': 1, 'actions.nextAttemptAt': 1 });
