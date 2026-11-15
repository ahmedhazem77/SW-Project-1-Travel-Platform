import { Module } from '@nestjs/common';
import { ETicketSource, UnavailableETicketSource } from './member2.ports';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

/** Flight e-ticket PDF (FLT-23). The passenger export (FLT-29) is Member 2's. */
@Module({
  controllers: [TicketsController],
  providers: [
    TicketsService,
    // TODO: once Member 2's branch is merged, import FlightBookingsModule and use
    // { provide: ETicketSource, useExisting: FlightBookingsService }.
    { provide: ETicketSource, useClass: UnavailableETicketSource },
  ],
  exports: [TicketsService],
})
export class TicketsModule {}
