import { BadRequestException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { FlightBookingsService } from './flight-bookings.service';

// What Member 4's payments module calls for 'flight' bookings. The method names
// and shapes follow their BookingGateway, with user ids as plain strings, but
// nothing is imported from payments so the two can merge in any order. Payments
// registers it: registry.register('flight', flightBookingGateway).
@Injectable()
export class FlightBookingGateway {
  constructor(private readonly bookings: FlightBookingsService) {}

  async getPolicies(bookingId: string, userId: string) {
    return this.bookings.getPolicies(bookingId, this.id(userId));
  }

  async acceptPolicies(bookingId: string, userId: string) {
    const booking = await this.bookings.acceptPolicies(bookingId, this.id(userId));
    return { bookingId: String(booking._id), acceptedAt: booking.acceptedPolicy.acceptedAt };
  }

  // Throws unless the booking is pending, inside the 10 minutes and accepted.
  async getPayable(bookingId: string, userId: string) {
    const p = await this.bookings.getPayable(bookingId, this.id(userId));
    return {
      bookingId: p.bookingId,
      userId: p.userId,
      amountMinor: p.amountMinor,
      currency: p.currency,
      paymentDeadline: p.paymentDeadline,
      reference: p.bookingReference,
    };
  }

  async confirmPayment(input: {
    bookingId: string;
    userId: string;
    paymentId: string;
    amountMinor: number;
    currency: string;
  }) {
    const { disposition } = await this.bookings.confirmPayment({
      bookingId: input.bookingId,
      ownerId: this.id(input.userId),
      paymentId: input.paymentId,
      amountMinor: input.amountMinor,
      currency: input.currency,
    });
    return disposition;
  }

  private id(userId: string): Types.ObjectId {
    if (!/^[a-f\d]{24}$/i.test(userId)) throw new BadRequestException('Invalid user id');
    return new Types.ObjectId(userId);
  }
}
