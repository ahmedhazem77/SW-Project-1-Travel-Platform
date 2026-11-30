import { Types } from 'mongoose';
import { calculateCancellationQuote } from './booking-cancellation.service';
describe('purchased cancellation terms', () => {
  const b = {
    _id: new Types.ObjectId(),
    checkIn: '2026-11-20',
    total: 101,
    currency: 'EGP',
    terms: {
      hotelName: 'Hotel',
      address: '',
      timeZone: 'Africa/Cairo',
      checkInTime: '14:00',
      checkOutTime: '12:00',
      tiers: [{ daysBefore: 2, refundPercent: 50 }],
      policyVersion: 1,
      rooms: [],
    },
  };
  it('floors minor-unit refunds using the purchased local calendar tier', () => {
    expect(
      calculateCancellationQuote(b, new Date('2026-11-18T10:00:00Z'), 'q'),
    ).toMatchObject({
      refundAmount: 50,
      refundPercent: 50,
      daysRemaining: 2,
      rounding: 'floor',
    });
    expect(
      calculateCancellationQuote(b, new Date('2026-11-19T10:00:00Z'), 'q')
        .refundAmount,
    ).toBe(0);
  });
});
