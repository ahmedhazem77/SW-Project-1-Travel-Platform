import { Module } from '@nestjs/common';
import { BookingNotificationsReceiver } from '../notifications/receivers/booking-notifications.receiver';
import { BookingPaymentsReceiver } from '../payments/receivers/booking-payments.receiver';
import { PaymentReceiversModule } from '../payments/receivers/payment-receivers.module';
import {
  FLIGHT_NOTIFICATIONS,
  FLIGHT_PAYMENTS,
  FlightDependencies,
} from './flight-dependencies';

// FLIGHT_PAYMENTS and FLIGHT_NOTIFICATIONS are Member 4's receivers, reused as
// they are (useExisting, so there is one instance of each). PaymentReceiversModule
// imports no booking module, so there is no import loop.
// FLIGHT_IDENTITY is bound in AppModule and looked up on first use, see
// docs/member2-flights.md. A missing port still answers 503.
@Module({
  imports: [PaymentReceiversModule],
  providers: [
    FlightDependencies,
    { provide: FLIGHT_PAYMENTS, useExisting: BookingPaymentsReceiver },
    { provide: FLIGHT_NOTIFICATIONS, useExisting: BookingNotificationsReceiver },
  ],
  exports: [FlightDependencies, FLIGHT_PAYMENTS, FLIGHT_NOTIFICATIONS],
})
export class FlightDependenciesModule {}
