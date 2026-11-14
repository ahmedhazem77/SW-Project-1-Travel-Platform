import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Types } from 'mongoose';
import { InventoryTransactionService } from './inventory-transaction.service';
import { bookingView } from './booking-view';
import { recordAction } from './booking-actions';
import type {
  BookingRecord,
  CancellationQuote,
} from './schemas/hotel-booking.schema';
import type { Actor } from '../hotels/hotel-dependencies';
import {
  daysBetween,
  localDateAt,
  refundAmount,
  refundTier,
} from '../hotels/hotel-rules';
import { validateInput } from '../hotels/dto/hotel.dto';
import { CancelBookingDto } from './dto/booking.dto';

export function calculateCancellationQuote(
  b: Pick<BookingRecord, '_id' | 'checkIn' | 'terms' | 'total' | 'currency'>,
  now: Date,
  id: string,
): CancellationQuote {
  const daysRemaining = daysBetween(
    localDateAt(now, b.terms.timeZone),
    b.checkIn,
  );
  const refundPercent = refundTier(b.terms.tiers, daysRemaining);
  return {
    id,
    bookingId: b._id.toString(),
    daysRemaining,
    refundPercent,
    refundAmount: refundAmount(b.total, refundPercent),
    total: b.total,
    currency: b.currency,
    rounding: 'floor',
    policyVersion: b.terms.policyVersion,
  };
}
@Injectable()
export class BookingCancellationService {
  constructor(private readonly tx: InventoryTransactionService) {}
  private async owned(actor: Actor, id: Types.ObjectId) {
    const b = await this.tx.bookings
      .findOne({ _id: id, ownerId: actor.userId })
      .orFail(new NotFoundException('Reservation not found'));
    return b;
  }
  private eligible(b: BookingRecord, now: Date) {
    if (
      b.status !== 'confirmed' ||
      b.checkIn <= localDateAt(now, b.terms.timeZone)
    )
      throw new ConflictException(
        'Only confirmed reservations before check-in can be cancelled',
      );
  }
  async quote(actor: Actor, id: Types.ObjectId): Promise<CancellationQuote> {
    const before = await this.owned(actor, id);
    const quoteId = randomUUID();
    return this.tx.run(before.hotelId, before.roomIds, async (session, now) => {
      const b = await this.tx.bookings
        .findOne({ _id: id, ownerId: actor.userId })
        .session(session)
        .orFail(new NotFoundException('Reservation not found'));
      this.eligible(b, now);
      b.quote = calculateCancellationQuote(b, now, quoteId);
      await b.save({ session });
      return b.quote;
    });
  }
  async cancel(actor: Actor, id: Types.ObjectId, value: CancelBookingDto) {
    const input = validateInput(CancelBookingDto, value),
      before = await this.owned(actor, id);
    return this.tx.run(before.hotelId, before.roomIds, async (session, now) => {
      const b = await this.tx.bookings
        .findOne({ _id: id, ownerId: actor.userId })
        .session(session)
        .orFail(new NotFoundException('Reservation not found'));
      if (b.status === 'cancelled' && b.cancellation?.id === input.quoteId)
        return bookingView(b);
      this.eligible(b, now);
      const decision = calculateCancellationQuote(b, now, input.quoteId);
      if (!b.quote || JSON.stringify(b.quote) !== JSON.stringify(decision))
        throw new ConflictException(
          'Cancellation quote changed; review a new quote',
        );
      if (decision.refundAmount > 0 && !b.paymentId)
        throw new ConflictException('Confirmed payment record is missing');
      b.status = 'cancelled';
      b.cancellation = decision;
      recordAction(b, 'cancellation-notification', now);
      if (decision.refundAmount > 0)
        recordAction(b, 'refund-request', now, {
          paymentId: b.paymentId,
          amount: decision.refundAmount,
        });
      await this.tx.locks.deleteMany({ bookingId: id }, { session });
      await b.save({ session });
      return bookingView(b);
    });
  }
}
