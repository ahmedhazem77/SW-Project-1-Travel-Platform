import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AirlinesModule } from '../airlines/airlines.module';
import { AirportsController } from './airports.controller';
import { AirportsService } from './airports.service';
import { FlightDependenciesModule } from './flight-dependencies.module';
import { FlightInventoryService } from './flight-inventory.service';
import { FlightSearchService } from './flight-search.service';
import { FlightsController } from './flights.controller';
import { FlightsService } from './flights.service';
import { Airport, AirportSchema } from '../reference/schemas/airport.schema';
import { Flight, FlightSchema } from './schemas/flight.schema';

// FlightSearchService is exported for itineraries (Member 5).
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Flight.name, schema: FlightSchema },
      { name: Airport.name, schema: AirportSchema },
    ]),
    AirlinesModule,
    FlightDependenciesModule,
  ],
  controllers: [FlightsController, AirportsController],
  providers: [FlightsService, FlightSearchService, FlightInventoryService, AirportsService],
  exports: [
    FlightsService,
    FlightSearchService,
    FlightInventoryService,
    AirportsService,
    AirlinesModule,
    FlightDependenciesModule,
  ],
})
export class FlightsModule {}
