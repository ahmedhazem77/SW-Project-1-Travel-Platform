import { Module } from '@nestjs/common';
import { Member3PersistenceModule } from '../hotel-bookings/member3-persistence.module';
import { HotelDependenciesModule } from './hotel-dependencies.module';
import { HotelsService } from './hotels.service';
import { HotelSearchService } from './hotel-search.service';
import { RoomsModule } from '../rooms/rooms.module';

@Module({ imports: [Member3PersistenceModule, HotelDependenciesModule, RoomsModule], providers: [HotelsService, HotelSearchService], exports: [HotelsService, HotelSearchService] })
export class HotelsModule {}
