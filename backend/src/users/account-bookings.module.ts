import { Global, Module } from '@nestjs/common';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import {
  FLIGHT_BOOKINGS_LOOKUP,
  HOTEL_BOOKINGS_LOOKUP,
} from './account-integrations.service';

/**
 * Binds the booking services to the tokens UsersModule injects (ACC-12).
 * Global and imported once by AppModule: UsersModule is reachable from the
 * booking modules' own auth wiring, so importing them from UsersModule would
 * make a cycle.
 */
@Global()
@Module({
  imports: [FlightBookingsModule, HotelBookingsModule],
  providers: [
    { provide: FLIGHT_BOOKINGS_LOOKUP, useExisting: FlightBookingsService },
    { provide: HOTEL_BOOKINGS_LOOKUP, useExisting: HotelBookingsService },
  ],
  exports: [FLIGHT_BOOKINGS_LOOKUP, HOTEL_BOOKINGS_LOOKUP],
})
export class AccountBookingsModule {}
