import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

/**
 * The ONLY place in the project that talks to Stripe.
 * All amounts here are already in cents (minor units).
 */
@Injectable()
export class StripeService {
  private readonly stripe: Stripe;
  private readonly webhookSecret?: string;

  constructor(config: ConfigService) {
    // The secret key comes from .env, never from the code
    this.stripe = new Stripe(config.getOrThrow<string>('STRIPE_SECRET_KEY'));
    this.webhookSecret = config.get<string>('STRIPE_WEBHOOK_SECRET');
  }

  /**
   * Creates AND confirms a payment in one step.
   * paymentMethodId is a Stripe token like "pm_card_visa" (test mode)
   * or one made by Stripe Elements on the frontend,
   * so card numbers never reach our backend (PAY-01).
   */
  createAndConfirmPaymentIntent(params: {
    amountMinor: number;
    currency: string;
    paymentMethodId: string;
    metadata: Record<string, string>;
    idempotencyKey: string;
  }): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.create(
      {
        amount: params.amountMinor,
        currency: params.currency.toLowerCase(), // Stripe wants "usd"
        payment_method: params.paymentMethodId,
        confirm: true,
        // Card only, no redirect pages (so it works from Swagger)
        automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
        metadata: params.metadata,
      },
      // Same key twice = Stripe returns the same payment, never charges twice
      { idempotencyKey: params.idempotencyKey },
    );
  }

  // Retry: try the same PaymentIntent again with another card
  confirmPaymentIntent(
    paymentIntentId: string,
    paymentMethodId: string,
    idempotencyKey: string,
  ): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.confirm(
      paymentIntentId,
      { payment_method: paymentMethodId },
      // A double-click on "retry" sends the same key -> charged once
      { idempotencyKey },
    );
  }

  /**
   * Recovery: our server crashed after asking Stripe but before saving
   * the PaymentIntent id. We find it again by our paymentId in metadata.
   */
  async findPaymentIntentByPaymentId(
    paymentId: string,
  ): Promise<Stripe.PaymentIntent | null> {
    const result = await this.stripe.paymentIntents.search({
      query: `metadata['paymentId']:'${paymentId}'`,
      limit: 1,
    });
    return result.data[0] ?? null;
  }

  // Ask Stripe for the real status (we never trust the client)
  retrievePaymentIntent(
    paymentIntentId: string,
  ): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.retrieve(paymentIntentId);
  }

  // PAY-01: when the hold expires, cancel the payment
  cancelPaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.cancel(paymentIntentId);
  }

  // PAY-03: give money back through the Stripe Refunds API
  createRefund(params: {
    paymentIntentId: string;
    amountMinor: number;
    metadata: Record<string, string>;
    idempotencyKey: string;
  }): Promise<Stripe.Refund> {
    return this.stripe.refunds.create(
      {
        payment_intent: params.paymentIntentId,
        amount: params.amountMinor,
        metadata: params.metadata,
      },
      { idempotencyKey: params.idempotencyKey },
    );
  }

  // Ask Stripe for a refund's real status (used by the background job)
  retrieveRefund(refundId: string): Promise<Stripe.Refund> {
    return this.stripe.refunds.retrieve(refundId);
  }

  /**
   * Checks that a webhook really came from Stripe (signature check).
   * Throws if the signature is fake.
   */
  constructWebhookEvent(rawBody: Buffer, signature: string): Stripe.Event {
    if (!this.webhookSecret) {
      throw new Error('STRIPE_WEBHOOK_SECRET is not set in .env');
    }
    return this.stripe.webhooks.constructEvent(
      rawBody,
      signature,
      this.webhookSecret,
    );
  }
}

// Helper: is this error a Stripe card problem (declined, expired card...)?
export function isStripeCardError(
  err: unknown,
): err is Stripe.errors.StripeCardError {
  return err instanceof Stripe.errors.StripeCardError;
}

// Helper: did Stripe reject our request (e.g. an unknown payment method id)?
export function isStripeInvalidRequest(
  err: unknown,
): err is Stripe.errors.StripeInvalidRequestError {
  return err instanceof Stripe.errors.StripeInvalidRequestError;
}

/**
 * Helper: did Stripe clearly REJECT the request (4xx, e.g. "amount too
 * large")? Then retrying will not help. Network errors / Stripe being down
 * are NOT rejections: those are retried later by the background job.
 */
export function isStripeRejection(err: unknown): boolean {
  if (!(err instanceof Stripe.errors.StripeError)) return false;
  const status = err.statusCode ?? 0;
  return status >= 400 && status < 500 && status !== 429;
}
