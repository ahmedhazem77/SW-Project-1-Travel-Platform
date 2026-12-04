import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { FlightDependencies } from '../flights/flight-dependencies';
import { BookingAction, FlightBooking } from './schemas/flight-booking.schema';

// Hands the saved actions (refund requests, notifications, Stripe intent
// cancellations) to Member 4. If their adapter is not there yet, or a call
// fails, the action simply stays pending and is tried again next time. Held kinds
// (see FlightDependencies.heldKinds) are left alone until their provider is ready.
// A call can succeed and still look like it failed, so the receiver has to
// ignore an action id it has already seen.
// After a failure an action waits 1, 2, 4 ... minutes (at most an hour) and is given up on after
// MAX_ATTEMPTS, so a broken action cannot take the batch slots of healthy ones.
export const MAX_ATTEMPTS = 12;
const BACKOFF_BASE_MS = 60_000;
const BACKOFF_MAX_MS = 3_600_000;

@Injectable()
export class FlightActionsService {
  private readonly logger = new Logger(FlightActionsService.name);

  constructor(
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    private readonly dependencies: FlightDependencies,
  ) {}

  async deliverPending(limit = 50, now = new Date()): Promise<number> {
    const held = this.dependencies.heldKinds();
    const bookings = await this.bookingModel
      .find({
        actions: {
          $elemMatch: {
            status: 'pending',
            kind: { $nin: held },
            attempts: { $lt: MAX_ATTEMPTS },
            $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }],
          },
        },
      })
      .sort({ createdAt: 1 })
      .limit(limit);
    let delivered = 0;
    const due = (x: BookingAction) =>
      x.status === 'pending' &&
      !held.includes(x.kind) &&
      x.attempts < MAX_ATTEMPTS &&
      (!x.nextAttemptAt || x.nextAttemptAt <= now);
    for (const b of bookings) {
      for (const a of b.actions.filter(due)) {
        try {
          await this.dependencies.deliver({
            id: a.id,
            bookingId: String(b._id),
            userId: String(b.userId),
            kind: a.kind,
            reference: b.bookingReference,
            paymentId: a.paymentId,
            amountMinor: a.amountMinor,
            currency: a.currency,
          });
          await this.bookingModel.updateOne(
            { _id: b._id, 'actions.id': a.id },
            { $set: { 'actions.$.status': 'delivered', 'actions.$.deliveredAt': new Date() } },
          );
          delivered++;
        } catch (err) {
          this.logger.debug(`Action ${a.id} not delivered yet: ${(err as Error).message}`);
          await this.bookingModel.updateOne(
            { _id: b._id, 'actions.id': a.id },
            {
              $inc: { 'actions.$.attempts': 1 },
              $set: {
                'actions.$.nextAttemptAt': new Date(
                  now.getTime() + Math.min(BACKOFF_BASE_MS * 2 ** a.attempts, BACKOFF_MAX_MS),
                ),
              },
            },
          );
        }
      }
    }
    return delivered;
  }
}
