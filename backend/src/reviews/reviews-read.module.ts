import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UserDirectoryService } from '../common/user-directory';
import { ReviewReadService } from './review-read.service';
import { HotelReviewStats, HotelReviewStatsSchema } from './schemas/hotel-review-stats.schema';
import { Review, ReviewSchema } from './schemas/review.schema';

/**
 * Review models + read-only queries. Imports NOTHING from Member 3, so Member 3's
 * HotelDependenciesModule can import this module and bind
 *   { provide: HOTEL_REVIEWS, useExisting: ReviewReadService }
 * without a circular dependency (ReviewsModule, which writes reviews, depends on
 * Member 3's bookings).
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Review.name, schema: ReviewSchema },
      { name: HotelReviewStats.name, schema: HotelReviewStatsSchema },
    ]),
  ],
  providers: [ReviewReadService, UserDirectoryService],
  exports: [MongooseModule, ReviewReadService],
})
export class ReviewsReadModule {}
