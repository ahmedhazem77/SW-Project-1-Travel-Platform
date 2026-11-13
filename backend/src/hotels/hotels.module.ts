import { Module } from '@nestjs/common';
import { Member3PersistenceModule } from '../hotel-bookings/member3-persistence.module';
import { HotelDependenciesModule } from './hotel-dependencies.module';

@Module({ imports: [Member3PersistenceModule, HotelDependenciesModule] })
export class HotelsModule {}
