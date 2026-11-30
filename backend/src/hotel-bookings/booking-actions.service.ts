import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InventoryTransactionService } from './inventory-transaction.service';
import { HotelDependencies } from '../hotels/hotel-dependencies';
import { integer } from '../hotels/hotel-rules';
import type { BookingAction } from './schemas/hotel-booking.schema';
@Injectable()
export class BookingActionsService {
  private stopping = false;
  constructor(
    private readonly tx: InventoryTransactionService,
    private readonly deps: HotelDependencies,
  ) {}
  stop(): void {
    this.stopping = true;
  }
  private deliver(action: BookingAction): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Integration receiver timed out')),
        10000,
      );
      this.deps
        .deliver(action)
        .then(resolve, reject)
        .finally(() => clearTimeout(timer));
    });
  }
  async dispatchDue(limit: number): Promise<void> {
    integer(limit, 1);
    for (let n = 0; n < Math.min(limit, 100) && !this.stopping; n++) {
      const now = this.tx.clock.now(),
        token = randomUUID();
      const b = await this.tx.bookings.findOneAndUpdate(
        {
          actions: {
            $elemMatch: {
              state: 'pending',
              nextAttemptAt: { $lte: now },
              $or: [
                { leaseUntil: { $exists: false } },
                { leaseUntil: { $lte: now } },
              ],
            },
          },
        },
        {
          $set: {
            'actions.$.claimToken': token,
            'actions.$.leaseUntil': new Date(now.getTime() + 60000),
          },
          $inc: { 'actions.$.attempts': 1 },
        },
        { returnDocument: 'after' },
      );
      if (!b) break;
      const a = b.actions.find((action) => action.claimToken === token)!;
      const where = {
        _id: b._id,
        actions: {
          $elemMatch: { id: a.id, claimToken: token, state: 'pending' },
        },
      };
      const options = {
        arrayFilters: [
          { 'a.id': a.id, 'a.claimToken': token, 'a.state': 'pending' },
        ],
      };
      try {
        await this.deliver({
          id: a.id,
          kind: a.kind,
          bookingId: a.bookingId,
          ownerId: a.ownerId,
          currency: a.currency,
          paymentId: a.paymentId,
          amount: a.amount,
          reference: a.reference,
        });
        await this.tx.bookings.updateOne(
          where,
          {
            $set: { 'actions.$[a].state': 'delivered' },
            $unset: {
              'actions.$[a].claimToken': '',
              'actions.$[a].leaseUntil': '',
              'actions.$[a].lastError': '',
            },
          },
          options,
        );
      } catch {
        const next = new Date(
          this.tx.clock.now().getTime() +
            Math.min(300000, 5000 * 2 ** Math.min(a.attempts - 1, 6)),
        );
        await this.tx.bookings.updateOne(
          where,
          {
            $set: {
              'actions.$[a].nextAttemptAt': next,
              'actions.$[a].lastError':
                'Integration delivery failed; retry scheduled',
            },
            $unset: {
              'actions.$[a].claimToken': '',
              'actions.$[a].leaseUntil': '',
            },
          },
          options,
        );
      }
    }
  }
}
