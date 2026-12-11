// Mirrors of Member 2's booking rules, used only to guide the user before
// they submit. The backend checks everything again and has the last word.

import type { BookingGroup, CabinClass, PassengerCounts, PassengerType } from "./types";

export const CABIN_CLASSES: readonly CabinClass[] = [
  "economy",
  "premium_economy",
  "business",
  "first",
];

export const BOOKING_GROUPS: readonly BookingGroup[] = ["upcoming", "past", "cancelled"];

export const FULL_NAME_MAX = 100;
export const DOCUMENT_MAX = 30;
/** Per passenger type, as in Member 2's PassengerCountsInputDto. */
export const PASSENGER_COUNT_MAX = 100;

const OBJECT_ID = /^[a-f\d]{24}$/i;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isObjectId = (v: unknown): v is string => typeof v === "string" && OBJECT_ID.test(v);
export const isIdempotencyKey = (v: unknown): v is string =>
  typeof v === "string" && IDEMPOTENCY_KEY.test(v);
export const isCabinClass = (v: unknown): v is CabinClass =>
  typeof v === "string" && (CABIN_CLASSES as readonly string[]).includes(v);
export const isBookingGroup = (v: unknown): v is BookingGroup =>
  typeof v === "string" && (BOOKING_GROUPS as readonly string[]).includes(v);

/** Same calculation as the backend: whole years on the departure day, in UTC. */
export function ageOn(dateOfBirth: string, onUtc: string): number | null {
  if (!DATE.test(dateOfBirth)) return null;
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  const on = new Date(onUtc);
  if (Number.isNaN(dob.getTime()) || Number.isNaN(on.getTime())) return null;
  let age = on.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    on.getUTCMonth() < dob.getUTCMonth() ||
    (on.getUTCMonth() === dob.getUTCMonth() && on.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age--;
  return age;
}

export function passengerTypeFor(age: number): PassengerType {
  if (age < 2) return "infant";
  if (age < 12) return "child";
  return "adult";
}

/** The passenger slots of a hold, adults first, as the form shows them. */
export function passengerSlots(counts: PassengerCounts): PassengerType[] {
  return [
    ...Array<PassengerType>(counts.adults).fill("adult"),
    ...Array<PassengerType>(counts.children).fill("child"),
    ...Array<PassengerType>(counts.infants).fill("infant"),
  ];
}

/** Today's date as YYYY-MM-DD, used as the latest allowed date of birth. */
export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
