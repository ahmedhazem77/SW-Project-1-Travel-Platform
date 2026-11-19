import { Module } from '@nestjs/common';
import { FlightDependencies } from './flight-dependencies';

// The identity, payments and notifications adapters (FLIGHT_IDENTITY,
// FLIGHT_PAYMENTS, FLIGHT_NOTIFICATIONS) are provided by the module that wires
// the app together and looked up on first use, see docs/member2-flights.md.
// Without them the dependent operations answer 503 instead of pretending.
@Module({
  providers: [FlightDependencies],
  exports: [FlightDependencies],
})
export class FlightDependenciesModule {}
