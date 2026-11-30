import { Module } from '@nestjs/common';
import { PaymentsCoreModule } from '../payments-core.module';
import { RefundsModule } from '../../refunds/refunds.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { BookingPaymentsReceiver } from './booking-payments.receiver';

/**
 * What Members 2 and 3 import to plug in Payments + Notifications.
 * It does NOT import any booking module -> no circular imports.
 *
 *   FLIGHT_PAYMENTS / HOTEL_PAYMENTS          -> BookingPaymentsReceiver
 *   FLIGHT_NOTIFICATIONS / HOTEL_NOTIFICATIONS -> BookingNotificationsReceiver
 */
@Module({
  imports: [PaymentsCoreModule, RefundsModule, NotificationsModule],
  providers: [BookingPaymentsReceiver],
  exports: [BookingPaymentsReceiver, NotificationsModule],
})
export class PaymentReceiversModule {}
