import { Module } from '@nestjs/common';
import {
  AirlineModeratorCheck,
  DenyAllAirlineModeratorCheck,
  FlightTicketSource,
  UnavailableFlightTicketSource,
} from './member2.ports';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

/** Flight e-tickets (FLT-23) and passenger export (FLT-29). */
@Module({
  controllers: [TicketsController],
  providers: [
    TicketsService,
    // TODO: Member 2: adapter around their flight bookings service (getETicketData, getFlightPassengers).
    { provide: FlightTicketSource, useClass: UnavailableFlightTicketSource },
    // TODO: Member 1/2: real airline moderator assignment check. Until then ONLY ADMINS can export.
    { provide: AirlineModeratorCheck, useClass: DenyAllAirlineModeratorCheck },
  ],
  exports: [TicketsService],
})
export class TicketsModule {}
