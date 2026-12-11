import { BadRequestException, Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import type {
  AdminBookingFilter,
  AdminBookingKind,
  AdminBookingSummary,
} from '../common/admin-booking-read';
import { QueryAnalyticsDto } from './dto/query-analytics.dto';

const DAY_MS = 86_400_000;
const BATCH = 500;
// Bookings that were paid for: expired and unpaid ones earn nothing.
const PAID_STATUSES = ['confirmed', 'completed'];

export interface ProviderAnalytics {
  type: AdminBookingKind;
  providerId: string;
  name: string | null;
  bookings: number;
  revenueMinor: number;
  cancelled: number;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

/** Revenue of a multi-airline flight booking is credited to its first airline. */
export function aggregateByProvider(rows: AdminBookingSummary[]): ProviderAnalytics[] {
  const byProvider = new Map<string, ProviderAnalytics>();
  for (const row of rows) {
    const provider = row.providers?.[0];
    if (!provider) continue;
    const key = `${row.type}:${provider.id}`;
    const entry =
      byProvider.get(key) ??
      { type: row.type, providerId: provider.id, name: provider.name, bookings: 0, revenueMinor: 0, cancelled: 0 };
    if (row.status === 'cancelled') entry.cancelled += 1;
    else {
      entry.bookings += 1;
      entry.revenueMinor += row.amountMinor;
    }
    byProvider.set(key, entry);
  }
  return [...byProvider.values()].sort((a, b) => b.revenueMinor - a.revenueMinor);
}

@Injectable()
export class AdminAnalyticsService {
  constructor(private readonly moduleRef: ModuleRef) {}

  async analytics(query: QueryAnalyticsDto) {
    const to = query.to ? new Date(`${query.to.slice(0, 10)}T23:59:59.999Z`) : new Date();
    const from = query.from
      ? new Date(`${query.from.slice(0, 10)}T00:00:00.000Z`)
      : new Date(to.getTime() - 30 * DAY_MS);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new BadRequestException('Invalid period');
    }
    if (from > to) throw new BadRequestException('from must not be after to');

    const flights = this.moduleRef.get(FlightBookingsService, { strict: false });
    const hotels = this.moduleRef.get(HotelBookingsService, { strict: false });
    const sources = [
      { read: flights.readAdminBookings.bind(flights), count: flights.countAdminBookings.bind(flights), statuses: [...PAID_STATUSES, 'cancelled'] },
      { read: hotels.readAdminBookings.bind(hotels), count: hotels.countAdminBookings.bind(hotels), statuses: [...PAID_STATUSES, 'cancelled'] },
    ];

    const rows: AdminBookingSummary[] = [];
    for (const source of sources) {
      for (const status of source.statuses) {
        const filter: AdminBookingFilter = { status, createdAt: { $gte: from, $lte: to } };
        const total = await source.count(filter);
        for (let offset = 0; offset < total; offset += BATCH) {
          const page = await source.read(filter, offset, BATCH);
          if (!page.length) break;
          rows.push(...page);
        }
      }
    }

    const providers = aggregateByProvider(rows);
    return {
      from: day(from),
      to: day(to),
      currency: (process.env.PLATFORM_CURRENCY ?? 'USD').toUpperCase(),
      totals: {
        bookings: providers.reduce((sum, p) => sum + p.bookings, 0),
        revenueMinor: providers.reduce((sum, p) => sum + p.revenueMinor, 0),
        cancelled: providers.reduce((sum, p) => sum + p.cancelled, 0),
      },
      providers,
    };
  }
}
