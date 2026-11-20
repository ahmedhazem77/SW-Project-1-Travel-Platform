import { Module } from '@nestjs/common';
import {
  HotelDependencies,
  HOTEL_IDENTITY,
  HOTEL_REFERENCE,
  HOTEL_MEDIA,
  HOTEL_REVIEWS,
  HOTEL_PAYMENTS,
  HOTEL_NOTIFICATIONS,
} from './hotel-dependencies';
const ports = [
  HOTEL_IDENTITY,
  HOTEL_REFERENCE,
  HOTEL_MEDIA,
  HOTEL_REVIEWS,
  HOTEL_PAYMENTS,
  HOTEL_NOTIFICATIONS,
];
// Replace these providers with agreed adapters imported from the owning modules.
// Null means unavailable, never an authentication or payment bypass.
@Module({
  providers: [
    ...ports.map((provide) => ({ provide, useValue: null })),
    HotelDependencies,
  ],
  exports: [...ports, HotelDependencies],
})
export class HotelDependenciesModule {}
