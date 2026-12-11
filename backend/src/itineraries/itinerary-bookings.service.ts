import {
  BadRequestException,
  ConflictException,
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
import { Itinerary } from './schemas/itinerary.schema';
import type { LinkedBooking } from './schemas/linked-booking.schema';

type BookingSnapshot = Pick<
  LinkedBooking,
  'label' | 'reference' | 'amountMinor' | 'currency'
>;

// ITN-27: link confirmed flight and hotel bookings to itinerary days.
@Injectable()
export class ItineraryBookingsService {
  constructor(
    @InjectModel(Itinerary.name)
    private readonly itineraryModel: Model<Itinerary>,
    private readonly itineraries: ItinerariesService,
    private readonly flightBookings: FlightBookingsService,
    private readonly hotelBookings: HotelBookingsService,
  ) {}

  async list(itineraryId: string, userId: string) {
    const itinerary = await this.itineraries.findOne(itineraryId, userId);
    return itinerary.linkedBookings ?? [];
  }

  async link(itineraryId: string, userId: string, dto: LinkBookingDto) {
    const itinerary = await this.itineraries.findOne(itineraryId, userId);
    const dayExists = itinerary.days.some(
      (day) =>
        String((day as typeof day & { _id: Types.ObjectId })._id) ===
        dto.dayId,
    );
    if (!dayExists) throw new NotFoundException('Day not found');

    const snapshot =
      dto.kind === 'flight'
        ? await this.flightSnapshot(dto.bookingId, userId)
        : await this.hotelSnapshot(dto.bookingId, userId);

    const bookingId = new Types.ObjectId(dto.bookingId);
    const result = await this.itineraryModel.updateOne(
      {
        _id: itinerary._id,
        linkedBookings: {
          $not: { $elemMatch: { kind: dto.kind, bookingId } },
        },
      },
      {
        $push: {
          linkedBookings: {
            kind: dto.kind,
            bookingId,
            dayId: new Types.ObjectId(dto.dayId),
            ...snapshot,
            linkedAt: new Date(),
          },
        },
      },
    );
    if (result.matchedCount === 0) {
      throw new ConflictException(
        'This booking is already linked to the itinerary',
      );
    }
    return this.list(itineraryId, userId);
  }

  async unlink(itineraryId: string, linkId: string, userId: string) {
    if (!Types.ObjectId.isValid(linkId)) {
      throw new BadRequestException('Invalid linked booking ID');
    }
    const itinerary = await this.itineraries.findOne(itineraryId, userId);
    const result = await this.itineraryModel.updateOne(
      { _id: itinerary._id },
      { $pull: { linkedBookings: { _id: new Types.ObjectId(linkId) } } },
    );
    if (result.modifiedCount === 0) {
      throw new NotFoundException('Linked booking not found');
    }
    return this.list(itineraryId, userId);
  }

  private async flightSnapshot(
    bookingId: string,
    userId: string,
  ): Promise<BookingSnapshot> {
    // findOwned answers 404 for someone else's booking.
    const booking = await this.flightBookings.findOwned(
      bookingId,
      new Types.ObjectId(userId),
    );
    if (booking.status !== FlightBookingStatus.CONFIRMED) {
      throw new BadRequestException('Only confirmed bookings can be linked');
    }
    const legs = booking.legs.map(
      (leg) =>
        `${leg.flightNumber} ${leg.origin.iataCode}-${leg.destination.iataCode}`,
    );
    return {
      label: `Flight ${legs.join(', ')}`,
      reference: booking.bookingReference,
      amountMinor: booking.totalPriceMinor,
      currency: booking.currency,
    };
  }

  private async hotelSnapshot(
    bookingId: string,
    userId: string,
  ): Promise<BookingSnapshot> {
    let booking;
    try {
      booking = await this.hotelBookings.get(
        { userId: new Types.ObjectId(userId), role: 'traveler' },
        new Types.ObjectId(bookingId),
      );
    } catch (error) {
      // Someone else's booking looks like a missing one.
      if (error instanceof NotFoundException) throw error;
      throw new NotFoundException('Booking not found');
    }
    if (booking.status !== 'confirmed') {
      throw new BadRequestException('Only confirmed bookings can be linked');
    }
    return {
      label: `${booking.terms.hotelName}, ${booking.checkIn} to ${booking.checkOut}`,
      reference: booking.reference,
      amountMinor: booking.total,
      currency: booking.currency,
    };
  }
}
