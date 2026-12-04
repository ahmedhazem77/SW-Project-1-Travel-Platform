import {
  BadRequestException,
  ConflictException,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { HotelBookingsService } from '../../hotel-bookings/hotel-bookings.service';
import { BookingLifecycleService } from '../../hotel-bookings/booking-lifecycle.service';
import {
  BookingGateway,
  BookingGatewayRegistry,
  ConfirmDisposition,
  PayableBooking,
} from './booking-gateway';

/**
 * Connects Payments to Member 3's hotel bookings.
 * Member 3 has no "getPayable", so we read the booking with
 * HotelBookingsService.get() (it checks the owner) and apply the
 * same rules as flights. Member 3 re-checks everything again
 * inside confirmPayment(), so nothing can be confirmed wrongly.
 */
@Injectable()
export class HotelBookingGateway implements BookingGateway, OnModuleInit {
  constructor(
    private readonly hotels: HotelBookingsService,
    private readonly lifecycle: BookingLifecycleService,
    private readonly registry: BookingGatewayRegistry,
  ) {}

  onModuleInit() {
    this.registry.register('hotel', this);
  }

  // Member 3's get() needs an "actor". The payer is always the
  // traveler who owns the booking (get() throws 404 if not theirs).
  private load(bookingId: string, userId: string) {
    return this.hotels.get(
      { userId: new Types.ObjectId(userId), role: 'traveler' },
      new Types.ObjectId(bookingId),
    );
  }

  // PAY-02: hotel cancellation policy + check-in/check-out times
  async getPolicies(bookingId: string, userId: string) {
    const b = await this.load(bookingId, userId);
    return {
      bookingId: b.id,
      acceptedAt: b.acceptedAt ?? null,
      hotelName: b.terms.hotelName,
      checkInTime: b.terms.checkInTime,
      checkOutTime: b.terms.checkOutTime,
      cancellationTiers: b.terms.tiers,
      policyVersion: b.terms.policyVersion,
    };
  }

  // PAY-02: Member 3 stores the acceptance time for the saved policy version
  async acceptPolicies(bookingId: string, userId: string) {
    const b = await this.load(bookingId, userId);
    const accepted = await this.lifecycle.acceptPolicy(
      new Types.ObjectId(userId),
      new Types.ObjectId(bookingId),
      b.terms.policyVersion,
    );
    return { bookingId: accepted.id, acceptedAt: accepted.acceptedAt ?? null };
  }

  async getPayable(bookingId: string, userId: string): Promise<PayableBooking> {
    const b = await this.load(bookingId, userId);
    if (b.status !== 'pending') {
      throw new ConflictException(`Booking is ${b.status}`);
    }
    if (new Date(b.holdExpiresAt).getTime() <= Date.now()) {
      throw new ConflictException('The payment time has run out');
    }
    if (!b.acceptedAt) {
      throw new BadRequestException(
        'Accept the cancellation policy and check-in/check-out times before paying',
      );
    }
    return {
      bookingId: b.id,
      userId, // load() already proved the caller owns it
      amountMinor: b.total, // Member 3 also stores money in minor units
      currency: b.currency,
      paymentDeadline: new Date(b.holdExpiresAt),
      reference: b.reference,
    };
  }

  async confirmPayment(input: {
    bookingId: string;
    userId: string;
    paymentId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ConfirmDisposition> {
    const { disposition } = await this.lifecycle.confirmPayment({
      bookingId: new Types.ObjectId(input.bookingId),
      ownerId: new Types.ObjectId(input.userId),
      paymentId: input.paymentId,
      amount: input.amountMinor,
      currency: input.currency,
    });
    return disposition;
  }
}
