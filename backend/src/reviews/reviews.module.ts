import { Module } from '@nestjs/common';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { HotelDependenciesModule } from '../hotels/hotel-dependencies.module';
import { HotelsModule } from '../hotels/hotels.module';
import { HotelsService } from '../hotels/hotels.service';
import { ReportModelModule } from '../reports/report-model.module';
import { HotelDirectory, HotelReviewEligibility, Member3BookingEligibility } from './member3.ports';
import { ReviewsController } from './reviews.controller';
import { ReviewsReadModule } from './reviews-read.module';
import { ReviewsService } from './reviews.service';

/**
 * Hotel reviews (HTL-23, HTL-24). Models and read queries come from
 * ReviewsReadModule (which Member 3 imports for HOTEL_REVIEWS). Booking eligibility
 * comes from Member 3's HotelBookingsModule and hotel lookup from HotelsModule. No cycle: HotelBookingsModule reaches
 * only ReviewsReadModule, never this module.
 */
@Module({
  imports: [ReviewsReadModule, ReportModelModule, HotelBookingsModule, HotelsModule, HotelDependenciesModule],
  controllers: [ReviewsController],
  providers: [
    ReviewsService,
    { provide: HotelReviewEligibility, useClass: Member3BookingEligibility },
    { provide: HotelDirectory, useExisting: HotelsService },
  ],
  exports: [ReviewsService, ReviewsReadModule],
})
export class ReviewsModule {}
