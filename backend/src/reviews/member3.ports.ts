import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Types } from 'mongoose';

/**
 * What reviews need from Member 3 (hotels / hotel bookings).
 * Abstract classes = DI tokens: ReviewsModule binds them to the TEMP adapters
 * below until Member 3's branch is merged into develop.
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
   * Same contract as Member 3's BookingLifecycleService.reviewEligibility(ownerId, bookingId),
   * plus `checkOut`. Throws NotFoundException when the booking doesn't exist or
   * belongs to someone else (no existence leak).
   */
  abstract check(ownerId: Types.ObjectId, bookingId: Types.ObjectId): Promise<ReviewEligibility>;
}

export abstract class HotelDirectory {
  abstract exists(hotelId: Types.ObjectId): Promise<boolean>;
}

/** Field/collection names on Member 3's branch (feature/HTL-member3-hotels). */
const HOTEL_BOOKINGS_COLLECTION = 'hotelBookings';
const HOTELS_COLLECTION = 'hotels';

type RawBooking = {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  hotelId: Types.ObjectId;
  status: string;
  checkOut: string;
};

/**
 * TEMP: reads Member 3's `hotelBookings` collection directly (read-only).
 * TODO: replace with Member 3's BookingLifecycleService.reviewEligibility once
 * merged. Difference until then: this adapter does NOT run their reconciliation
 * (confirmed -> completed after the local checkout date), so a stay counts as
 * completed only once Member 3 has already marked it 'completed'.
 * Their method also needs to return checkOut (asked of Member 3).
 */
@Injectable()
export class RawHotelBookingEligibility extends HotelReviewEligibility {
  constructor(@InjectConnection() private readonly connection: Connection) {
    super();
  }

  async check(ownerId: Types.ObjectId, bookingId: Types.ObjectId): Promise<ReviewEligibility> {
    const b = await this.connection
      .collection<RawBooking>(HOTEL_BOOKINGS_COLLECTION)
      .findOne(
        { _id: bookingId },
        { projection: { ownerId: 1, hotelId: 1, status: 1, checkOut: 1 } },
      );
    if (!b || !b.ownerId?.equals(ownerId)) throw new NotFoundException('Reservation not found');
    return {
      bookingId: b._id.toString(),
      hotelId: b.hotelId.toString(),
      ownerId: b.ownerId.toString(),
      eligible: b.status === 'completed',
      checkOut: b.checkOut,
    };
  }
}

/** TEMP: reads Member 3's `hotels` collection (_id only). TODO: use Member 3's HotelsService once agreed. */
@Injectable()
export class RawHotelDirectory extends HotelDirectory {
  constructor(@InjectConnection() private readonly connection: Connection) {
    super();
  }

  async exists(hotelId: Types.ObjectId): Promise<boolean> {
    const n = await this.connection
      .collection(HOTELS_COLLECTION)
      .countDocuments({ _id: hotelId }, { limit: 1 });
    return n > 0;
  }
}
