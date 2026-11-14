import { Module } from '@nestjs/common';
import { Member3PersistenceModule } from './member3-persistence.module';
import { HotelDependenciesModule } from '../hotels/hotel-dependencies.module';
import { HotelBookingsService } from './hotel-bookings.service';

@Module({ imports: [Member3PersistenceModule, HotelDependenciesModule], providers: [HotelBookingsService], exports: [HotelBookingsService] })
export class HotelBookingsModule {}
