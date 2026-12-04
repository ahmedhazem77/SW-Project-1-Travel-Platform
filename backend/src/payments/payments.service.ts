import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import type Stripe from 'stripe';
import {
  Payment,
  PaymentDocument,
  PaymentStatus,
} from './schemas/payment.schema';
import {
  isStripeCardError,
  isStripeInvalidRequest,
  StripeService,
} from './stripe/stripe.service';
import { BookingGatewayRegistry } from './gateways/booking-gateway';
import type { BookingType } from './gateways/booking-gateway';
import { CreatePaymentDto, RetryPaymentDto } from './dto/payment.dto';
import { RefundsService } from '../refunds/refunds.service';
import { RefundReason } from '../refunds/schemas/refund.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';

function isDuplicateKey(err: unknown): boolean {
  return (err as { code?: number } | null)?.code === 11000;
}

const SETTLE_LOCK_MS = 60_000; // one settler at a time, for at most 1 minute
const STUCK_AFTER_MS = 60_000; // PENDING for 1 minute -> ask Stripe ourselves
const LOST_INTENT_AFTER_MS = 5 * 60_000; // no intent found after 5 min -> FAILED
export const MAX_SETTLE_ATTEMPTS = 20; // then a person must look at it (logged)

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    private readonly stripe: StripeService,
    private readonly gateways: BookingGatewayRegistry,
    private readonly refunds: RefundsService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────────────────── PAY-02: policies ─────────────────────────

  /** Members 2/3 return the policies saved on the booking */
  getPolicies(userId: string, type: BookingType, bookingId: string) {
    return this.gateways.get(type).getPolicies(bookingId, userId);
  }

  /** Members 2/3 store the acceptance with a timestamp */
  acceptPolicies(userId: string, type: BookingType, bookingId: string) {
    return this.gateways.get(type).acceptPolicies(bookingId, userId);
  }

  // ───────────────────────── PAY-01: pay ─────────────────────────

  /** POST /api/payments */
  async create(userId: string, dto: CreatePaymentDto) {
    // 1) Ask the booking module: is it payable, and how much?
    //    (It throws if it's not pending, the hold expired, or the
    //    policies were not accepted -> PAY-02 "payment is blocked")
    const payable = await this.gateways
      .get(dto.bookingType)
      .getPayable(dto.bookingId, userId);
    if (payable.userId !== userId) {
      throw new NotFoundException('Booking not found');
    }

    // 2) Only one active payment per booking (nice message)
    const existing = await this.paymentModel.findOne({
      bookingType: dto.bookingType,
      bookingId: new Types.ObjectId(dto.bookingId),
      status: {
        $in: [
          PaymentStatus.PENDING,
          PaymentStatus.SUCCEEDED,
          PaymentStatus.FAILED,
        ],
      },
    });
    if (existing) throw this.alreadyExists(existing);

    // 3) Save our payment record. The amount comes from the booking,
    //    NEVER from the user. The UNIQUE index makes two requests at the
    //    same moment impossible: the second one gets a 409.
    let payment: PaymentDocument;
    try {
      payment = await this.paymentModel.create({
        bookingType: dto.bookingType,
        bookingId: new Types.ObjectId(dto.bookingId),
        userId: new Types.ObjectId(userId),
        amountMinor: payable.amountMinor,
        currency: payable.currency,
        status: PaymentStatus.PENDING,
      });
    } catch (err) {
      if (isDuplicateKey(err)) {
        throw new ConflictException(
          'A payment for this booking already exists',
        );
      }
      throw err;
    }

    // 4) Charge through Stripe
    return this.charge(payment, () =>
      this.stripe.createAndConfirmPaymentIntent({
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        paymentMethodId: dto.paymentMethodId,
        metadata: this.metadata(payment),
        idempotencyKey: `payment-${String(payment._id)}-1`,
      }),
    );
  }

  /** POST /api/payments/:id/retry - only a FAILED payment, only within the hold */
  async retry(userId: string, paymentId: string, dto: RetryPaymentDto) {
    const payment = await this.findOwnedDoc(userId, paymentId);
    if (payment.status !== PaymentStatus.FAILED) {
      throw new ConflictException(
        `Only a FAILED payment can be retried (this one is ${payment.status})`,
      );
    }

    // Throws if the hold has expired -> no retry after expiry
    await this.gateways
      .get(payment.bookingType)
      .getPayable(String(payment.bookingId), userId);

    // ATOMIC "claim": FAILED -> PENDING in ONE database step.
    // If two retries arrive together, only one matches; the other gets 409.
    // (This is what stops a double charge on double-click.)
    const claimed = await this.paymentModel.findOneAndUpdate(
      {
        _id: payment._id,
        status: PaymentStatus.FAILED,
        attempts: payment.attempts,
      },
      {
        $set: { status: PaymentStatus.PENDING, failureMessage: null },
        $inc: { attempts: 1 },
      },
      { returnDocument: 'after' },
    );
    if (!claimed) {
      throw new ConflictException('This payment is already being retried');
    }

    const key = `payment-${String(claimed._id)}-${claimed.attempts}`;
    return this.charge(claimed, () =>
      claimed.stripePaymentIntentId
        ? // Same PaymentIntent again: Stripe can never charge one intent twice
          this.stripe.confirmPaymentIntent(
            claimed.stripePaymentIntentId,
            dto.paymentMethodId,
            key,
          )
        : this.stripe.createAndConfirmPaymentIntent({
            amountMinor: claimed.amountMinor,
            currency: claimed.currency,
            paymentMethodId: dto.paymentMethodId,
            metadata: this.metadata(claimed),
            idempotencyKey: key,
          }),
    );
  }

  /** GET /api/payments/:id */
  async findOne(userId: string, paymentId: string) {
    const payment = await this.findOwnedDoc(userId, paymentId);

    // Still waiting? Double-check the REAL status with Stripe
    const waiting =
      payment.status === PaymentStatus.PENDING ||
      (payment.status === PaymentStatus.SUCCEEDED && !payment.bookingSettled);
    if (waiting && payment.stripePaymentIntentId) {
      try {
        const intent = await this.stripe.retrievePaymentIntent(
          payment.stripePaymentIntentId,
        );
        await this.applyIntent(payment, intent);
      } catch (err) {
        // Not a problem for the user: the background job will finish it
        this.logger.warn(
          `Status check for ${paymentId} failed: ${(err as Error).message}`,
        );
      }
    }
    const fresh = await this.paymentModel.findById(payment._id);
    return this.view(fresh ?? payment);
  }

  // ───────────────────────── Stripe webhook ─────────────────────────

  /** POST /api/payments/webhook - Stripe calls this, not users */
  async handleWebhook(rawBody: Buffer | undefined, signature?: string) {
    if (!rawBody) {
      throw new BadRequestException(
        'Raw body missing: rawBody: true must be enabled in main.ts',
      );
    }
    if (!signature) {
      throw new BadRequestException('Missing stripe-signature header');
    }

    // Reject anything not really sent by Stripe
    let event: Stripe.Event;
    try {
      event = this.stripe.constructWebhookEvent(rawBody, signature);
    } catch {
      throw new BadRequestException('Invalid Stripe signature');
    }

    const object = event.data.object as { object?: string };
    try {
      if (object.object === 'payment_intent') {
        await this.handleIntentEvent(object as Stripe.PaymentIntent);
      } else if (object.object === 'refund') {
        await this.refunds.applyStripeRefund(object as Stripe.Refund);
      }
    } catch (err) {
      // IMPORTANT: answer with an error, so Stripe sends the event AGAIN
      // later (Stripe retries for up to 3 days). The background job is a
      // second safety net. Every step is safe to repeat.
      this.logger.error(
        `Webhook ${event.id} (${event.type}) failed: ${(err as Error).message}`,
      );
      throw new ServiceUnavailableException(
        'Could not process the event yet, please retry',
      );
    }
    return { received: true };
  }

  private async handleIntentEvent(sent: Stripe.PaymentIntent) {
    const payment =
      (await this.paymentModel.findOne({ stripePaymentIntentId: sent.id })) ??
      (isValidObjectId(sent.metadata?.paymentId)
        ? await this.paymentModel.findById(sent.metadata.paymentId)
        : null);
    if (!payment) return; // not one of ours

    // Events can arrive late, twice, or out of order. So we never trust the
    // event's copy: we ask Stripe for the LATEST state of the intent.
    const latest = await this.stripe.retrievePaymentIntent(sent.id);
    if (!payment.stripePaymentIntentId) {
      await this.saveIntentId(payment, latest.id);
    }
    await this.applyIntent(payment, latest);
  }

  // ───────────────────── background job (PaymentsReconciler) ─────────────────────

  /**
   * Finds payments that got "stuck" and finishes them, so recovery never
   * depends on the user opening GET /payments/:id:
   *  1) Stripe said SUCCEEDED but the booking was not confirmed yet
   *     (e.g. the flight/hotel module was down) -> confirm it now.
   *  2) PENDING for over a minute (webhook lost) -> ask Stripe directly.
   */
  async reconcileStuckPayments(now = new Date()): Promise<void> {
    const unsettled = await this.paymentModel
      .find({
        status: PaymentStatus.SUCCEEDED,
        bookingSettled: false,
        settleAttempts: { $lt: MAX_SETTLE_ATTEMPTS },
        $or: [{ settleLockUntil: null }, { settleLockUntil: { $lte: now } }],
      })
      .limit(50);
    for (const payment of unsettled) {
      try {
        await this.settle(payment);
      } catch (err) {
        const attempts = payment.settleAttempts + 1;
        const log = `Settling payment ${String(payment._id)} failed (attempt ${attempts}): ${(err as Error).message}`;
        if (attempts >= MAX_SETTLE_ATTEMPTS) {
          this.logger.error(`${log} - giving up, needs a manual check`);
        } else {
          this.logger.warn(log);
        }
      }
    }

    const stuck = await this.paymentModel
      .find({
        status: PaymentStatus.PENDING,
        updatedAt: { $lte: new Date(now.getTime() - STUCK_AFTER_MS) },
      })
      .limit(50);
    for (const payment of stuck) {
      try {
        await this.syncPending(payment, now);
      } catch (err) {
        this.logger.warn(
          `Checking payment ${String(payment._id)} failed: ${(err as Error).message}`,
        );
      }
    }
  }

  private async syncPending(payment: PaymentDocument, now: Date) {
    const intent = payment.stripePaymentIntentId
      ? await this.stripe.retrievePaymentIntent(payment.stripePaymentIntentId)
      : // Server crashed before saving the intent id: find it on Stripe
        await this.stripe.findPaymentIntentByPaymentId(String(payment._id));

    if (!intent) {
      // Stripe never got the payment -> let the user retry
      const age = now.getTime() - (payment.get('updatedAt') as Date).getTime();
      if (age >= LOST_INTENT_AFTER_MS) {
        await this.markFailed(
          payment,
          'The payment could not be completed. Please retry.',
        );
      }
      return;
    }
    if (!payment.stripePaymentIntentId) {
      await this.saveIntentId(payment, intent.id);
    }
    await this.applyIntent(payment, intent);
  }

  // ───────────────────────── helpers ─────────────────────────

  /** Calls Stripe and turns the answer (or error) into our payment status */
  private async charge(
    payment: PaymentDocument,
    callStripe: () => Promise<Stripe.PaymentIntent>,
  ) {
    let intent: Stripe.PaymentIntent;
    try {
      intent = await callStripe();
    } catch (err) {
      if (isStripeCardError(err)) {
        // Card declined, expired, no money... -> FAILED, user can retry
        if (err.payment_intent?.id) {
          await this.saveIntentId(payment, err.payment_intent.id);
        }
        await this.markFailed(payment, err.message);
        throw new HttpException(
          {
            statusCode: HttpStatus.PAYMENT_REQUIRED,
            error: 'Payment Failed',
            message: err.message,
            paymentId: String(payment._id),
            canRetry: true,
          },
          HttpStatus.PAYMENT_REQUIRED,
        );
      }
      if (isStripeInvalidRequest(err)) {
        // e.g. an unknown paymentMethodId -> Stripe charged nothing
        await this.markFailed(payment, err.message);
        throw new BadRequestException({
          message: err.message,
          paymentId: String(payment._id),
          canRetry: true,
        });
      }
      // Network problem / Stripe down: we DON'T KNOW if money was taken.
      // We keep it PENDING (so no second charge can start) and the
      // background job asks Stripe what really happened.
      this.logger.error(`Stripe error: ${(err as Error).message}`);
      throw new BadGatewayException({
        message:
          'Could not reach the payment service. Your payment status will be updated shortly - check it before paying again.',
        paymentId: String(payment._id),
      });
    }

    await this.saveIntentId(payment, intent.id);

    if (intent.status === 'succeeded') {
      // We do NOT confirm the booking here: PAY-01 says the booking is
      // confirmed after the backend verifies the payment (Stripe webhook,
      // or the background job asking Stripe)
      return this.view(
        payment,
        'Payment received. The booking is confirmed as soon as Stripe verifies it.',
      );
    }
    if (intent.status === 'requires_action') {
      await this.markFailed(
        payment,
        'This card needs extra verification, which is not supported. Please use another card.',
      );
      return this.view(payment);
    }
    await this.applyIntent(payment, intent);
    return this.view(payment);
  }

  /** Copies Stripe's REAL status into our payment (safe to repeat) */
  private async applyIntent(
    payment: PaymentDocument,
    intent: Stripe.PaymentIntent,
  ) {
    switch (intent.status) {
      case 'succeeded':
        await this.markSucceeded(payment);
        return this.settle(payment);
      case 'requires_payment_method':
        return this.markFailed(
          payment,
          intent.last_payment_error?.message ?? 'The payment failed',
        );
      case 'canceled': {
        const res = await this.paymentModel.updateOne(
          {
            _id: payment._id,
            status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
          },
          { $set: { status: PaymentStatus.CANCELLED } },
        );
        if (res.modifiedCount) payment.status = PaymentStatus.CANCELLED;
        return;
      }
      default:
        return; // "processing": wait for the next update
    }
  }

  // Atomic: only changes a payment that is not SUCCEEDED yet
  private async markSucceeded(payment: PaymentDocument) {
    if (payment.status === PaymentStatus.SUCCEEDED) return;
    await this.paymentModel.updateOne(
      { _id: payment._id, status: { $ne: PaymentStatus.SUCCEEDED } },
      { $set: { status: PaymentStatus.SUCCEEDED, failureMessage: null } },
    );
    payment.status = PaymentStatus.SUCCEEDED;
    payment.failureMessage = null;
  }

  /**
   * Payment verified -> tell the booking module to confirm the booking.
   * A short database "lock" makes sure the webhook, GET and the background
   * job never do this at the same time. If it fails, the lock is released
   * and it is tried again later (Stripe retry or background job).
   */
  private async settle(payment: PaymentDocument): Promise<void> {
    const now = new Date();
    const claimed = await this.paymentModel.findOneAndUpdate(
      {
        _id: payment._id,
        status: PaymentStatus.SUCCEEDED,
        bookingSettled: false,
        $or: [{ settleLockUntil: null }, { settleLockUntil: { $lte: now } }],
      },
      { $set: { settleLockUntil: new Date(now.getTime() + SETTLE_LOCK_MS) } },
      { returnDocument: 'after' },
    );
    if (!claimed) return; // already settled, or someone else is doing it

    try {
      const disposition = await this.gateways
        .get(claimed.bookingType)
        .confirmPayment({
          bookingId: String(claimed.bookingId),
          userId: String(claimed.userId),
          paymentId: String(claimed._id), // OUR record id (agreed with Members 2/3)
          amountMinor: claimed.amountMinor,
          currency: claimed.currency,
        });

      let failureMessage: string | null = null;
      if (disposition === 'late-payment-requires-compensation') {
        // Paid after the hold expired: the booking can't be confirmed,
        // so we give ALL the money back (deduplicated by sourceActionId)
        await this.refunds.requestRefund({
          paymentId: String(claimed._id),
          amountMinor: claimed.amountMinor,
          reason: RefundReason.LATE_PAYMENT,
          sourceActionId: `late:${String(claimed._id)}`,
        });
        failureMessage =
          'Paid after the hold expired. The full amount is being refunded.';
      }

      await this.paymentModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            bookingSettled: true,
            settleLockUntil: null,
            lastSettleError: null,
            failureMessage,
          },
        },
      );
      payment.bookingSettled = true;
      payment.failureMessage = failureMessage;
    } catch (err) {
      await this.paymentModel.updateOne(
        { _id: claimed._id },
        {
          $set: {
            settleLockUntil: null,
            lastSettleError: (err as Error).message,
            // Out of retries: flag it so a person can find it
            ...(claimed.settleAttempts + 1 >= MAX_SETTLE_ATTEMPTS
              ? { reconcileGaveUpAt: new Date() }
              : {}),
          },
          $inc: { settleAttempts: 1 },
        },
      );
      throw err;
    }
  }

  // Atomic: only a PENDING payment can become FAILED (a late "failed"
  // event can never undo a success). Notifies only on a real change.
  private async markFailed(payment: PaymentDocument, message: string) {
    const res = await this.paymentModel.updateOne(
      { _id: payment._id, status: PaymentStatus.PENDING },
      { $set: { status: PaymentStatus.FAILED, failureMessage: message } },
    );
    if (!res.modifiedCount) return;
    payment.status = PaymentStatus.FAILED;
    payment.failureMessage = message;
    try {
      await this.notifications.create({
        userId: String(payment.userId),
        type: NotificationType.PAYMENT_FAILED,
        title: 'Payment failed',
        message: `${message} You can retry before your booking hold expires.`,
        data: {
          paymentId: String(payment._id),
          bookingType: payment.bookingType,
          bookingId: String(payment.bookingId),
        },
      });
    } catch (err) {
      this.logger.warn(`Notification failed: ${(err as Error).message}`);
    }
  }

  private async saveIntentId(payment: PaymentDocument, intentId: string) {
    if (payment.stripePaymentIntentId === intentId) return;
    await this.paymentModel.updateOne(
      { _id: payment._id },
      { $set: { stripePaymentIntentId: intentId } },
    );
    payment.stripePaymentIntentId = intentId;
  }

  private async findOwnedDoc(userId: string, paymentId: string) {
    if (!isValidObjectId(paymentId)) {
      throw new BadRequestException('Invalid payment id');
    }
    // Searching by id AND owner = ownership check
    const payment = await this.paymentModel.findOne({
      _id: new Types.ObjectId(paymentId),
      userId: new Types.ObjectId(userId),
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  private alreadyExists(existing: PaymentDocument) {
    const paymentId = String(existing._id);
    if (existing.status === PaymentStatus.SUCCEEDED) {
      return new ConflictException({
        message: 'This booking is already paid',
        paymentId,
      });
    }
    if (existing.status === PaymentStatus.FAILED) {
      return new ConflictException({
        message: `A failed payment exists for this booking. Retry it: POST /api/payments/${paymentId}/retry`,
        paymentId,
      });
    }
    return new ConflictException({
      message: 'A payment for this booking is already in progress',
      paymentId,
    });
  }

  private metadata(payment: PaymentDocument): Record<string, string> {
    return {
      paymentId: String(payment._id),
      bookingType: payment.bookingType,
      bookingId: String(payment.bookingId),
      userId: String(payment.userId),
    };
  }

  // What the API returns (amount also shown normally, e.g. 250.5)
  private view(payment: PaymentDocument, message?: string) {
    return {
      id: String(payment._id),
      bookingType: payment.bookingType,
      bookingId: String(payment.bookingId),
      amountMinor: payment.amountMinor,
      amount: payment.amountMinor / 100,
      currency: payment.currency,
      status: payment.status,
      failureMessage: payment.failureMessage,
      attempts: payment.attempts,
      bookingSettled: payment.bookingSettled,
      refundedMinor: payment.refundedMinor ?? 0,
      stripePaymentIntentId: payment.stripePaymentIntentId ?? null,
      ...(message ? { message } : {}),
    };
  }
}
