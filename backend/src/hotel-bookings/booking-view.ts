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

// What each audience may see. The full view stays inside the module and for Payments.
// Owners get the state of their follow-up work, not its delivery internals (ids, attempts, errors).
export type OwnerBookingView = Omit<BookingView, 'actions'> & {
  actions: { kind: string; state: string }[];
};
export function ownerView<T extends { actions: { kind: string; state: string }[] }>(
  v: T,
): Omit<T, 'actions'> & { actions: { kind: string; state: string }[] } {
  return { ...v, actions: v.actions.map((a) => ({ kind: a.kind, state: a.state })) };
}

// Hotel staff see the stay, not who paid for it or how it is processed.
export type ModeratorBookingView = Omit<BookingView, 'actions' | 'ownerId' | 'paymentId'>;
export function moderatorView<T extends { actions: unknown; ownerId: string; paymentId?: string }>(
  v: T,
): Omit<T, 'actions' | 'ownerId' | 'paymentId'> {
  const { actions: _a, ownerId: _o, paymentId: _p, ...rest } = v;
  return rest;
}
