import { CancellationTier } from '../../payments/bookings/payable-booking.interface';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Whole days left before departure / check-in.
 * e.g. 5 days and 20 hours left -> 5
 */
export function daysUntil(startDate: Date, now: Date = new Date()): number {
  return Math.floor((startDate.getTime() - now.getTime()) / MS_PER_DAY);
}

/**
 * FLT-09 / HTL-10 rule:
 * use the tier with the HIGHEST daysBefore that is still <= daysRemaining.
 * No matching tier -> 0%.
 *
 * Example tiers: 7 days -> 100%, 2 days -> 50%, 0 days -> 0%
 *   10 days left -> 100%
 *    5 days left -> 50%
 *    1 day left  -> 0%
 */
export function calculateRefundPercent(
  tiers: CancellationTier[],
  daysRemaining: number,
): number {
  const applicable = tiers
    .filter((tier) => tier.daysBefore <= daysRemaining)
    .sort((a, b) => b.daysBefore - a.daysBefore);

  return applicable.length > 0 ? applicable[0].refundPercent : 0;
}

// Money rounded to 2 decimals: 250 * 50% = 125.00
export function calculateRefundAmount(total: number, percent: number): number {
  return Math.round(total * percent) / 100;
}
