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
// Replace these providers with agreed adapters imported from the owning modules.
// Null means unavailable, never an authentication or payment bypass.
@Module({
  imports: [ReviewsReadModule],
  providers: [
    ...ports.map((provide) => ({ provide, useValue: null })),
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
