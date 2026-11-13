import { Module } from '@nestjs/common';
import { Member3PersistenceModule } from '../hotel-bookings/member3-persistence.module';
import { HotelDependenciesModule } from '../hotels/hotel-dependencies.module';

@Module({ imports: [Member3PersistenceModule, HotelDependenciesModule] })
export class RoomsModule {}
