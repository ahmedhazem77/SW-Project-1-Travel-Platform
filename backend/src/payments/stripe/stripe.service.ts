import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

/**
 * The ONLY place in the project that talks to Stripe.
 * Everything else calls these functions.
 */
@Injectable()
export class StripeService {
  private readonly stripe: Stripe;
  private readonly webhookSecret?: string;

  constructor(config: ConfigService) {
    // Secret key comes from .env, never from the code
    this.stripe = new Stripe(config.getOrThrow<string>('STRIPE_SECRET_KEY'));
    this.webhookSecret = config.get<string>('STRIPE_WEBHOOK_SECRET');
  }

  // Stripe counts money in the smallest unit: $25.50 -> 2550 cents
  toMinorUnits(amount: number): number {
    return Math.round(amount * 100);
  }

  /**
   * Creates AND confirms a payment in one step.
   * paymentMethodId is a Stripe token like "pm_card_visa" (test)
   * or one created by Stripe Elements on the frontend,
   * so card details never reach our backend (PAY-01).
   */
  createAndConfirmPaymentIntent(params: {
    amount: number;
    currency: string;
    paymentMethodId: string;
    metadata: Record<string, string>;
  }): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.create({
      amount: this.toMinorUnits(params.amount),
      currency: params.currency.toLowerCase(),
      payment_method: params.paymentMethodId,
      confirm: true,
      // Card-only flow, no redirect pages (works from Swagger)
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
      metadata: params.metadata,
    });
  }

  // Retry: try the same PaymentIntent again with a (new) card
  confirmPaymentIntent(
    paymentIntentId: string,
    paymentMethodId: string,
  ): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.confirm(paymentIntentId, {
      payment_method: paymentMethodId,
    });
  }

  // Ask Stripe for the real status (we never trust the client)
  retrievePaymentIntent(
    paymentIntentId: string,
  ): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.retrieve(paymentIntentId);
  }

  // PAY-01: when the 10-minute hold expires, cancel the payment
  cancelPaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.cancel(paymentIntentId);
  }

  // PAY-03: give money back through the Stripe Refunds API
  createRefund(params: {
    paymentIntentId: string;
    amount: number;
    metadata: Record<string, string>;
  }): Promise<Stripe.Refund> {
    return this.stripe.refunds.create({
      payment_intent: params.paymentIntentId,
      amount: this.toMinorUnits(params.amount),
      metadata: params.metadata,
    });
  }

  /**
   * Checks that a webhook really came from Stripe (signature check).
   * Throws an error if the signature is fake.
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
