import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import type Stripe from 'stripe';
import {
  Payment,
  PaymentDocument,
  PaymentStatus,
} from '../payments/schemas/payment.schema';
import {
  isStripeRejection,
  StripeService,
} from '../payments/stripe/stripe.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { BookingType } from '../payments/gateways/booking-gateway';
import { NotificationType } from '../notifications/schemas/notification.schema';
import {
  Refund,
  RefundDocument,
  RefundReason,
  RefundStatus,
} from './schemas/refund.schema';

// Stripe's refund status -> our status (PAY-03)
function toRefundStatus(stripeStatus: string | null): RefundStatus {
  if (stripeStatus === 'succeeded') return RefundStatus.REFUNDED;
  if (stripeStatus === 'failed' || stripeStatus === 'canceled') {
    return RefundStatus.FAILED;
  }
  return RefundStatus.PENDING; // "pending" or "requires_action"
}

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === 11000;
}

const STUCK_AFTER_MS = 60_000; // PENDING for 1 minute -> ask Stripe ourselves

/**
 * What the booking module says a refund is for (from its refund-request).
 * It must match the stored payment, or nothing is refunded.
 */
export interface RefundExpectation {
  bookingType: BookingType;
  bookingId: string;
  userId: string;
  currency: string;
}

// Does this payment (or an earlier refund) belong to that booking, owner
// and currency? Currency ignores case: "usd" and "USD" are the same.
function matchesExpectation(
  record: {
    bookingType: string;
    bookingId: unknown;
    userId: unknown;
    currency: string;
  },
  expected: RefundExpectation,
): boolean {
  return (
    record.bookingType === expected.bookingType &&
    String(record.bookingId) === expected.bookingId &&
    String(record.userId) === expected.userId &&
    record.currency.toUpperCase() === expected.currency.toUpperCase()
  );
}

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    @InjectModel(Refund.name)
    private readonly refundModel: Model<RefundDocument>,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    private readonly stripe: StripeService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Creates a refund and sends it to Stripe (PAY-03).
   * Called when Members 2/3 send a "refund-request", or by Payments
   * for a late payment.
   *
   * Safe to call twice with the same sourceActionId:
   * the second call just returns the first refund (if it is really the
   * same request).
   *
   * `expected` = booking details from Members 2/3. They are checked against
   * the stored payment before any money is reserved or Stripe is called.
   */
  async requestRefund(input: {
    paymentId: string;
    amountMinor: number;
    reason: RefundReason;
    sourceActionId: string;
    expected?: RefundExpectation;
  }): Promise<RefundDocument> {
    // 1) Already handled this request? -> return it, do nothing again
    const existing = await this.refundModel.findOne({
      sourceActionId: input.sourceActionId,
    });
    if (existing) return this.sameRequestOrThrow(existing, input);

    // 2) Basic checks
    if (!isValidObjectId(input.paymentId)) {
      throw new BadRequestException('Invalid payment id');
    }
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new BadRequestException(
        'Refund amount must be a positive whole number of cents',
      );
    }
    const payment = await this.paymentModel.findById(input.paymentId);
    if (!payment || !payment.stripePaymentIntentId) {
      throw new NotFoundException('Payment not found');
    }
    if (payment.status !== PaymentStatus.SUCCEEDED) {
      throw new ConflictException('Only a successful payment can be refunded');
    }
    // The booking, owner and currency must be the payment's own
    if (input.expected && !matchesExpectation(payment, input.expected)) {
      throw new ConflictException('Refund request does not match the payment');
    }

    // 3) RESERVE the money in ONE atomic database step:
    //    "add amountMinor to refundedMinor ONLY IF the total stays <= paid".
    //    Two refunds at the same moment can't both pass -> never over-refund.
    const reserved = await this.paymentModel.findOneAndUpdate(
      {
        _id: payment._id,
        status: PaymentStatus.SUCCEEDED,
        $expr: {
          $lte: [
            { $add: [{ $ifNull: ['$refundedMinor', 0] }, input.amountMinor] },
            '$amountMinor',
          ],
        },
      },
      { $inc: { refundedMinor: input.amountMinor } },
      { returnDocument: 'after' },
    );
    if (!reserved) {
      throw new ConflictException('Refund is more than the amount paid');
    }

    // 4) Save it FIRST as PENDING, so it is never lost
    let refund: RefundDocument;
    try {
      refund = await this.refundModel.create({
        paymentId: payment._id,
        bookingType: payment.bookingType,
        bookingId: payment.bookingId,
        userId: payment.userId,
        amountMinor: input.amountMinor,
        currency: payment.currency,
        reason: input.reason,
        sourceActionId: input.sourceActionId,
        status: RefundStatus.PENDING,
      });
    } catch (err) {
      // Not saved -> give the reserved amount back
      await this.release(payment._id, input.amountMinor);
      // Two identical requests at the same moment -> keep the first one
      if (isDuplicateKey(err)) {
        const first = await this.refundModel.findOne({
          sourceActionId: input.sourceActionId,
        });
        if (first) return this.sameRequestOrThrow(first, input);
      }
      throw err;
    }

    // 5) Ask Stripe to send the money back
    await this.sendToStripe(refund, payment.stripePaymentIntentId);
    // A final status (REFUNDED/FAILED) was already notified in applyStatus
    if (refund.status === RefundStatus.PENDING) await this.notifyUser(refund);
    return refund;
  }

  /**
   * Stripe tells us (via webhook) that a refund changed status,
   * e.g. PENDING -> REFUNDED. Safe if the same event comes twice.
   */
  async applyStripeRefund(stripeRefund: Stripe.Refund): Promise<void> {
    const refundId = stripeRefund.metadata?.refundId;
    const refund =
      (await this.refundModel.findOne({ stripeRefundId: stripeRefund.id })) ??
      (isValidObjectId(refundId)
        ? await this.refundModel.findById(refundId)
        : null);
    if (!refund) return; // not one of ours

    if (!refund.stripeRefundId) {
      await this.refundModel.updateOne(
        { _id: refund._id },
        { $set: { stripeRefundId: stripeRefund.id } },
      );
      refund.stripeRefundId = stripeRefund.id;
    }
    await this.applyStatus(
      refund,
      toRefundStatus(stripeRefund.status),
      stripeRefund.failure_reason ?? 'Refund failed',
    );
  }

  /**
   * Background job: refunds still PENDING after a minute.
   *  - never reached Stripe (crash / Stripe down) -> send again with the
   *    SAME idempotency key, so Stripe creates it at most once
   *  - reached Stripe -> ask Stripe for its real status (webhook lost)
   */
  async reconcilePendingRefunds(now = new Date()): Promise<void> {
    const stuck = await this.refundModel
      .find({
        status: RefundStatus.PENDING,
        updatedAt: { $lte: new Date(now.getTime() - STUCK_AFTER_MS) },
      })
      .limit(50);

    for (const refund of stuck) {
      try {
        if (refund.stripeRefundId) {
          const latest = await this.stripe.retrieveRefund(refund.stripeRefundId);
          await this.applyStripeRefund(latest);
        } else {
          const payment = await this.paymentModel.findById(refund.paymentId);
          if (!payment?.stripePaymentIntentId) continue;
          await this.sendToStripe(refund, payment.stripePaymentIntentId);
        }
      } catch (err) {
        this.logger.warn(
          `Checking refund ${String(refund._id)} failed: ${(err as Error).message}`,
        );
      }
    }
  }

  /** GET /api/refunds/:id - only the owner can see it */
  async findOwned(userId: string, refundId: string) {
    if (!isValidObjectId(refundId)) {
      throw new BadRequestException('Invalid refund id');
    }
    const refund = await this.refundModel
      .findOne({
        _id: new Types.ObjectId(refundId),
        userId: new Types.ObjectId(userId),
      })
      .lean();
    if (!refund) throw new NotFoundException('Refund not found');
    return refund;
  }

  /**
   * For Members 2 and 3: refunds of one booking,
   * to show their status on the booking details page (PAY-03).
   */
  findByBooking(bookingType: BookingType, bookingId: string) {
    return this.refundModel
      .find({ bookingType, bookingId: new Types.ObjectId(bookingId) })
      .sort({ createdAt: -1 })
      .lean();
  }

  /**
   * BON-01 (admin analytics): money actually refunded (status REFUNDED) per
   * booking, for the given bookings of one type. Bookings without refunds are
   * absent. Read-only.
   */
  async refundedByBooking(
    bookingType: BookingType,
    bookingIds: string[],
  ): Promise<Map<string, number>> {
    if (!bookingIds.length) return new Map();
    const rows = await this.refundModel.aggregate<{ _id: Types.ObjectId; refundedMinor: number }>([
      {
        $match: {
          bookingType,
          status: RefundStatus.REFUNDED,
          bookingId: { $in: bookingIds.map((id) => new Types.ObjectId(id)) },
        },
      },
      { $group: { _id: '$bookingId', refundedMinor: { $sum: '$amountMinor' } } },
    ]);
    return new Map(rows.map((r) => [r._id.toString(), r.refundedMinor]));
  }

  // ───────────────────────── helpers ─────────────────────────

  // A repeated action is only "the same" if every detail matches the refund
  // we already made for it. Otherwise it is rejected, never silently reused.
  private sameRequestOrThrow(
    refund: RefundDocument,
    input: {
      paymentId: string;
      amountMinor: number;
      expected?: RefundExpectation;
    },
  ): RefundDocument {
    const same =
      String(refund.paymentId) === input.paymentId &&
      refund.amountMinor === input.amountMinor &&
      (!input.expected || matchesExpectation(refund, input.expected));
    if (!same) {
      throw new ConflictException(
        'This refund request was already used with different details',
      );
    }
    return refund;
  }

  private async sendToStripe(refund: RefundDocument, paymentIntentId: string) {
    try {
      const stripeRefund = await this.stripe.createRefund({
        paymentIntentId,
        amountMinor: refund.amountMinor,
        metadata: {
          refundId: String(refund._id),
          paymentId: String(refund.paymentId),
        },
        // Same key every time for this refund -> Stripe refunds ONCE
        idempotencyKey: `refund-${String(refund._id)}`,
      });
      await this.refundModel.updateOne(
        { _id: refund._id },
        { $set: { stripeRefundId: stripeRefund.id } },
      );
      refund.stripeRefundId = stripeRefund.id;
      await this.applyStatus(
        refund,
        toRefundStatus(stripeRefund.status),
        stripeRefund.failure_reason ?? 'Refund failed',
      );
    } catch (err) {
      this.logger.error(`Stripe refund failed: ${(err as Error).message}`);
      if (isStripeRejection(err)) {
        // Stripe said NO (e.g. amount too large) -> retrying won't help
        await this.applyStatus(
          refund,
          RefundStatus.FAILED,
          'The payment service could not process the refund',
        );
      }
      // Otherwise (network / Stripe down) it stays PENDING and the
      // background job sends it again later.
    }
  }

  /**
   * Moves a refund to a new status in ONE atomic step.
   *  - Only PENDING can change (REFUNDED / FAILED are final).
   *  - When it becomes FAILED, the reserved money is released ONCE,
   *    so it can be refunded again later.
   */
  private async applyStatus(
    refund: RefundDocument,
    status: RefundStatus,
    failureMessage: string,
  ) {
    if (status === RefundStatus.PENDING) return;
    const updated = await this.refundModel.findOneAndUpdate(
      { _id: refund._id, status: RefundStatus.PENDING },
      {
        $set: {
          status,
          failureMessage: status === RefundStatus.FAILED ? failureMessage : null,
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated) return; // already final -> nothing to do (duplicate event)

    refund.status = updated.status;
    refund.failureMessage = updated.failureMessage;
    if (status === RefundStatus.FAILED) {
      await this.release(refund.paymentId, refund.amountMinor);
    }
    await this.notifyUser(refund);
  }

  // Gives back a reservation made in requestRefund()
  private async release(paymentId: Types.ObjectId, amountMinor: number) {
    await this.paymentModel.updateOne(
      { _id: paymentId },
      { $inc: { refundedMinor: -amountMinor } },
    );
  }

  // In-app notification about the refund (PAY-03 + GEN-01)
  private async notifyUser(refund: RefundDocument): Promise<void> {
    const amount = `${(refund.amountMinor / 100).toFixed(2)} ${refund.currency}`;
    const text: Record<RefundStatus, string> = {
      [RefundStatus.PENDING]: `Your refund of ${amount} is being processed.`,
      [RefundStatus.REFUNDED]: `Your refund of ${amount} has been sent.`,
      [RefundStatus.FAILED]: `Your refund of ${amount} failed. Please contact support.`,
    };
    try {
      await this.notifications.create({
        userId: String(refund.userId),
        type: NotificationType.REFUND_UPDATE,
        title: `Refund ${refund.status.toLowerCase()}`,
        message: text[refund.status],
        data: {
          refundId: String(refund._id),
          bookingType: refund.bookingType,
          bookingId: String(refund.bookingId),
        },
      });
    } catch (err) {
      // A notification problem must never break the refund itself
      this.logger.warn(`Refund notification failed: ${(err as Error).message}`);
    }
  }
}
