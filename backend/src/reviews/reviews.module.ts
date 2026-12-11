import { Module } from '@nestjs/common';
import { ModeratorAssignmentsModule } from '../admin/moderator-assignments.module';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { ReportModelModule } from '../reports/report-model.module';
import { HotelDirectory, HotelReviewEligibility, Member3BookingEligibility, RawHotelDirectory } from './member3.ports';
import { ReviewsController } from './reviews.controller';
import { ReviewsReadModule } from './reviews-read.module';
import { ReviewsService } from './reviews.service';

/**
 * Hotel reviews (HTL-23, HTL-24). Models and read queries come from
 * ReviewsReadModule (which Member 3 imports for HOTEL_REVIEWS). Booking eligibility
 * comes from Member 3's HotelBookingsModule. No cycle: HotelBookingsModule reaches
 * only ReviewsReadModule, never this module.
 */
@Module({
  imports: [ModeratorAssignmentsModule, ReviewsReadModule, ReportModelModule, HotelBookingsModule],
  controllers: [ReviewsController],
  providers: [
    ReviewsService,
    { provide: HotelReviewEligibility, useClass: Member3BookingEligibility },
    // TEMP: until Member 3 exports HotelsService.exists (see member3.ports.ts).
    { provide: HotelDirectory, useClass: RawHotelDirectory },
  ],
  exports: [ReviewsService, ReviewsReadModule],
})
export class ReviewsModule {}
