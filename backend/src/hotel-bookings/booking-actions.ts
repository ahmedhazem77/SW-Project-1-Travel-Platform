import type {
  ActionKind,
  BookingAction,
  BookingRecord,
} from './schemas/hotel-booking.schema';
export function recordAction(
  b: BookingRecord,
  kind: ActionKind,
  now: Date,
  extra: Partial<Pick<BookingAction, 'amount' | 'paymentId'>> = {},
) {
  const id = `hotel:${b._id}:${kind}`;
  if (!b.actions.some((a) => a.id === id))
    b.actions.push({
      id,
      kind,
      bookingId: b._id.toString(),
      ownerId: b.ownerId.toString(),
      currency: b.currency,
      reference: b.reference,
      ...extra,
      state: 'pending',
      attempts: 0,
      nextAttemptAt: now,
    });
}
