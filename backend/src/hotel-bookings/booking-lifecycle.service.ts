import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { InventoryTransactionService } from './inventory-transaction.service';
import { bookingView } from './booking-view';
import type { BookingView } from './booking-view';
import { recordAction } from './booking-actions';
import { localDateAt, stayNights } from '../hotels/hotel-rules';
export interface VerifiedHotelPayment {
  bookingId: Types.ObjectId;
  ownerId: Types.ObjectId;
  paymentId: string;
  amount: number;
  currency: string;
}
export interface PaymentResult {
  booking: BookingView;
  disposition:
    'confirmed' | 'already-confirmed' | 'late-payment-requires-compensation';
}
@Injectable()
export class BookingLifecycleService {
  constructor(private readonly tx: InventoryTransactionService) {}
  private async load(id: Types.ObjectId) {
    return this.tx.bookings
      .findById(id)
      .orFail(new NotFoundException('Reservation not found'));
  }
  async acceptPolicy(
    ownerId: Types.ObjectId,
    id: Types.ObjectId,
    policyVersion: number,
  ) {
    const original = await this.load(id);
    return this.tx.run(
      original.hotelId,
      original.roomIds,
      async (session, now) => {
        const b = await this.tx.bookings.findById(id).session(session).orFail();
        if (!b.ownerId.equals(ownerId))
          throw new NotFoundException('Reservation not found');
        if (
          b.status !== 'pending' ||
          b.holdExpiresAt <= now ||
          policyVersion !== b.terms.policyVersion
        )
          throw new ConflictException(
            'Policy snapshot or hold is no longer valid',
          );
        b.acceptedAt ??= now;
        await b.save({ session });
        return bookingView(b);
      },
    );
  }
  async confirmPayment(outcome: VerifiedHotelPayment): Promise<PaymentResult> {
    const original = await this.load(outcome.bookingId);
    return this.tx.run(
      original.hotelId,
      original.roomIds,
      async (session, now) => {
        const b = await this.tx.bookings
          .findById(outcome.bookingId)
          .session(session)
          .orFail();
        if (
          !b.ownerId.equals(outcome.ownerId) ||
          b.total !== outcome.amount ||
          b.currency !== outcome.currency ||
          !outcome.paymentId?.trim()
        )
          throw new ConflictException(
            'Verified payment does not match purchased terms',
          );
        if (b.paymentId) {
          if (b.paymentId !== outcome.paymentId)
            throw new ConflictException(
              'Another successful payment already belongs to this reservation',
            );
          return { booking: bookingView(b), disposition: 'already-confirmed' };
        }
        if (b.status !== 'pending' || b.holdExpiresAt <= now) {
          if (b.status === 'pending') {
            b.status = 'expired';
            recordAction(b, 'expiry-intent-cancellation', now);
            await this.tx.locks.deleteMany({ bookingId: b._id }, { session });
            await b.save({ session });
          }
          return {
            booking: bookingView(b),
            disposition: 'late-payment-requires-compensation',
          };
        }
        if (!b.acceptedAt)
          throw new ConflictException(
            'Policies must be accepted before payment',
          );
        const expected = new Set(
          b.roomIds.flatMap((id) =>
            stayNights(b.checkIn, b.checkOut).map((day) => `${id}:${day}`),
          ),
        );
        const locks = await this.tx.locks
          .find({ bookingId: b._id })
          .session(session)
          .lean();
        if (
          locks.length !== expected.size ||
          locks.some((l) => !expected.has(`${l.roomId}:${l.localDate}`))
        )
          throw new ConflictException(
            'Reservation no longer owns all required inventory',
          );
        b.paymentId = outcome.paymentId;
        b.status = 'confirmed';
        b.confirmedAt = now;
        b.reference = 'HTL-' + b._id.toString().toUpperCase();
        recordAction(b, 'confirmation-notification', now);
        await b.save({ session });
        return { booking: bookingView(b), disposition: 'confirmed' };
      },
    );
  }
  async expire(id: Types.ObjectId): Promise<boolean> {
    const original = await this.load(id);
    return this.tx.run(
      original.hotelId,
      original.roomIds,
      async (session, now) => {
        const b = await this.tx.bookings.findById(id).session(session).orFail();
        if (b.status !== 'pending' || b.holdExpiresAt > now) return false;
        b.status = 'expired';
        recordAction(b, 'expiry-intent-cancellation', now);
        await this.tx.locks.deleteMany({ bookingId: id }, { session });
        await b.save({ session });
        return true;
      },
    );
  }
  async complete(id: Types.ObjectId): Promise<boolean> {
    const original = await this.load(id);
    if (
      original.status !== 'confirmed' ||
      original.checkOut >=
        localDateAt(this.tx.clock.now(), original.terms.timeZone)
    )
      return false;
    return this.tx.run(
      original.hotelId,
      original.roomIds,
      async (session, now) => {
        const b = await this.tx.bookings.findById(id).session(session).orFail();
        if (
          b.status !== 'confirmed' ||
          b.checkOut >= localDateAt(now, b.terms.timeZone)
        )
          return false;
        b.status = 'completed';
        await this.tx.locks.deleteMany({ bookingId: id }, { session });
        await b.save({ session });
        return true;
      },
    );
  }
  async reconcileHotel(hotelId: Types.ObjectId): Promise<void> {
    const rows = await this.tx.bookings
      .find({
        hotelId,
        $or: [
          { status: 'pending', holdExpiresAt: { $lte: this.tx.clock.now() } },
          {
            status: 'confirmed',
            checkOut: { $lte: this.tx.clock.now().toISOString().slice(0, 10) },
          },
        ],
      })
      .lean();
    for (const b of rows) {
      if (b.status === 'pending') await this.expire(b._id);
      else await this.complete(b._id);
    }
  }
  async reconcileDue(): Promise<void> {
    const now = this.tx.clock.now();
    const expired = await this.tx.bookings
      .find({ status: 'pending', holdExpiresAt: { $lte: now } })
      .sort({ holdExpiresAt: 1 })
      .limit(100)
      .lean();
    for (const b of expired) await this.expire(b._id);
    const completed = await this.tx.bookings
      .find({
        status: 'confirmed',
        checkOut: { $lte: now.toISOString().slice(0, 10) },
      })
      .sort({ checkOut: 1 })
      .limit(100)
      .lean();
    for (const b of completed) await this.complete(b._id);
  }
  async reviewEligibility(ownerId: Types.ObjectId, id: Types.ObjectId) {
    const before = await this.load(id);
    if (!before.ownerId.equals(ownerId))
      throw new NotFoundException('Reservation not found');
    if (
      before.status === 'pending' &&
      before.holdExpiresAt <= this.tx.clock.now()
    )
      await this.expire(id);
    await this.complete(id);
    const b = await this.load(id);
    return {
      bookingId: b.id,
      hotelId: b.hotelId.toString(),
      ownerId: b.ownerId.toString(),
      checkOut: b.checkOut,
      eligible: b.status === 'completed',
    };
  }
}
