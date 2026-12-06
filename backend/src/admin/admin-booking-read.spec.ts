import { describe, it, expect } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { readAdminBookings } from '../common/admin-booking-read';
import type { AdminBookingFilter, AdminBookingKind, AdminBookingSource, AdminBookingSummary } from '../common/admin-booking-read';

function row(type: AdminBookingKind, n: number, status = 'confirmed'): AdminBookingSummary {
  return {
    id: n.toString(16).padStart(24, '0'), type, status,
    userId: 'user', bookingReference: null, amountMinor: n, currency: 'USD',
    createdAt: new Date(Date.UTC(2026, 11, 1, 0, n)),
  };
}

function source(type: AdminBookingKind, rows: AdminBookingSummary[]): AdminBookingSource {
  const matches = (f: AdminBookingFilter) => rows.filter((r) =>
    (!f.status || r.status === f.status)
    && (!f.createdAt?.$gte || r.createdAt >= f.createdAt.$gte)
    && (!f.createdAt?.$lte || r.createdAt <= f.createdAt.$lte),
  ).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
  return { type, count: async (f) => matches(f).length, read: async (f, offset, limit) => matches(f).slice(offset, offset + limit) };
}

const flight = source('flight', Array.from({ length: 60 }, (_, i) => row('flight', 2 * i + 1)));
const hotel = source('hotel', Array.from({ length: 60 }, (_, i) => row('hotel', 2 * i + 2)));

describe('Administrative booking read', () => {
  it('merges globally sorted pages across providers and batches', async () => {
    const page = await readAdminBookings({ page: 11 }, [flight, hotel]);
    expect(page.total).toBe(120);
    expect(page.totalPages).toBe(12);
    expect(page.items.map((r) => r.amountMinor)).toEqual([20, 19, 18, 17, 16, 15, 14, 13, 12, 11]);
    expect((await readAdminBookings({ page: 13 }, [flight, hotel])).items).toEqual([]);
  });

  it('filters one booking type before counting and paging', async () => {
    const page = await readAdminBookings({ type: 'hotel', page: 2 }, [flight, hotel]);
    expect(page.total).toBe(60);
    expect(page.items.every((r) => r.type === 'hotel')).toBe(true);
    expect(page.items[0].amountMinor).toBe(100);
  });

  it('maps both pending aliases without changing native response statuses', async () => {
    const sources = [source('flight', [row('flight', 1, 'pending_payment'), row('flight', 4, 'completed')]), source('hotel', [row('hotel', 2, 'pending'), row('hotel', 3, 'completed')])];
    for (const status of ['pending', 'pending_payment']) {
      const page = await readAdminBookings({ status }, sources);
      expect(page.items.map((r) => r.status)).toEqual(['pending', 'pending_payment']);
    }
    const completed = await readAdminBookings({ status: 'completed' }, sources);
    expect(completed.total).toBe(2);
    expect(completed.items.map((r) => r.type)).toEqual(['flight', 'hotel']);
  });

  it('includes all times on a date-only upper bound and sorts ties consistently', async () => {
    const a = { ...row('flight', 1), createdAt: new Date('2026-12-01T23:59:59.999Z') };
    const b = { ...row('hotel', 2), createdAt: a.createdAt };
    const c = { ...row('hotel', 3), createdAt: new Date('2026-12-02T00:00:00Z') };
    const page = await readAdminBookings({ from: '2026-12-01', to: '2026-12-01' }, [source('flight', [a]), source('hotel', [b, c])]);
    expect(page.items.map((r) => r.id)).toEqual([b.id, a.id]);
    expect(page.total).toBe(2);
  });

  it('rejects invalid ranges, statuses and pages', async () => {
    for (const query of [{ from: '2026-12-02', to: '2026-12-01' }, { from: '2026-02-30' }, { status: 'paid' }, { page: 0 }]) {
      await expect(readAdminBookings(query, [flight, hotel])).rejects.toBeInstanceOf(BadRequestException);
    }
  });
});
