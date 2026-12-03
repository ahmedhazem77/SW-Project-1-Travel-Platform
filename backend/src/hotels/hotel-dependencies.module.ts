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
import {
  PLATFORM_ADAPTERS,
  IdentityAdapter,
  ReferenceAdapter,
  PaymentsAdapter,
  NotificationsAdapter,
} from './adapters/platform.adapters';
const ports = [
  HOTEL_IDENTITY,
  HOTEL_REFERENCE,
  HOTEL_MEDIA,
  HOTEL_PAYMENTS,
  HOTEL_NOTIFICATIONS,
];
// Identity, reference, payments and notifications are bound to the owning modules'
// services by lazy adapters; a provider absent from the host app fails closed (503).
// HOTEL_MEDIA resolves photos through Member 6's owner-checked MediaLookupModule.
@Module({
  imports: [MediaLookupModule, ReviewsReadModule],
  providers: [
    ...PLATFORM_ADAPTERS,
    { provide: HOTEL_IDENTITY, useExisting: IdentityAdapter },
    { provide: HOTEL_REFERENCE, useExisting: ReferenceAdapter },
    { provide: HOTEL_PAYMENTS, useExisting: PaymentsAdapter },
    { provide: HOTEL_NOTIFICATIONS, useExisting: NotificationsAdapter },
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
