import { BadRequestException, Injectable } from '@nestjs/common';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import { RefundsService } from '../refunds/refunds.service';
import type { BookingType } from '../payments/gateways/booking-gateway';
import type { AnalyticsDto, ProviderRevenueDto } from './dto/analytics.dto';

interface ProviderGross {
  providerId: string;
  currency: string;
  bookings: number;
  grossMinor: number;
  bookingIds: string[];
}

/** BON-01: revenue per airline and hotel, read through the owning services. */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly flightBookings: FlightBookingsService,
    private readonly hotelBookings: HotelBookingsService,
    private readonly refunds: RefundsService,
  ) {}

  async revenue(fromIso: string, toIso: string): Promise<AnalyticsDto> {
    const from = new Date(fromIso);
    const to = new Date(toIso);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new BadRequestException('from and to must be valid dates');
    }
    if (from > to) throw new BadRequestException('from must not be after to');
    const [flights, hotels] = await Promise.all([
      this.flightBookings.revenueByAirline(from, to),
      this.hotelBookings.revenueByHotel(from, to),
    ]);
    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      flights: await this.net('flight', flights),
      hotels: await this.net('hotel', hotels),
    };
  }

  private async net(type: BookingType, groups: ProviderGross[]): Promise<ProviderRevenueDto[]> {
    const refunded = await this.refunds.refundedByBooking(
      type,
      groups.flatMap((g) => g.bookingIds),
    );
    return groups.map((g) => {
      const refundedMinor = g.bookingIds.reduce((sum, id) => sum + (refunded.get(id) ?? 0), 0);
      return {
        providerId: g.providerId,
        currency: g.currency,
        bookings: g.bookings,
        grossMinor: g.grossMinor,
        refundedMinor,
        netMinor: g.grossMinor - refundedMinor,
      };
    });
  }
}
