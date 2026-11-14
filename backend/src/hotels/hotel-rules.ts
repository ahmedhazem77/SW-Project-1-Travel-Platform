import { BadRequestException } from '@nestjs/common';
import type { LocalDate, PolicyTier } from './hotel.types';

export function invalid(message: string): never {
  throw new BadRequestException(message);
}
export function integer(value: number, minimum = 0): number {
  if (!Number.isSafeInteger(value) || value < minimum)
    invalid('Expected a safe integer');
  return value;
}
export function parseLocalDate(value: string): LocalDate {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < '1000-01-01' ||
    value > '9999-12-31'
  )
    invalid('Invalid local date');
  const d = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    invalid('Invalid local date');
  return value;
}
export function localDateAt(now: Date, timeZone: string): LocalDate {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return invalid('Invalid IANA time zone');
  }
}
export function daysBetween(start: string, end: string): number {
  return (
    (Date.parse(parseLocalDate(end)) - Date.parse(parseLocalDate(start))) /
    86400000
  );
}
export function stayNights(
  checkIn: LocalDate,
  checkOut: LocalDate,
): LocalDate[] {
  const count = daysBetween(checkIn, checkOut);
  if (count <= 0) invalid('Check-out must follow check-in');
  if (count > 366) invalid('Requests are limited to 366 nights');
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.parse(checkIn) + i * 86400000).toISOString().slice(0, 10),
  );
}
function safe(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER))
    invalid('Amount exceeds safe integer limit');
  return Number(value);
}
export function stayTotal(prices: readonly number[], nights: number): number {
  integer(nights, 1);
  return safe(
    prices.reduce((sum, p) => sum + BigInt(integer(p, 1)), 0n) * BigInt(nights),
  );
}
export function refundAmount(total: number, percent: number): number {
  integer(total);
  percentage(percent);
  const [coefficient, exponent = '0'] = percent.toString().split('e');
  const places = (coefficient.split('.')[1]?.length ?? 0) - Number(exponent);
  let numerator = BigInt(coefficient.replace('.', '')),
    denominator = 100n;
  if (places >= 0) denominator *= 10n ** BigInt(places);
  else numerator *= 10n ** BigInt(-places);
  return safe((BigInt(total) * numerator) / denominator);
}
function percentage(value: number): void {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  )
    invalid('Refund percent must be between 0 and 100');
}
export function refundTier(
  tiers: readonly PolicyTier[],
  daysRemaining: number,
): number {
  const seen = new Set<number>();
  for (const t of tiers) {
    integer(t.daysBefore);
    percentage(t.refundPercent);
    if (seen.has(t.daysBefore))
      invalid('Invalid or duplicate cancellation tier');
    seen.add(t.daysBefore);
  }
  return (
    [...tiers]
      .sort((a, b) => b.daysBefore - a.daysBefore)
      .find((t) => t.daysBefore <= daysRemaining)?.refundPercent ?? 0
  );
}
export function validateGuests(
  rooms: readonly {
    capacity: number;
    adults: number;
    childrenAges: readonly number[];
  }[],
): void {
  let adults = 0;
  for (const r of rooms) {
    integer(r.capacity, 1);
    integer(r.adults);
    for (const age of r.childrenAges)
      if (integer(age) > 17) invalid('Child age must be 0-17');
    if (r.adults + r.childrenAges.length > r.capacity)
      invalid('Room occupancy exceeded');
    adults += r.adults;
  }
  if (adults < 1) invalid('At least one adult is required');
}
