import { Module } from '@nestjs/common';
import { Member3PersistenceModule } from '../hotel-bookings/member3-persistence.module';
import { HotelDependenciesModule } from './hotel-dependencies.module';
import { HotelsService } from './hotels.service';

@Module({ imports: [Member3PersistenceModule, HotelDependenciesModule], providers: [HotelsService], exports: [HotelsService] })
export class HotelsModule {}
