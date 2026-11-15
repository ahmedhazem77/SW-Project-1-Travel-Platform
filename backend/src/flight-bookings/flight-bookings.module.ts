import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FlightsModule } from '../flights/flights.module';
import { FlightActionsService } from './flight-actions.service';
import { FlightBookingsController } from './flight-bookings.controller';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightHoldsService } from './flight-holds.service';
import { FlightManifestController } from './flight-manifest.controller';
import { FlightWorker } from './flight-worker';
import { FlightBooking, FlightBookingSchema } from './schemas/flight-booking.schema';
import { FlightHold, FlightHoldSchema } from './schemas/flight-hold.schema';

// FlightBookingsService is exported for the other modules:
//  Member 4: getPolicies, acceptPolicies, getPayable, confirmPayment
//  Member 1: listForAdmin (admin booking list)
//  Member 6: getETicket, passengerCsv
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FlightHold.name, schema: FlightHoldSchema },
      { name: FlightBooking.name, schema: FlightBookingSchema },
    ]),
    FlightsModule,
  ],
  controllers: [FlightBookingsController, FlightManifestController],
  providers: [FlightHoldsService, FlightBookingsService, FlightActionsService, FlightWorker],
  exports: [FlightBookingsService, FlightHoldsService],
})
export class FlightBookingsModule {}
