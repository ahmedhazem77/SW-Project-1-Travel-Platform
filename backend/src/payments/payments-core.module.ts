import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Payment, PaymentSchema } from './schemas/payment.schema';
import { StripeService } from './stripe/stripe.service';

/**
 * The basic payment pieces (Payment collection + Stripe).
 * Kept separate on purpose: it imports NO booking modules,
 * so Refunds and the receivers can use it without circular imports.
 */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Payment.name, schema: PaymentSchema }]),
  ],
  providers: [StripeService],
  exports: [StripeService, MongooseModule],
})
export class PaymentsCoreModule {}
