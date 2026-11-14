import { Module } from '@nestjs/common';
import { Member3PersistenceModule } from '../hotel-bookings/member3-persistence.module';
import { HotelDependenciesModule } from '../hotels/hotel-dependencies.module';
import { RoomsService } from './rooms.service';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';

@Module({ imports: [Member3PersistenceModule, HotelDependenciesModule, HotelBookingsModule], providers: [RoomsService], exports: [RoomsService] })
export class RoomsModule {}
