import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { FlightDependencies } from '../flights/flight-dependencies';
import { FlightBooking } from './schemas/flight-booking.schema';

// Hands the saved actions (refund requests, notifications, Stripe intent
// cancellations) to Member 4. If their adapter is not there yet, or a call
// fails, the action simply stays pending and is tried again next time. Held kinds
// (see FlightDependencies.heldKinds) are left alone until their provider is ready.
// A call can succeed and still look like it failed, so the receiver has to
// ignore an action id it has already seen.
@Injectable()
export class FlightActionsService {
  private readonly logger = new Logger(FlightActionsService.name);

  constructor(
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    private readonly dependencies: FlightDependencies,
  ) {}

  async deliverPending(limit = 50): Promise<number> {
    const held = this.dependencies.heldKinds();
    const bookings = await this.bookingModel
      .find({ actions: { $elemMatch: { status: 'pending', kind: { $nin: held } } } })
      .limit(limit);
    let delivered = 0;
    for (const b of bookings) {
      for (const a of b.actions.filter((x) => x.status === 'pending' && !held.includes(x.kind))) {
        try {
          await this.dependencies.deliver({
            id: a.id,
            bookingId: String(a.refId ?? b._id),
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
            { $inc: { 'actions.$.attempts': 1 } },
          );
        }
      }
    }
    return delivered;
  }
}
