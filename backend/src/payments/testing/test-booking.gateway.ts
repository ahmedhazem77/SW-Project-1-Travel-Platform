import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  BOOKING_TYPES,
  BookingGateway,
  BookingGatewayRegistry,
  ConfirmDisposition,
  PayableBooking,
} from '../gateways/booking-gateway';
import type { BookingType } from '../gateways/booking-gateway';
import { BookingPaymentsReceiver } from '../receivers/booking-payments.receiver';
import { BookingNotificationsReceiver } from '../../notifications/receivers/booking-notifications.receiver';

/**
 * ⚠️ TEMPORARY - DELETE BEFORE THE PULL REQUEST ⚠️
 *
 * A fake booking kept in memory, that behaves like Members 2 and 3's
 * bookings (same functions, same rules, same actions).
 * It lets us test real Stripe test payments in Swagger before their
 * code is in develop. It disappears when the server restarts.
 */
export interface TestBooking {
  id: string;
  bookingType: BookingType;
  userId: string;
  status: 'pending_payment' | 'confirmed' | 'expired' | 'cancelled';
  amountMinor: number;
  currency: string;
  paymentDeadline: Date;
  policiesAcceptedAt: Date | null;
  reference: string | null;
  paymentId: string | null;
}

@Injectable()
export class TestBookingGateway implements BookingGateway, OnModuleInit {
  private readonly bookings = new Map<string, TestBooking>();

  constructor(
    private readonly registry: BookingGatewayRegistry,
    private readonly paymentsReceiver: BookingPaymentsReceiver,
    private readonly notificationsReceiver: BookingNotificationsReceiver,
  ) {}

  // Plug in as "flight" and "hotel" only if the real ones are not there
  onModuleInit() {
    for (const type of BOOKING_TYPES) {
      if (!this.registry.has(type)) this.registry.register(type, this);
    }
  }

  // ---- test endpoints ----

  create(
    userId: string,
    bookingType: BookingType,
    amount: number,
    holdMinutes = 10,
  ) {
    const booking: TestBooking = {
      id: new Types.ObjectId().toHexString(),
      bookingType,
      userId,
      status: 'pending_payment',
      amountMinor: Math.round(amount * 100),
      currency: 'USD',
      paymentDeadline: new Date(Date.now() + holdMinutes * 60_000),
      policiesAcceptedAt: null,
      reference: null,
      paymentId: null,
    };
    this.bookings.set(booking.id, booking);
    return booking;
  }

  findOwned(id: string, userId: string): TestBooking {
    const b = this.bookings.get(id);
    if (!b || b.userId !== userId)
      throw new NotFoundException('Booking not found');
    if (
      b.status === 'pending_payment' &&
      b.paymentDeadline.getTime() <= Date.now()
    ) {
      // fire-and-forget like Members 2/3's worker
      void this.expire(b);
    }
    return b;
  }

  /** Like Members 2/3's cancel: they compute the refund from their tiers */
  async cancel(id: string, userId: string, refundPercent: number) {
    const b = this.findOwned(id, userId);
    if (b.status !== 'confirmed')
      throw new ConflictException(`Booking is ${b.status}`);
    b.status = 'cancelled';
    const refundMinor = Math.floor((b.amountMinor * refundPercent) / 100);
    await this.notificationsReceiver.deliver(
      this.action(b, 'cancellation-notification'),
    );
    if (refundMinor > 0) {
      await this.paymentsReceiver.deliver({
        ...this.action(b, 'refund-request'),
        paymentId: b.paymentId ?? undefined,
        amountMinor: refundMinor,
      });
    }
    return { booking: b, refundMinor };
  }

  async expireNow(id: string, userId: string) {
    const b = this.findOwned(id, userId);
    if (b.status !== 'pending_payment')
      throw new ConflictException(`Booking is ${b.status}`);
    await this.expire(b);
    return b;
  }

  // ---- the 4 BookingGateway functions (same rules as Members 2/3) ----

  async getPolicies(bookingId: string, userId: string) {
    const b = this.findOwned(bookingId, userId);
    const tiers = [
      { daysBefore: 7, refundPercent: 100 },
      { daysBefore: 2, refundPercent: 50 },
      { daysBefore: 0, refundPercent: 0 },
    ];
    return {
      bookingId: b.id,
      acceptedAt: b.policiesAcceptedAt,
      cancellationTiers: tiers,
      ...(b.bookingType === 'flight'
        ? { baggagePolicy: { cabinKg: 7, checkedKg: 23 } }
        : { checkInTime: '14:00', checkOutTime: '12:00' }),
    };
  }

  async acceptPolicies(bookingId: string, userId: string) {
    const b = this.findOwned(bookingId, userId);
    if (b.status !== 'pending_payment') {
      throw new ConflictException(
        'Policies can only be accepted before payment',
      );
    }
    b.policiesAcceptedAt ??= new Date();
    return { bookingId: b.id, acceptedAt: b.policiesAcceptedAt };
  }

  async getPayable(bookingId: string, userId: string): Promise<PayableBooking> {
    const b = this.findOwned(bookingId, userId);
    if (b.status !== 'pending_payment')
      throw new ConflictException(`Booking is ${b.status}`);
    if (b.paymentDeadline.getTime() <= Date.now()) {
      throw new ConflictException('The payment time has run out');
    }
    if (!b.policiesAcceptedAt) {
      throw new BadRequestException('Accept the policies before paying');
    }
    return {
      bookingId: b.id,
      userId: b.userId,
      amountMinor: b.amountMinor,
      currency: b.currency,
      paymentDeadline: b.paymentDeadline,
    };
  }

  async confirmPayment(input: {
    bookingId: string;
    userId: string;
    paymentId: string;
    amountMinor: number;
    currency: string;
  }): Promise<ConfirmDisposition> {
    const b = this.findOwned(input.bookingId, input.userId);
    if (b.status === 'confirmed') {
      if (b.paymentId !== input.paymentId) {
        throw new ConflictException('Already paid with a different payment');
      }
      return 'already-confirmed';
    }
    if (
      b.status !== 'pending_payment' ||
      b.paymentDeadline.getTime() <= Date.now()
    ) {
      return 'late-payment-requires-compensation';
    }
    if (input.amountMinor !== b.amountMinor || input.currency !== b.currency) {
      throw new ConflictException('Paid amount does not match the booking');
    }
    b.status = 'confirmed';
    b.paymentId = input.paymentId;
    b.reference = 'TST' + Math.random().toString(36).slice(2, 8).toUpperCase();
    await this.notificationsReceiver.deliver(
      this.action(b, 'confirmation-notification'),
    );
    return 'confirmed';
  }

  // ---- helpers ----

  private async expire(b: TestBooking) {
    if (b.status !== 'pending_payment') return;
    b.status = 'expired';
    await this.paymentsReceiver.deliver(
      this.action(b, 'expiry-intent-cancellation'),
    );
    await this.notificationsReceiver.deliver(
      this.action(b, 'expiry-notification'),
    );
  }

  private action(b: TestBooking, kind: string) {
    return {
      id: `${b.bookingType}:${b.id}:${kind}`,
      bookingId: b.id,
      userId: b.userId,
      kind,
      reference: b.reference ?? undefined,
    };
  }
}
