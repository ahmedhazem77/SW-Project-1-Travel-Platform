import { Injectable, OnModuleInit } from '@nestjs/common';
import { Types } from 'mongoose';
import { FlightBookingsService } from '../../flight-bookings/flight-bookings.service';
import { FlightChangesService } from '../../flight-bookings/flight-changes.service';
import {
  BookingGateway,
  BookingGatewayRegistry,
  ConfirmDisposition,
  PayableBooking,
} from './booking-gateway';

/**
 * Connects Payments to Member 2's flight bookings.
 * Each function just calls the matching function Member 2 exported
 * from FlightBookingsService. Member 2 keeps all the flight rules
 * (owner check, 10-minute hold, policies accepted, exact amount).
 */
@Injectable()
export class FlightBookingGateway implements BookingGateway, OnModuleInit {
  constructor(
    private readonly flights: FlightBookingsService,
    private readonly changes: FlightChangesService,
    private readonly registry: BookingGatewayRegistry,
  ) {}

  // Plug this gateway in as the "flight" booking type
  onModuleInit() {
    this.registry.register('flight', this);
  }

  // PAY-02: airline cancellation + baggage policies saved on the booking
  async getPolicies(bookingId: string, userId: string) {
    if (await this.changes.isChange(bookingId)) return this.changes.getPolicies(bookingId, new Types.ObjectId(userId));
    return this.flights.getPolicies(bookingId, new Types.ObjectId(userId));
  }

  // PAY-02: Member 2 saves the acceptance with a timestamp
  async acceptPolicies(bookingId: string, userId: string) {
    if (await this.changes.isChange(bookingId)) {
      const change = await this.changes.acceptPolicies(bookingId, new Types.ObjectId(userId));
      return { bookingId: String(change._id), acceptedAt: change.acceptedPolicy.acceptedAt ?? null };
    }
    const booking = await this.flights.acceptPolicies(
      bookingId,
      new Types.ObjectId(userId),
    );
    return {
      bookingId: String(booking._id),
      acceptedAt: booking.acceptedPolicy?.acceptedAt ?? null,
    };
  }

  // Throws if not pending, hold expired, or policies not accepted
  async getPayable(bookingId: string, userId: string): Promise<PayableBooking> {
    const owner = new Types.ObjectId(userId);
    const p = (await this.changes.isChange(bookingId))
      ? await this.changes.getPayable(bookingId, owner)
      : await this.flights.getPayable(bookingId, owner);
    return {
      bookingId: p.bookingId,
      userId: p.userId,
      amountMinor: p.amountMinor,
      currency: p.currency,
      paymentDeadline: p.paymentDeadline,
      reference: p.bookingReference,
    };
  }

  // Called ONLY after Stripe verified the payment
  async confirmPayment(input: {
    bookingId: string;
    userId: string;
    paymentId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ConfirmDisposition> {
    // a fare difference is paid against the flight change, not the booking
    if (await this.changes.isChange(input.bookingId)) {
      return this.changes.confirmPayment({
        bookingId: input.bookingId,
        ownerId: new Types.ObjectId(input.userId),
        paymentId: input.paymentId,
        amountMinor: input.amountMinor,
        currency: input.currency,
      });
    }
    const { disposition } = await this.flights.confirmPayment({
      bookingId: input.bookingId,
      ownerId: new Types.ObjectId(input.userId),
      paymentId: input.paymentId, // OUR Payment record id, not Stripe's
      amountMinor: input.amountMinor,
      currency: input.currency,
    });
    return disposition;
  }
}
