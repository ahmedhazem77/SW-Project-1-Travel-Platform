import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HotelSchema } from '../hotels/schemas/hotel.schema';
import { RoomSchema } from '../rooms/schemas/room.schema';
import { RoomAvailabilitySchema } from '../rooms/schemas/room-availability.schema';
import { HotelBookingSchema } from './schemas/hotel-booking.schema';
import { RoomNightLockSchema } from './schemas/room-night-lock.schema';
import { CLOCK, systemClock } from '../hotels/hotel.types';
import { InventoryTransactionService } from './inventory-transaction.service';
export const hotelModels = [
  { name: 'Hotel', schema: HotelSchema },
  { name: 'Room', schema: RoomSchema },
  { name: 'RoomAvailability', schema: RoomAvailabilitySchema },
  { name: 'HotelBooking', schema: HotelBookingSchema },
  { name: 'RoomNightLock', schema: RoomNightLockSchema },
];
@Module({
  imports: [MongooseModule.forFeature(hotelModels)],
  providers: [
    { provide: CLOCK, useValue: systemClock },
    InventoryTransactionService,
  ],
  exports: [MongooseModule, CLOCK, InventoryTransactionService],
})
export class Member3PersistenceModule {}
