import { Module } from '@nestjs/common';
import { FlightTicketSource, UnavailableFlightTicketSource } from './member2.ports';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

/** Flight e-tickets (FLT-23). The passenger export (FLT-29) is Member 2's. */
@Module({
  controllers: [TicketsController],
  providers: [
    TicketsService,
    // TODO: Member 2: adapter around their flight bookings service (getETicketData).
    { provide: FlightTicketSource, useClass: UnavailableFlightTicketSource },
  ],
  exports: [TicketsService],
})
export class TicketsModule {}
