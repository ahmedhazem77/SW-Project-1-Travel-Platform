import { Module } from '@nestjs/common';
import {
  FLIGHT_IDENTITY,
  FLIGHT_NOTIFICATIONS,
  FLIGHT_PAYMENTS,
  FlightDependencies,
} from './flight-dependencies';

const ports = [FLIGHT_IDENTITY, FLIGHT_PAYMENTS, FLIGHT_NOTIFICATIONS];

// Swap these null values for the real adapters from Members 1 and 4.
// Null means "not available yet", never a bypass.
@Module({
  providers: [
    ...ports.map((provide) => ({ provide, useValue: null })),
    FlightDependencies,
  ],
  exports: [...ports, FlightDependencies],
})
export class FlightDependenciesModule {}
