import { Module } from '@nestjs/common';
import { Member3PersistenceModule } from './member3-persistence.module';
import { HotelDependenciesModule } from '../hotels/hotel-dependencies.module';
import { HotelBookingsService } from './hotel-bookings.service';
import { BookingLifecycleService } from './booking-lifecycle.service';
import { BookingReconcilerService } from './booking-reconciler.service';
import { BookingCancellationService } from './booking-cancellation.service';
import { BookingActionsService } from './booking-actions.service';

@Module({ imports: [Member3PersistenceModule, HotelDependenciesModule], providers: [HotelBookingsService, BookingLifecycleService, BookingReconcilerService, BookingCancellationService, BookingActionsService], exports: [HotelBookingsService, BookingLifecycleService] })
export class HotelBookingsModule {}
