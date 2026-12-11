import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RefundReadModule } from '../refunds/refund-read.module';
import { FlightsModule } from '../flights/flights.module';
import { FlightActionsService } from './flight-actions.service';
import { FlightBookingsController } from './flight-bookings.controller';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightChangesService } from './flight-changes.service';
import { FlightHoldsService } from './flight-holds.service';
import { FlightSeatMapController } from './flight-seat-map.controller';
import { FlightSeatsService } from './flight-seats.service';
import { FlightManifestController } from './flight-manifest.controller';
import { FlightWorker } from './flight-worker';
import { FlightBooking, FlightBookingSchema } from './schemas/flight-booking.schema';
import { FlightChange, FlightChangeSchema } from './schemas/flight-change.schema';
import { FlightHold, FlightHoldSchema } from './schemas/flight-hold.schema';
import { FlightSeat, FlightSeatSchema } from './schemas/flight-seat.schema';

// FlightBookingsService is exported for the other modules:
//  Member 4: FlightChangesService (same four calls for a flight change), getPolicies, acceptPolicies, getPayable, confirmPayment (their flight gateway calls them)
//  Member 1: listForAdmin (ACC-17), hasUpcomingConfirmedBookings (ACC-12)
//  Member 6: getETicket, passengerCsv
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FlightHold.name, schema: FlightHoldSchema },
      { name: FlightBooking.name, schema: FlightBookingSchema },
      { name: FlightChange.name, schema: FlightChangeSchema },
      { name: FlightSeat.name, schema: FlightSeatSchema },
    ]),
    FlightsModule,
    RefundReadModule,
  ],
  controllers: [FlightBookingsController, FlightManifestController, FlightSeatMapController],
  providers: [FlightHoldsService, FlightBookingsService, FlightSeatsService, FlightChangesService, FlightActionsService, FlightWorker],
  exports: [FlightBookingsService, FlightChangesService, FlightHoldsService],
})
export class FlightBookingsModule {}
