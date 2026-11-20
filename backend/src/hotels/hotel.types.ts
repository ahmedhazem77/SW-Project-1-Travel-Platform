export type LocalDate = string;
export type Currency = string;
export type MinorUnits = number;
export type BookingStatus =
  'pending' | 'confirmed' | 'expired' | 'cancelled' | 'completed';
export type PolicyTier = { daysBefore: number; refundPercent: number };
export type DateRange = { start: LocalDate; end: LocalDate };
export interface Clock {
  now(): Date;
}
export const CLOCK = Symbol('HOTEL_CLOCK');
export const systemClock: Clock = { now: () => new Date() };
