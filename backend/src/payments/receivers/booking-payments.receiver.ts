import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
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
import {
  bookingTypeOf,
  IncomingBookingAction,
  ownerOf,
} from './booking-action';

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

  // Refund amount is calculated by Members 2/3 from their cancellation tiers.
  // Every booking detail is required, and RefundsService checks them against
  // the stored payment BEFORE reserving money or calling Stripe.
  private async handleRefundRequest(action: IncomingBookingAction) {
    const amountMinor = action.amountMinor ?? action.amount;
    const ownerId = ownerOf(action); // flights: userId, hotels: ownerId
    if (
      !action.paymentId ||
      !amountMinor ||
      !action.bookingId ||
      !ownerId ||
      !action.currency
    ) {
      throw new BadRequestException(
        'refund-request needs paymentId, amount, bookingId, owner and currency',
      );
    }
    await this.refunds.requestRefund({
      paymentId: action.paymentId,
      amountMinor,
      reason: RefundReason.CANCELLATION,
      sourceActionId: action.id,
      expected: {
        bookingType: bookingTypeOf(action),
        bookingId: action.bookingId,
        userId: ownerId,
        currency: action.currency,
      },
    });
  }

  /**
   * PAY-01: "when the hold expires the PaymentIntent is cancelled".
   * If Stripe says it was actually paid at the last second,
   * the booking is already expired, so we give the money back.
   * Hotels may send this before any payment exists -> nothing to do.
   */
  private async cancelOpenPayments(action: IncomingBookingAction) {
    const open = await this.paymentModel.find({
      bookingType: bookingTypeOf(action),
      bookingId: new Types.ObjectId(action.bookingId),
      $or: [
        { status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } },
        { status: PaymentStatus.SUCCEEDED, bookingSettled: false },
      ],
    });

    for (const payment of open) {
      if (payment.stripePaymentIntentId) {
        let intent = await this.stripe.retrievePaymentIntent(
          payment.stripePaymentIntentId,
        );
        if (intent.status !== 'succeeded' && intent.status !== 'canceled') {
          try {
            intent = await this.stripe.cancelPaymentIntent(intent.id);
          } catch {
            // It may have succeeded a millisecond ago -> look again
            intent = await this.stripe.retrievePaymentIntent(intent.id);
          }
        }
        if (intent.status === 'succeeded') {
          await this.refundLatePayment(payment);
          continue;
        }
        if (intent.status !== 'canceled') {
          // Keep the durable booking action pending until Stripe reaches
          // a terminal state. A processing intent is not a cancellation.
          throw new ServiceUnavailableException(
            'Payment intent cancellation is still pending; retry the expiry action',
          );
        }
      }
      // Atomic: only if nobody changed it meanwhile
      await this.paymentModel.updateOne(
        {
          _id: payment._id,
          status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
        },
        {
          $set: {
            status: PaymentStatus.CANCELLED,
            failureMessage: 'The booking hold expired',
          },
        },
      );
    }
  }

  // Paid too late -> record success, then persist the compensating refund
  // before marking the payment settled. If refund creation fails, both
  // the durable expiry action and payment reconciliation can retry.
  private async refundLatePayment(payment: PaymentDocument) {
    await this.paymentModel.updateOne(
      { _id: payment._id, status: { $ne: PaymentStatus.SUCCEEDED } },
      {
        $set: {
          status: PaymentStatus.SUCCEEDED,
          failureMessage:
            'Paid after the hold expired. The full amount is being refunded.',
        },
      },
    );
    await this.refunds.requestRefund({
      paymentId: String(payment._id),
      amountMinor: payment.amountMinor,
      reason: RefundReason.LATE_PAYMENT,
      sourceActionId: `late:${String(payment._id)}`,
    });
    await this.paymentModel.updateOne(
      { _id: payment._id, status: PaymentStatus.SUCCEEDED },
      { $set: { bookingSettled: true } },
    );
    this.logger.warn(`Late payment ${String(payment._id)} refund recorded`);
  }
}
