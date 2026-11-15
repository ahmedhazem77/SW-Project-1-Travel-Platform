import { Module } from '@nestjs/common';
import { PaymentsCoreModule } from './payments-core.module';
import { PaymentReceiversModule } from './receivers/payment-receivers.module';
import { RefundsModule } from '../refunds/refunds.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { BookingPoliciesController } from './booking-policies.controller';
import { BookingGatewayRegistry } from './gateways/booking-gateway';
import { TestBookingGateway } from './testing/test-booking.gateway';
import { TestBookingsController } from './testing/test-bookings.controller';

@Module({
  imports: [
    PaymentsCoreModule, // Payment collection + Stripe
    RefundsModule, // refunds for late payments
    NotificationsModule, // payment-failed notifications
    PaymentReceiversModule, // receivers (used by the test booking)
  ],
  controllers: [
    PaymentsController,
    BookingPoliciesController,
    TestBookingsController, // TEMPORARY
  ],
  providers: [
    PaymentsService,
    BookingGatewayRegistry,
    TestBookingGateway, // TEMPORARY
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
