import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { InventoryTransactionService } from '../hotel-bookings/inventory-transaction.service';
import { RoomsService } from '../rooms/rooms.service';
import { HotelDependencies } from './hotel-dependencies';
import type { ReviewSummary } from './hotel-dependencies';
import { HotelSearchDto } from './dto/hotel-search.dto';
import { validateInput } from './dto/hotel.dto';
import { integer, invalid, localDateAt, stayNights } from './hotel-rules';
import { hotelView } from './hotels.service';
import type { roomView } from '../rooms/rooms.service';
export interface HotelSearchInput {
  cityId?: Types.ObjectId;
  countryId?: Types.ObjectId;
  checkIn: string;
  checkOut: string;
  guests: number;
  roomCount: number;
  currency?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  sort: HotelSearchDto['sort'];
  page: number;
  limit: number;
}
export interface SearchPage {
  items: {
    hotel: ReturnType<typeof hotelView>;
    rating: ReviewSummary;
    matchingNightlyPrice: number;
    currency: string;
    rooms: (ReturnType<typeof roomView> & { stayTotal?: number })[];
  }[];
  page: number;
  limit: number;
  total: number;
  checkIn: string;
  checkOut: string;
}
export function qualifyingPrice(
  rooms: readonly { occupancy: number; nightlyPrice: number }[],
  count: number,
  guests: number,
): number | null {
  integer(count, 1);
  integer(guests, 1);
  if (rooms.length < count) return null;
  const prices = rooms
    .filter(
      (r, i) =>
        BigInt(integer(r.occupancy, 1)) +
          rooms
            .filter((_, j) => j !== i)
            .sort((a, b) => b.occupancy - a.occupancy)
            .slice(0, count - 1)
            .reduce((n, item) => n + BigInt(integer(item.occupancy, 1)), 0n) >=
        BigInt(guests),
    )
    .map((r) => integer(r.nightlyPrice, 1));
  return prices.length ? Math.min(...prices) : null;
}
@Injectable()
export class HotelSearchService {
  constructor(
    private readonly tx: InventoryTransactionService,
    private readonly deps: HotelDependencies,
    private readonly rooms: RoomsService,
  ) {}
  async search(value: HotelSearchInput): Promise<SearchPage> {
    const q = validateInput(HotelSearchDto, {
      ...value,
      cityId: value.cityId?.toString(),
      countryId: value.countryId?.toString(),
    });
    if (!q.cityId && !q.countryId) invalid('City or country is required');
    stayNights(q.checkIn, q.checkOut);
    integer(q.guests, 1);
    integer(q.roomCount, 1);
    if (q.minPrice !== undefined) integer(q.minPrice);
    if (q.maxPrice !== undefined) integer(q.maxPrice);
    if (
      q.minPrice !== undefined &&
      q.maxPrice !== undefined &&
      q.minPrice > q.maxPrice
    )
      invalid('Invalid price bounds');
    if (
      (q.sort.startsWith('price') ||
        q.minPrice !== undefined ||
        q.maxPrice !== undefined) &&
      !q.currency
    )
      invalid('Currency is required for monetary filtering or sorting');
    if (q.currency) await this.deps.currency(q.currency);
    if (q.cityId && q.countryId)
      await this.deps.destination(
        new Types.ObjectId(q.cityId),
        new Types.ObjectId(q.countryId),
      );
    const hotels = await this.tx.hotels
      .find({
        active: true,
        ...(q.cityId ? { cityId: q.cityId } : {}),
        ...(q.countryId ? { countryId: q.countryId } : {}),
        ...(q.currency ? { currency: q.currency } : {}),
      })
      .lean();
    const candidates = hotels.filter(
      (h) => q.checkIn >= localDateAt(this.tx.clock.now(), h.timeZone),
    );
    if (hotels.length && !candidates.length)
      invalid('Check-in is in the past at the destination');
    const summaries = candidates.length
      ? await this.deps.summaries(candidates.map((h) => h._id))
      : new Map<string, ReviewSummary>();
    const items: SearchPage['items'] = [];
    for (const h of candidates) {
      const rating = summaries.get(h._id.toString())!;
      if (
        q.minRating !== undefined &&
        (rating.average === null || rating.average < q.minRating)
      )
        continue;
      const rooms = await this.rooms.available(h._id, {
        start: q.checkIn,
        end: q.checkOut,
      });
      const price = qualifyingPrice(rooms, q.roomCount, q.guests);
      if (
        price === null ||
        (q.minPrice !== undefined && price < q.minPrice) ||
        (q.maxPrice !== undefined && price > q.maxPrice)
      )
        continue;
      items.push({
        hotel: hotelView(h),
        rating,
        matchingNightlyPrice: price,
        currency: h.currency,
        rooms,
      });
    }
    items.sort((a, b) => {
      let order = 0;
      if (q.sort.startsWith('price'))
        order =
          (a.matchingNightlyPrice - b.matchingNightlyPrice) *
          (q.sort === 'priceAsc' ? 1 : -1);
      if (q.sort.startsWith('rating')) {
        if (a.rating.average === null && b.rating.average !== null) return 1;
        if (b.rating.average === null && a.rating.average !== null) return -1;
        order =
          ((a.rating.average ?? 0) - (b.rating.average ?? 0)) *
          (q.sort === 'ratingAsc' ? 1 : -1);
      }
      return order || a.hotel.id.localeCompare(b.hotel.id);
    });
    return {
      items: items.slice((q.page - 1) * q.limit, q.page * q.limit),
      total: items.length,
      page: q.page,
      limit: q.limit,
      checkIn: q.checkIn,
      checkOut: q.checkOut,
    };
  }
}
