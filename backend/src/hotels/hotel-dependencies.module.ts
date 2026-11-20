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
import type { ReviewPort } from './hotel-dependencies';
import { ReviewsReadModule } from '../reviews/reviews-read.module';
import { ReviewReadService } from '../reviews/review-read.service';
const ports = [
  HOTEL_IDENTITY,
  HOTEL_REFERENCE,
  HOTEL_MEDIA,
  HOTEL_PAYMENTS,
  HOTEL_NOTIFICATIONS,
];
// Replace the remaining null providers with agreed adapters imported from the
// owning modules. Null means unavailable, never an authentication or payment bypass.
// HOTEL_MEDIA resolves photos through Member 6's owner-checked MediaLookupModule.
@Module({

  imports: [MediaLookupModule, ReviewsReadModule],
  providers: [
    ...ports
      .filter(
        (port) =>
          port.provide !== HOTEL_MEDIA &&
          port.provide !== HOTEL_REVIEWS,
      )
      .map((port) => ({
        provide: port.provide,
        useValue: null,
      })),

    MediaAdapter,
    {
      provide: HOTEL_MEDIA,
      useExisting: MediaAdapter,
    },
    {
      provide: HOTEL_REVIEWS,
      inject: [ReviewReadService],
      useFactory: (reviews: ReviewReadService): ReviewPort => reviews,
    },

    HotelDependencies,
  ],
  exports: [...ports, HOTEL_REVIEWS, HotelDependencies],
})
export class HotelDependenciesModule {}
