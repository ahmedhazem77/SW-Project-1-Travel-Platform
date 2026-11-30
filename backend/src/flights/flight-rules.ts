// Numbers from the requirements workbook (FLT-09, FLT-12, FLT-22, PAY-04).

// FLT-22: seats stay held for 10 minutes while the user pays.
export const HOLD_MINUTES = 10;

// FLT-12: infants pay 10% of the fare and take no seat.
export const INFANT_FARE_PERCENT = 10;

// FLT-12: infant under 2, child 2 to 11, adult 12 and over.
const INFANT_UNDER_AGE = 2;
const CHILD_UNDER_AGE = 12;

const DAY_MS = 86_400_000;

// PAY-04: one platform currency. The workbook extract doesn't name it, so it
// is configurable here until the team agrees on one.
export function platformCurrency(): string {
  return (process.env.PLATFORM_CURRENCY ?? 'USD').toUpperCase();
}

export type PassengerType = 'adult' | 'child' | 'infant';

export interface PassengerCounts {
  adults: number;
  children: number;
  infants: number;
}

export function infantFare(priceMinor: number): number {
  return Math.floor((priceMinor * INFANT_FARE_PERCENT) / 100);
}

export function fareFor(priceMinor: number, p: PassengerCounts): number {
  return (
    priceMinor * (p.adults + p.children) + infantFare(priceMinor) * p.infants
  );
}

export function seatsFor(p: PassengerCounts): number {
  return p.adults + p.children;
}

export function ageOn(dateOfBirth: Date, on: Date): number {
  let age = on.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    on.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (on.getUTCMonth() === dateOfBirth.getUTCMonth() &&
      on.getUTCDate() < dateOfBirth.getUTCDate());
  if (beforeBirthday) age--;
  return age;
}

export function passengerTypeFor(age: number): PassengerType {
  if (age < INFANT_UNDER_AGE) return 'infant';
  if (age < CHILD_UNDER_AGE) return 'child';
  return 'adult';
}

export interface CancellationTierLike {
  daysBeforeDeparture: number;
  refundPercent: number;
}

// FLT-09: use the tier with the highest threshold that is not above the days
// left. No matching tier means no refund.
export function refundPercentFor(
  tiers: CancellationTierLike[],
  departureUtc: Date,
  now: Date,
): number {
  const msLeft = departureUtc.getTime() - now.getTime();
  if (msLeft <= 0) return 0;
  const daysLeft = Math.floor(msLeft / DAY_MS);
  let best: CancellationTierLike | undefined;
  for (const tier of tiers) {
    if (tier.daysBeforeDeparture > daysLeft) continue;
    if (!best || tier.daysBeforeDeparture > best.daysBeforeDeparture) best = tier;
  }
  return best ? best.refundPercent : 0;
}

// Rounded down so we never refund more than was paid.
export function refundAmountFor(totalMinor: number, percent: number): number {
  return Math.floor((totalMinor * percent) / 100);
}
