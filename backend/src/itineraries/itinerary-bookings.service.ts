import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { FlightBookingStatus } from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import { LinkBookingDto } from './dto/link-booking.dto';
import { ItinerariesService } from './itineraries.service';
import { BudgetCategory } from './schemas/budget-entry.schema';
import { Itinerary } from './schemas/itinerary.schema';
import type { ItineraryDocument } from './schemas/itinerary.schema';

interface LinkedBooking {
  title: string;
  description: string;
  category: BudgetCategory;
  amountMinor: number;
  currency: string;
}

/**
 * ITN-27: attaches a confirmed booking to an itinerary day as an activity
 * plus a budget entry. Bookings are read only through the booking modules'
 * owner-scoped lookups; both writes happen in one atomic update.
 */
@Injectable()
export class ItineraryBookingsService {
  constructor(
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<Itinerary>,
    private readonly itineraries: ItinerariesService,
    private readonly flightBookings: FlightBookingsService,
    private readonly hotelBookings: HotelBookingsService,
  ) {}

  async link(
    itineraryId: string,
    userId: string,
    dto: LinkBookingDto,
  ): Promise<ItineraryDocument> {
    const itinerary = await this.itineraries.findOne(itineraryId, userId);
    const dayId = new Types.ObjectId(dto.dayId);
    const bookingId = new Types.ObjectId(dto.bookingId);
    if (
      !itinerary.days.some(
        (d) => String((d as { _id?: unknown })._id) === dto.dayId,
      )
    ) {
      throw new NotFoundException('Day not found');
    }
    const booking = await this.load(dto, new Types.ObjectId(userId));

    const updated = await this.itineraryModel
      .findOneAndUpdate(
        {
          _id: itinerary._id,
          'days._id': dayId,
          'days.activities.bookingId': { $ne: bookingId },
        },
        {
          $push: {
            'days.$[d].activities': {
              title: booking.title,
              description: booking.description,
              images: [],
              bookingType: dto.type,
              bookingId,
            },
            'days.$[d].budgets': {
              category: booking.category,
              description: booking.description,
              amountMinor: booking.amountMinor,
              currency: booking.currency,
              bookingId,
            },
          },
        },
        { arrayFilters: [{ 'd._id': dayId }], returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      // The filter fails on a duplicate link or when the day was deleted meanwhile.
      const linked = await this.itineraryModel
        .exists({ _id: itinerary._id, 'days.activities.bookingId': bookingId })
        .exec();
      if (linked)
        throw new ConflictException(
          'This booking is already linked to the itinerary',
        );
      throw new NotFoundException('Day not found');
    }
    return updated;
  }

  // The traveler role never gets admin access. Any refusal by the booking
  // modules (flights 404, hotels 403) becomes one 404, so a booking's
  // existence does not leak.
  private async load(
    dto: LinkBookingDto,
    userId: Types.ObjectId,
  ): Promise<LinkedBooking> {
    try {
      return await this.fetch(dto, userId);
    } catch (e) {
      if (e instanceof NotFoundException || e instanceof ForbiddenException) {
        throw new NotFoundException('Booking not found');
      }
      throw e;
    }
  }

  private async fetch(
    dto: LinkBookingDto,
    userId: Types.ObjectId,
  ): Promise<LinkedBooking> {
    if (dto.type === 'flight') {
      const b = await this.flightBookings.findOwned(dto.bookingId, userId);
      if (b.status !== FlightBookingStatus.CONFIRMED) {
        throw new BadRequestException('Only confirmed bookings can be linked');
      }
      const first = b.legs[0];
      const last = b.legs[b.legs.length - 1];
      const route = `${first.origin.iataCode} → ${(b.legs.length > 1 ? last.destination : first.destination).iataCode}`;
      return {
        title: `Flight ${first.flightNumber} ${route}`,
        description: `Flight booking ${b.bookingReference}`,
        category: BudgetCategory.LOCAL_TRANSPORTATION,
        amountMinor: b.totalPriceMinor,
        currency: b.currency,
      };
    }
    const b = await this.hotelBookings.get(
      { userId, role: 'traveler' },
      new Types.ObjectId(dto.bookingId),
    );
    if (b.status !== 'confirmed') {
      throw new BadRequestException('Only confirmed bookings can be linked');
    }
    return {
      title: `Hotel stay ${b.checkIn} to ${b.checkOut}`,
      description: `Hotel booking ${b.reference ?? b.id}`,
      category: BudgetCategory.ACCOMMODATION,
      amountMinor: b.total,
      currency: b.currency,
    };
  }
}
