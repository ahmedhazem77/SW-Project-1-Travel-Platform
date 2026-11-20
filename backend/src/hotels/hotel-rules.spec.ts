import {
  parseLocalDate,
  localDateAt,
  stayNights,
  stayTotal,
  refundAmount,
  refundTier,
  validateGuests,
} from './hotel-rules';

describe('hotel purchase rules', () => {
  it('counts calendar nights across leap years and DST', () => {
    expect(stayNights('2028-02-28', '2028-03-01')).toEqual([
      '2028-02-28',
      '2028-02-29',
    ]);
    expect(stayNights('2026-03-07', '2026-03-10')).toHaveLength(3);
    expect(stayNights('2026-10-31', '2026-11-03')).toHaveLength(3);
    expect(
      localDateAt(new Date('2026-03-08T03:00:00Z'), 'America/New_York'),
    ).toBe('2026-03-07');
    for (const d of ['2026-02-29', '2026-13-01', '2026-1-01', 'garbage'])
      expect(() => parseLocalDate(d)).toThrow();
    expect(() => stayNights('2026-01-01', '2026-01-01')).toThrow();
    expect(() => stayNights('2026-01-02', '2026-01-01')).toThrow();
  });
  it('preserves integer minor units and rejects overflow', () => {
    expect(stayTotal([101, 200], 3)).toBe(903);
    expect(stayTotal([101], 1)).toBe(101); // JPY
    expect(stayTotal([1001], 1)).toBe(1001); // KWD
    expect(refundAmount(101, 50)).toBe(50);
    expect(() => stayTotal([Number.MAX_SAFE_INTEGER], 2)).toThrow();
    expect(() => stayTotal([1.5], 1)).toThrow();
    expect(() => refundAmount(101, -1)).toThrow();
  });
  it('bounds expanded requests to 366 nights', () => {
    expect(stayNights('2028-01-01', '2029-01-01')).toHaveLength(366);
    expect(() => stayNights('2028-01-01', '2029-01-02')).toThrow('366');
    expect(() => stayNights('1000-01-01', '9999-12-31')).toThrow('366');
  });
  it('accepts fractional policy percentages without fractional monetary amounts', () => {
    expect(refundTier([{ daysBefore: 2, refundPercent: 50.5 }], 2)).toBe(50.5);
    expect(refundAmount(101, 50.5)).toBe(51);
    expect(refundAmount(1000, 0.1)).toBe(1);
    expect(refundAmount(1000, 1e-7)).toBe(0);
  });
  it('selects tiers and rejects invalid tiers and guests', () => {
    const tiers = [
      { daysBefore: 7, refundPercent: 100 },
      { daysBefore: 2, refundPercent: 50 },
    ];
    expect([7, 2, 1].map((d) => refundTier(tiers, d))).toEqual([100, 50, 0]);
    for (const t of [
      [...tiers, tiers[0]],
      [{ daysBefore: -1, refundPercent: 10 }],
      [{ daysBefore: 1.5, refundPercent: 101 }],
    ])
      expect(() => refundTier(t, 7)).toThrow();
    expect(() =>
      validateGuests([{ capacity: 3, adults: 1, childrenAges: [0, 17] }]),
    ).not.toThrow();
    for (const childrenAges of [[-1], [18], [1.5]])
      expect(() =>
        validateGuests([{ capacity: 3, adults: 1, childrenAges }]),
      ).toThrow();
    expect(() =>
      validateGuests([{ capacity: 3, adults: 0, childrenAges: [1] }]),
    ).toThrow();
    expect(() =>
      validateGuests([{ capacity: 1, adults: 2, childrenAges: [] }]),
    ).toThrow();
  });
});
