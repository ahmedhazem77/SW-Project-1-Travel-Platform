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
import { StripeService } from '../payments/stripe/stripe.service';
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
   * the second call just returns the first refund.
   */
  async requestRefund(input: {
    paymentId: string;
    amountMinor: number;
    reason: RefundReason;
    sourceActionId: string;
  }): Promise<RefundDocument> {
    // 1) Already handled this request? -> return it, do nothing again
    const existing = await this.refundModel.findOne({
      sourceActionId: input.sourceActionId,
    });
    if (existing) return existing;

    // 2) Check the payment exists and was really paid
    if (!isValidObjectId(input.paymentId)) {
      throw new BadRequestException('Invalid payment id');
    }
    const payment = await this.paymentModel.findById(input.paymentId);
    if (!payment || !payment.stripePaymentIntentId) {
      throw new NotFoundException('Payment not found');
    }
    if (payment.status !== PaymentStatus.SUCCEEDED) {
      throw new ConflictException('Only a successful payment can be refunded');
    }

    // 3) Never refund more than was paid (all refunds together)
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new BadRequestException(
        'Refund amount must be a positive whole number of cents',
      );
    }
    const alreadyRefunded = await this.totalRefunded(payment._id);
    if (alreadyRefunded + input.amountMinor > payment.amountMinor) {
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
      // Two identical requests at the same moment -> keep the first one
      if (isDuplicateKey(err)) {
        const first = await this.refundModel.findOne({
          sourceActionId: input.sourceActionId,
        });
        if (first) return first;
      }
      throw err;
    }

    // 5) Ask Stripe to send the money back
    try {
      const stripeRefund = await this.stripe.createRefund({
        paymentIntentId: payment.stripePaymentIntentId,
        amountMinor: input.amountMinor,
        metadata: {
          refundId: String(refund._id),
          paymentId: String(payment._id),
        },
        idempotencyKey: `refund-${String(refund._id)}`,
      });
      refund.stripeRefundId = stripeRefund.id;
      refund.status = toRefundStatus(stripeRefund.status);
    } catch (err) {
      this.logger.error(`Stripe refund failed: ${(err as Error).message}`);
      refund.status = RefundStatus.FAILED;
      refund.failureMessage =
        'The payment service could not process the refund';
    }
    await refund.save();
    await this.notifyUser(refund);
    return refund;
  }

  /**
   * Stripe tells us (via webhook) that a refund changed status,
   * e.g. PENDING -> REFUNDED.
   */
  async applyStripeRefund(stripeRefund: Stripe.Refund): Promise<void> {
    const refund = await this.refundModel.findOne({
      stripeRefundId: stripeRefund.id,
    });
    if (!refund) return;

    const newStatus = toRefundStatus(stripeRefund.status);
    if (newStatus === refund.status) return; // nothing changed

    refund.status = newStatus;
    refund.failureMessage =
      newStatus === RefundStatus.FAILED
        ? (stripeRefund.failure_reason ?? 'Refund failed')
        : null;
    await refund.save();
    await this.notifyUser(refund);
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

  private async totalRefunded(paymentId: Types.ObjectId): Promise<number> {
    const refunds = await this.refundModel
      .find({ paymentId, status: { $ne: RefundStatus.FAILED } })
      .select('amountMinor')
      .lean();
    return refunds.reduce((sum, r) => sum + r.amountMinor, 0);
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
