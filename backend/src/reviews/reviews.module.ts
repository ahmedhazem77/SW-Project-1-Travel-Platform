import { Module } from '@nestjs/common';
import { ReportModelModule } from '../reports/report-model.module';
import { HotelDirectory, HotelReviewEligibility, RawHotelBookingEligibility, RawHotelDirectory } from './member3.ports';
import { ReviewsController } from './reviews.controller';
import { ReviewsReadModule } from './reviews-read.module';
import { ReviewsService } from './reviews.service';

/**
 * Hotel reviews (HTL-23, HTL-24). Models and read queries come from
 * ReviewsReadModule (which Member 3 can import for HOTEL_REVIEWS).
 */
@Module({
  imports: [ReviewsReadModule, ReportModelModule],
  controllers: [ReviewsController],
  providers: [
    ReviewsService,
    // TODO: replace with Member 3's services once feature/HTL-member3-hotels is merged:
    // HotelReviewEligibility -> adapter around BookingLifecycleService.reviewEligibility,
    // HotelDirectory -> adapter around their hotel lookup.
    { provide: HotelReviewEligibility, useClass: RawHotelBookingEligibility },
    { provide: HotelDirectory, useClass: RawHotelDirectory },
  ],
  exports: [ReviewsService, ReviewsReadModule],
})
export class ReviewsModule {}
