
import { Module } from '@nestjs/common';

import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';

import { ETicketSource } from './member2.ports';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [FlightBookingsModule],
  controllers: [TicketsController],
  providers: [
    TicketsService,
    {
      provide: ETicketSource,
      useExisting: FlightBookingsService,
    },
  ],
  exports: [TicketsService],
})
export class TicketsModule {}
