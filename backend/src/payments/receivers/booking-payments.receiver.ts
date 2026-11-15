import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Payment,
  PaymentDocument,
  PaymentStatus,
} from '../schemas/payment.schema';
import { StripeService } from '../stripe/stripe.service';
import { RefundsService } from '../../refunds/refunds.service';
import { RefundReason } from '../../refunds/schemas/refund.schema';
import { bookingTypeOf, IncomingBookingAction } from './booking-action';

/**
 * Receives payment "actions" from Members 2 and 3
 * (they bind it to FLIGHT_PAYMENTS / HOTEL_PAYMENTS):
 *
 *  - "refund-request": a booking was cancelled -> refund through Stripe (PAY-03)
 *  - "expiry-intent-cancellation": the 10-minute hold ended
 *       -> cancel the unpaid Stripe payment (PAY-01)
 *
 * Safe to receive the same action twice (they may resend it).
 */
@Injectable()
export class BookingPaymentsReceiver {
  private readonly logger = new Logger(BookingPaymentsReceiver.name);

  constructor(
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    private readonly stripe: StripeService,
    private readonly refunds: RefundsService,
  ) {}

  async deliver(action: IncomingBookingAction): Promise<void> {
    if (action.kind === 'refund-request') {
      return this.handleRefundRequest(action);
    }
    if (action.kind === 'expiry-intent-cancellation') {
      return this.cancelOpenPayments(action);
    }
    throw new BadRequestException(`Unknown payment action: ${action.kind}`);
  }

  // Refund amount is calculated by Members 2/3 from their cancellation tiers
  private async handleRefundRequest(action: IncomingBookingAction) {
    const amountMinor = action.amountMinor ?? action.amount;
    if (!action.paymentId || !amountMinor) {
      throw new BadRequestException(
        'refund-request needs paymentId and amount',
      );
    }
    await this.refunds.requestRefund({
      paymentId: action.paymentId,
      amountMinor,
      reason: RefundReason.CANCELLATION,
      sourceActionId: action.id,
    });
  }

  /**
   * PAY-01: "when the hold expires the PaymentIntent is cancelled".
   * If Stripe says it was actually paid at the last second,
   * the booking is already expired, so we give the money back.
   */
  private async cancelOpenPayments(action: IncomingBookingAction) {
    const open = await this.paymentModel.find({
      bookingType: bookingTypeOf(action),
      bookingId: new Types.ObjectId(action.bookingId),
      status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
    });

    for (const payment of open) {
      if (payment.stripePaymentIntentId) {
        const intent = await this.stripe.retrievePaymentIntent(
          payment.stripePaymentIntentId,
        );
        if (intent.status === 'succeeded') {
          // Paid too late -> record it as paid, then refund it all
          payment.status = PaymentStatus.SUCCEEDED;
          payment.failureMessage = null;
          await payment.save();
          await this.refunds.requestRefund({
            paymentId: String(payment._id),
            amountMinor: payment.amountMinor,
            reason: RefundReason.LATE_PAYMENT,
            sourceActionId: `late:${String(payment._id)}`,
          });
          this.logger.warn(`Late payment ${String(payment._id)} refunded`);
          continue;
        }
        if (intent.status !== 'canceled') {
          await this.stripe.cancelPaymentIntent(payment.stripePaymentIntentId);
        }
      }
      payment.status = PaymentStatus.CANCELLED;
      payment.failureMessage = 'The 10-minute hold expired';
      await payment.save();
    }
  }
}
