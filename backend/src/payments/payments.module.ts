import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Payment, PaymentSchema } from './schemas/payment.schema';
import {
  PolicyAcceptance,
  PolicyAcceptanceSchema,
} from './schemas/policy-acceptance.schema';
import { StripeService } from './stripe/stripe.service';
import { BookingProviderRegistry } from './bookings/booking-provider.registry';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Payment.name, schema: PaymentSchema },
      { name: PolicyAcceptance.name, schema: PolicyAcceptanceSchema },
    ]),
  ],
  providers: [StripeService, BookingProviderRegistry],
  // Refunds uses StripeService and Payment;
  // Flights/Hotels use BookingProviderRegistry to plug in.
  exports: [StripeService, BookingProviderRegistry, MongooseModule],
})
export class PaymentsModule {}
