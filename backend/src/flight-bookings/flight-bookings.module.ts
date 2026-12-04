import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FlightsModule } from '../flights/flights.module';
import { FlightActionsService } from './flight-actions.service';
import { FlightBookingsController } from './flight-bookings.controller';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightHoldsService } from './flight-holds.service';
import { FlightManifestController } from './flight-manifest.controller';
import { FlightWorker } from './flight-worker';
import { SeatSelectionController } from './seat-selection.controller';
import { SeatSelectionService } from './seat-selection.service';
import { FlightBooking, FlightBookingSchema } from './schemas/flight-booking.schema';
import { FlightHold, FlightHoldSchema } from './schemas/flight-hold.schema';
import { FlightSeat, FlightSeatSchema } from './schemas/flight-seat.schema';

// FlightBookingsService is exported for the other modules:
//  Member 4: getPolicies, acceptPolicies, getPayable, confirmPayment (their flight gateway calls them)
//  Member 1: listForAdmin (ACC-17), hasUpcomingConfirmedBookings (ACC-12)
//  Member 6: getETicket, passengerCsv
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FlightHold.name, schema: FlightHoldSchema },
      { name: FlightBooking.name, schema: FlightBookingSchema },
      { name: FlightSeat.name, schema: FlightSeatSchema },
    ]),
    FlightsModule,
  ],
  controllers: [FlightBookingsController, FlightManifestController, SeatSelectionController],
  providers: [FlightHoldsService, FlightBookingsService, FlightActionsService, FlightWorker, SeatSelectionService],
  exports: [FlightBookingsService, FlightHoldsService, SeatSelectionService],
})
export class FlightBookingsModule {}
