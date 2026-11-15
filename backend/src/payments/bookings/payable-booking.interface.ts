/**
 * The "contract" between Payments (Member 4) and Bookings (Members 2 & 3).
 * Flight bookings and hotel reservations implement PayableBookingProvider,
 * so Payments can read a booking and confirm it without knowing their code.
 */

export type BookingType = 'flight' | 'hotel';
export const BOOKING_TYPES: BookingType[] = ['flight', 'hotel'];

// GEN-11: the only allowed booking statuses
export enum BookingStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  CONFIRMED = 'CONFIRMED',
  COMPLETED = 'COMPLETED',
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}

// FLT-09 / HTL-10: e.g. { daysBefore: 7, refundPercent: 100 }
export interface CancellationTier {
  daysBefore: number;
  refundPercent: number;
}

// PAY-02: what we show the user before payment
export interface BookingPolicies {
  cancellationTiers: CancellationTier[];
  baggagePolicy?: unknown; // airline only
  checkInTime?: string; // hotel only, e.g. "14:00"
  checkOutTime?: string; // hotel only, e.g. "12:00"
}

// The booking info Payments needs
export interface PayableBooking {
  id: string;
  userId: string; // owner of the booking
  status: BookingStatus;
  totalAmount: number; // in platform currency, e.g. 250.5 (PAY-04)
  holdExpiresAt: Date | null; // 10-minute hold end (FLT-22 / HTL-18)
  serviceStartDate: Date; // departure (flight) or check-in (hotel)
  reference?: string;
}

// Members 2 & 3 implement these 3 functions
export interface PayableBookingProvider {
  getBookingForPayment(bookingId: string): Promise<PayableBooking | null>;
  getPolicies(bookingId: string): Promise<BookingPolicies>;
  // Called ONLY after Stripe confirms the payment succeeded (PAY-01)
  confirmBooking(bookingId: string, paymentId: string): Promise<void>;
}
