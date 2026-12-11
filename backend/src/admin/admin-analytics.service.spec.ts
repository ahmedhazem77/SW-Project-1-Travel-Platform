import { aggregateByProvider } from './admin-analytics.service';
import type { AdminBookingSummary } from '../common/admin-booking-read';

const row = (over: Partial<AdminBookingSummary>): AdminBookingSummary => ({
  id: '1', type: 'hotel', userId: 'u', bookingReference: null, status: 'confirmed',
  amountMinor: 1000, currency: 'USD', createdAt: new Date(),
  providers: [{ id: 'h1', name: 'Nile Hotel' }], ...over,
});

describe('aggregateByProvider (BON-01)', () => {
  it('sums bookings and revenue per provider and counts cancellations separately', () => {
    const result = aggregateByProvider([
      row({ id: '1', amountMinor: 1000 }),
      row({ id: '2', amountMinor: 2500, status: 'completed' }),
      row({ id: '3', amountMinor: 9999, status: 'cancelled' }),
      row({ id: '4', type: 'flight', amountMinor: 8000, providers: [{ id: 'a1', name: 'Air' }, { id: 'a2', name: 'Other' }] }),
      row({ id: '5', providers: [] }),
    ]);
    expect(result).toEqual([
      { type: 'flight', providerId: 'a1', name: 'Air', bookings: 1, revenueMinor: 8000, cancelled: 0 },
      { type: 'hotel', providerId: 'h1', name: 'Nile Hotel', bookings: 2, revenueMinor: 3500, cancelled: 1 },
    ]);
  });
});
