import {
  calculateRefundAmount,
  calculateRefundPercent,
  daysUntil,
} from './refund-calculator';

describe('refund calculator (FLT-09 / HTL-10)', () => {
  const tiers = [
    { daysBefore: 0, refundPercent: 0 },
    { daysBefore: 7, refundPercent: 100 },
    { daysBefore: 2, refundPercent: 50 },
  ];

  it('uses the highest tier not exceeding the days left', () => {
    expect(calculateRefundPercent(tiers, 10)).toBe(100);
    expect(calculateRefundPercent(tiers, 7)).toBe(100);
    expect(calculateRefundPercent(tiers, 5)).toBe(50);
    expect(calculateRefundPercent(tiers, 1)).toBe(0);
  });

  it('returns 0% when no tier applies', () => {
    expect(
      calculateRefundPercent([{ daysBefore: 3, refundPercent: 80 }], 1),
    ).toBe(0);
    expect(calculateRefundPercent([], 30)).toBe(0);
  });

  it('rounds the refund amount to 2 decimals', () => {
    expect(calculateRefundAmount(250, 50)).toBe(125);
    expect(calculateRefundAmount(99.99, 33)).toBe(33);
  });

  it('counts whole days left', () => {
    const now = new Date('2026-11-15T10:00:00Z');
    expect(daysUntil(new Date('2026-11-20T09:00:00Z'), now)).toBe(4);
    expect(daysUntil(new Date('2026-11-20T10:00:00Z'), now)).toBe(5);
  });
});
