import { Module } from '@nestjs/common';
import { RefundReadModule } from '../refunds/refund-read.module';
import { Member3PersistenceModule } from './member3-persistence.module';
import { HotelDependenciesModule } from '../hotels/hotel-dependencies.module';
import { HotelBookingsService } from './hotel-bookings.service';
import { BookingLifecycleService } from './booking-lifecycle.service';
import { BookingReconcilerService } from './booking-reconciler.service';
import { BookingCancellationService } from './booking-cancellation.service';
import { BookingActionsService } from './booking-actions.service';
import { HotelBookingsController } from './hotel-bookings.controller';

@Module({
  imports: [Member3PersistenceModule, HotelDependenciesModule, RefundReadModule],
  controllers: [HotelBookingsController],
  providers: [
    HotelBookingsService,
    BookingLifecycleService,
    BookingReconcilerService,
    BookingCancellationService,
    BookingActionsService,
  ],
  exports: [HotelBookingsService, BookingLifecycleService],
})
export class HotelBookingsModule {}
