import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { BookingLifecycleService } from '../hotel-bookings/booking-lifecycle.service';

/**
 * What reviews need from Member 3 (hotels / hotel bookings).
 * Abstract classes = DI tokens bound in ReviewsModule:
 *  - HotelReviewEligibility -> Member 3's BookingLifecycleService.reviewEligibility
 *  - HotelDirectory -> Member 3's HotelsService.exists
 */

export interface ReviewEligibility {
  bookingId: string;
  hotelId: string;
  ownerId: string;
  /** True only for a completed stay. */
  eligible: boolean;
  /** Booking checkout date "YYYY-MM-DD" (used for the public stayMonth). */
  checkOut: string;
}

export abstract class HotelReviewEligibility {
  /**
   * Member 3's BookingLifecycleService.reviewEligibility(ownerId, bookingId).
   * Throws NotFoundException when the booking doesn't exist or belongs to
   * someone else (no existence leak).
   */
  abstract check(ownerId: Types.ObjectId, bookingId: Types.ObjectId): Promise<ReviewEligibility>;
}

export abstract class HotelDirectory {
  abstract exists(hotelId: Types.ObjectId): Promise<boolean>;
}

/**
 * Member 3's own eligibility check (exported by HotelBookingsModule). Before
 * answering it expires an overdue pending hold and completes a confirmed stay
 * whose checkout date has passed at the hotel, so a finished stay is eligible
 * even if Member 3's reconciler hasn't run yet.
 */
@Injectable()
export class Member3BookingEligibility extends HotelReviewEligibility {
  constructor(private readonly lifecycle: BookingLifecycleService) {
    super();
  }

  async check(ownerId: Types.ObjectId, bookingId: Types.ObjectId): Promise<ReviewEligibility> {
    const e = await this.lifecycle.reviewEligibility(ownerId, bookingId);
    return {
      bookingId: e.bookingId,
      hotelId: e.hotelId,
      ownerId: e.ownerId,
      eligible: e.eligible,
      checkOut: e.checkOut,
    };
  }
}
