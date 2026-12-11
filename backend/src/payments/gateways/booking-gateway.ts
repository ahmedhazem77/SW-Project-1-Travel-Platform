import { Injectable, ServiceUnavailableException } from '@nestjs/common';

/**
 * Payments works with two kinds of bookings.
 * (Members 2 and 3 own them; Payments never edits their data directly.)
 */
export type BookingType = 'flight' | 'hotel';
export const BOOKING_TYPES: BookingType[] = ['flight', 'hotel'];

// What a booking module tells Payments before charging (PAY-01)
export interface PayableBooking {
  bookingId: string;
  userId: string;
  amountMinor: number; // in cents, e.g. 25050 = $250.50
  currency: string; // platform currency, e.g. "USD" (PAY-04)
  paymentDeadline: Date; // end of the 10-minute hold
  reference?: string;
}

// Answer of the booking module after a verified payment
export type ConfirmDisposition =
  'confirmed' | 'already-confirmed' | 'late-payment-requires-compensation';

/**
 * The small "adapter" Payments uses to talk to one booking module.
 * Each function maps 1-to-1 to a function Members 2 and 3 already wrote
 * (getPolicies, acceptPolicies, getPayable, confirmPayment).
 */
export interface BookingGateway {
  getPolicies(bookingId: string, userId: string): Promise<unknown>;
  acceptPolicies(bookingId: string, userId: string): Promise<unknown>;
  // Must throw if the booking is not payable
  // (not pending, hold expired, or policies not accepted)
  getPayable(bookingId: string, userId: string): Promise<PayableBooking>;
  confirmPayment(input: {
    bookingId: string;
    userId: string;
    paymentId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ConfirmDisposition>;
}

/**
 * Keeps one gateway per booking type:
 *   "flight" -> FlightBookingGateway (Member 2)
 *   "hotel"  -> HotelBookingGateway  (Member 3)
 */
@Injectable()
export class BookingGatewayRegistry {
  private readonly gateways = new Map<BookingType, BookingGateway>();

  register(type: BookingType, gateway: BookingGateway): void {
    this.gateways.set(type, gateway);
  }

  has(type: BookingType): boolean {
    return this.gateways.has(type);
  }

  get(type: BookingType): BookingGateway {
    const gateway = this.gateways.get(type);
    if (!gateway) {
      throw new ServiceUnavailableException(
        `${type} bookings are not connected to payments yet`,
      );
    }
    return gateway;
  }
}
