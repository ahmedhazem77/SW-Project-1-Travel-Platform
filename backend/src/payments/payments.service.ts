import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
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

    // 2) Only one active payment per booking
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
    //    NEVER from the user (so nobody can pay $1 for a $500 flight)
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

    // Throws if the 10-minute hold has expired -> no retry after expiry
    await this.gateways
      .get(payment.bookingType)
      .getPayable(String(payment.bookingId), userId);

    payment.attempts += 1;
    payment.status = PaymentStatus.PENDING;
    payment.failureMessage = null;
    await payment.save();

    return this.charge(payment, () =>
      payment.stripePaymentIntentId
        ? this.stripe.confirmPaymentIntent(
            payment.stripePaymentIntentId,
            dto.paymentMethodId,
          )
        : this.stripe.createAndConfirmPaymentIntent({
            amountMinor: payment.amountMinor,
            currency: payment.currency,
            paymentMethodId: dto.paymentMethodId,
            metadata: this.metadata(payment),
            idempotencyKey: `payment-${String(payment._id)}-${payment.attempts}`,
          }),
    );
  }

  /** GET /api/payments/:id */
  async findOne(userId: string, paymentId: string) {
    const payment = await this.findOwnedDoc(userId, paymentId);

    // Still waiting? Double-check the REAL status with Stripe
    // (covers a webhook that is late or not set up yet)
    const waiting =
      payment.status === PaymentStatus.PENDING ||
      (payment.status === PaymentStatus.SUCCEEDED && !payment.bookingSettled);
    if (waiting && payment.stripePaymentIntentId) {
      const intent = await this.stripe.retrievePaymentIntent(
        payment.stripePaymentIntentId,
      );
      await this.applyIntent(payment, intent);
    }
    return this.view(payment);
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
    if (object.object === 'payment_intent') {
      const intent = object as Stripe.PaymentIntent;
      const payment =
        (await this.paymentModel.findOne({
          stripePaymentIntentId: intent.id,
        })) ??
        (isValidObjectId(intent.metadata?.paymentId)
          ? await this.paymentModel.findById(intent.metadata.paymentId)
          : null);
      if (payment) {
        try {
          await this.applyIntent(payment, intent);
        } catch (err) {
          // e.g. booking module not connected yet - GET /payments/:id retries later
          this.logger.error(
            `Webhook handling failed: ${(err as Error).message}`,
          );
        }
      }
    } else if (object.object === 'refund') {
      await this.refunds.applyStripeRefund(object as Stripe.Refund);
    }
    return { received: true };
  }

  // ───────────────────────── helpers ─────────────────────────

  /** Calls Stripe and turns the answer (or error) into our payment status */
  private async charge(
    payment: PaymentDocument,
    callStripe: () => Promise<Stripe.PaymentIntent>,
  ) {
    try {
      const intent = await callStripe();
      payment.stripePaymentIntentId = intent.id;
      await payment.save();

      if (intent.status === 'succeeded') {
        // We do NOT confirm the booking here: PAY-01 says the booking is
        // confirmed after the backend verifies the payment (Stripe webhook)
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
    } catch (err) {
      if (isStripeCardError(err)) {
        // Card declined, expired, no money...
        if (err.payment_intent?.id) {
          payment.stripePaymentIntentId = err.payment_intent.id;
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
        // e.g. an unknown paymentMethodId
        await this.markFailed(payment, err.message);
        throw new BadRequestException({
          message: err.message,
          paymentId: String(payment._id),
          canRetry: true,
        });
      }
      this.logger.error(`Stripe error: ${(err as Error).message}`);
      await this.markFailed(
        payment,
        'The payment service is unavailable. Please retry.',
      );
      throw new BadGatewayException({
        message: 'Could not reach the payment service. Please retry.',
        paymentId: String(payment._id),
      });
    }
  }

  /** Copies Stripe's REAL status into our payment */
  private async applyIntent(
    payment: PaymentDocument,
    intent: Stripe.PaymentIntent,
  ) {
    switch (intent.status) {
      case 'succeeded':
        return this.markSucceeded(payment);
      case 'requires_payment_method':
        if (payment.status === PaymentStatus.PENDING) {
          await this.markFailed(
            payment,
            intent.last_payment_error?.message ?? 'The payment failed',
          );
        }
        return;
      case 'canceled':
        if (payment.status !== PaymentStatus.SUCCEEDED) {
          payment.status = PaymentStatus.CANCELLED;
          await payment.save();
        }
        return;
      default:
        return; // "processing": wait for the next update
    }
  }

  /**
   * Payment verified -> tell the booking module to confirm the booking.
   * Safe to run twice (webhook + GET): Members 2/3 answer "already-confirmed".
   */
  private async markSucceeded(payment: PaymentDocument) {
    if (payment.status !== PaymentStatus.SUCCEEDED) {
      payment.status = PaymentStatus.SUCCEEDED;
      payment.failureMessage = null;
      await payment.save();
    }
    if (payment.bookingSettled) return;

    const disposition = await this.gateways
      .get(payment.bookingType)
      .confirmPayment({
        bookingId: String(payment.bookingId),
        userId: String(payment.userId),
        paymentId: String(payment._id),
        amountMinor: payment.amountMinor,
        currency: payment.currency,
      });

    if (disposition === 'late-payment-requires-compensation') {
      // Paid after the hold expired: the booking can't be confirmed,
      // so we give ALL the money back
      await this.refunds.requestRefund({
        paymentId: String(payment._id),
        amountMinor: payment.amountMinor,
        reason: RefundReason.LATE_PAYMENT,
        sourceActionId: `late:${String(payment._id)}`,
      });
      payment.failureMessage =
        'Paid after the hold expired. The full amount is being refunded.';
    }
    payment.bookingSettled = true;
    await payment.save();
  }

  private async markFailed(payment: PaymentDocument, message: string) {
    payment.status = PaymentStatus.FAILED;
    payment.failureMessage = message;
    await payment.save();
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
      stripePaymentIntentId: payment.stripePaymentIntentId ?? null,
      ...(message ? { message } : {}),
    };
  }
}
