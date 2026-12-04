import type { RefundStatus } from '../refunds/schemas/refund.schema';
import type { BookingRecord } from './schemas/hotel-booking.schema';
export function bookingView(b: BookingRecord) {
  return {
    id: b._id.toString(),
    ownerId: b.ownerId.toString(),
    hotelId: b.hotelId.toString(),
    roomIds: b.roomIds.map(String),
    checkIn: b.checkIn,
    checkOut: b.checkOut,
    guestCount: b.guestCount,
    total: b.total,
    currency: b.currency,
    status: b.status,
    terms: b.terms,
    createdAt: b.createdAt,
    holdExpiresAt: b.holdExpiresAt,
    reference: b.reference,
    acceptedAt: b.acceptedAt,
    paymentId: b.paymentId,
    cancellation: b.cancellation,
    actions: b.actions.map((a) => ({
      id: a.id,
      kind: a.kind,
      state: a.state,
      attempts: a.attempts,
      lastError: a.lastError,
    })),
  };
}
export type BookingView = ReturnType<typeof bookingView> & {
  refundStatus?: RefundStatus;
};
