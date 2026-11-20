import {
  ageOn,
  fareFor,
  infantFare,
  passengerTypeFor,
  refundAmountFor,
  refundPercentFor,
} from './flight-rules';

const DAY = 86_400_000;
const now = new Date('2026-12-01T00:00:00Z');
const inDays = (d: number) => new Date(now.getTime() + d * DAY);

const tiers = [
  { daysBeforeDeparture: 14, refundPercent: 90 },
  { daysBeforeDeparture: 3, refundPercent: 50 },
  { daysBeforeDeparture: 0, refundPercent: 10 },
];

describe('refundPercentFor (FLT-09)', () => {
  it.each([
    [30, 90],
    [14, 90], // threshold itself counts
    [13.9, 50], // 13 whole days left
    [3, 50],
    [2.5, 10],
    [0.5, 10],
  ])('%s days before departure -> %s%%', (days, pct) => {
    expect(refundPercentFor(tiers, inDays(days), now)).toBe(pct);
  });

  it('gives 0 when no tier applies', () => {
    expect(refundPercentFor([{ daysBeforeDeparture: 7, refundPercent: 80 }], inDays(2), now)).toBe(0);
    expect(refundPercentFor([], inDays(40), now)).toBe(0);
  });

  it('gives 0 once the flight has left', () => {
    expect(refundPercentFor(tiers, inDays(-1), now)).toBe(0);
  });

  it('does not depend on tier order', () => {
    expect(refundPercentFor([...tiers].reverse(), inDays(5), now)).toBe(50);
  });
});

describe('refundAmountFor', () => {
  it('rounds down so we never refund more than was paid', () => {
    expect(refundAmountFor(10001, 50)).toBe(5000);
    expect(refundAmountFor(999, 33)).toBe(329);
    expect(refundAmountFor(5000, 100)).toBe(5000);
    expect(refundAmountFor(5000, 0)).toBe(0);
  });
});

describe('fares (FLT-12)', () => {
  it('infants pay 10% of the fare', () => {
    expect(infantFare(25000)).toBe(2500);
    expect(infantFare(999)).toBe(99);
  });

  it('adults and children pay full fare, infants 10%', () => {
    expect(fareFor(10000, { adults: 2, children: 1, infants: 1 })).toBe(30000 + 1000);
  });
});

describe('passenger types (FLT-12)', () => {
  const dep = new Date('2026-12-20T10:00:00Z');
  it.each([
    ['2025-01-10', 'infant'], // 1 year
    ['2024-12-20', 'child'], // turns 2 on departure day
    ['2024-12-21', 'infant'], // one day short of 2
    ['2014-12-21', 'child'], // one day short of 12
    ['2014-12-20', 'adult'], // turns 12 on departure day
    ['1990-06-01', 'adult'],
  ])('born %s is %s', (dob, type) => {
    expect(passengerTypeFor(ageOn(new Date(dob), dep))).toBe(type);
  });
});
