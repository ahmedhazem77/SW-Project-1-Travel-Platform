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
import { MediaLookupModule } from '../media/lookup/media-lookup.module';
import { MediaAdapter } from './adapters/media.adapter';
const ports = [
  HOTEL_IDENTITY,
  HOTEL_REFERENCE,
  HOTEL_MEDIA,
  HOTEL_REVIEWS,
  HOTEL_PAYMENTS,
  HOTEL_NOTIFICATIONS,
];
// Replace the remaining null providers with agreed adapters imported from the
// owning modules. Null means unavailable, never an authentication or payment bypass.
// HOTEL_MEDIA resolves photos through Member 6's owner-checked MediaLookupModule.
@Module({
  imports: [MediaLookupModule],
  providers: [
    ...ports
      .filter((provide) => provide !== HOTEL_MEDIA)
      .map((provide) => ({ provide, useValue: null })),
    { provide: HOTEL_MEDIA, useExisting: MediaAdapter },
    MediaAdapter,
    HotelDependencies,
  ],
  exports: [...ports, HotelDependencies],
})
export class HotelDependenciesModule {}
