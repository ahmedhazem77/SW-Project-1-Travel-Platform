import { Module } from '@nestjs/common';
import { PaymentsCoreModule } from './payments-core.module';
import { RefundsModule } from '../refunds/refunds.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { PaymentsService } from './payments.service';
import { PaymentsReconciler } from './payments.reconciler';
import { PaymentsController } from './payments.controller';
import { BookingPoliciesController } from './booking-policies.controller';
import { BookingGatewayRegistry } from './gateways/booking-gateway';
import { FlightBookingGateway } from './gateways/flight-booking.gateway';
import { HotelBookingGateway } from './gateways/hotel-booking.gateway';

@Module({
  imports: [
    PaymentsCoreModule, // Payment collection + Stripe
    RefundsModule, // refunds for late payments
    NotificationsModule, // payment-failed notifications
    FlightBookingsModule, // Member 2: FlightBookingsService
    HotelBookingsModule, // Member 3: HotelBookingsService + BookingLifecycleService
  ],
  controllers: [PaymentsController, BookingPoliciesController],
  providers: [
    PaymentsService,
    PaymentsReconciler, // background job: fixes stuck payments
    BookingGatewayRegistry,
    FlightBookingGateway, // real flight bookings (Member 2)
    HotelBookingGateway, // real hotel bookings (Member 3)
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
