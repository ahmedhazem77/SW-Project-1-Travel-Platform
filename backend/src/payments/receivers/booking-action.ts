import type { BookingType } from '../gateways/booking-gateway';

/**
 * An "action" sent by Members 2 and 3 when something happens to a booking.
 * Flight actions use `userId` + `amountMinor`; hotel actions use
 * `ownerId` + `amount`. We accept both shapes.
 *
 * The id is stable, e.g. "flight:<bookingId>:refund-request",
 * so if the same action arrives twice we must ignore the second one.
 */
export interface IncomingBookingAction {
  id: string;
  bookingId: string;
  kind: string;
  userId?: string;
  ownerId?: string;
  reference?: string;
  paymentId?: string;
  amountMinor?: number;
  amount?: number;
  currency?: string;
}

// "flight:123:refund-request" -> "flight"
export function bookingTypeOf(action: IncomingBookingAction): BookingType {
  return action.id.startsWith('hotel:') ? 'hotel' : 'flight';
}

export function ownerOf(action: IncomingBookingAction): string | undefined {
  return action.userId ?? action.ownerId;
}
