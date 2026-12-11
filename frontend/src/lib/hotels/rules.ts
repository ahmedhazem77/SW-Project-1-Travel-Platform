import type { BookingGroup, SearchSort } from "./types";

export const MAX_NIGHTS = 366;
export const REVIEW_COMMENT_MAX = 1000;
export const SEARCH_PAGE_SIZE = 10;
export const MAX_CHILD_AGE = 17;

export const BOOKING_GROUPS: readonly BookingGroup[] = ["upcoming", "past", "cancelled"];
export const SEARCH_SORTS: readonly SearchSort[] = ["id", "priceAsc", "priceDesc", "ratingAsc", "ratingDesc"];

export const SORT_LABELS: Record<SearchSort, string> = {
  id: "Recommended",
  priceAsc: "Price: low to high",
  priceDesc: "Price: high to low",
  ratingDesc: "Rating: high to low",
  ratingAsc: "Rating: low to high",
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;

export const isObjectId = (v: unknown): v is string => typeof v === "string" && OBJECT_ID.test(v);
export const isBookingGroup = (v: unknown): v is BookingGroup =>
  typeof v === "string" && (BOOKING_GROUPS as readonly string[]).includes(v);
export const isSearchSort = (v: unknown): v is SearchSort =>
  typeof v === "string" && (SEARCH_SORTS as readonly string[]).includes(v);

export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}

/** Today as YYYY-MM-DD in a time zone (the hotel's, or the browser's when omitted). */
export function todayIn(timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** HTL-11 date rules. Returns field messages; empty when valid. */
export function validateStay(checkIn: string, checkOut: string, today: string): { checkIn?: string; checkOut?: string } {
  const errors: { checkIn?: string; checkOut?: string } = {};
  if (!isIsoDate(checkIn)) errors.checkIn = "Choose a check-in date.";
  else if (checkIn < today) errors.checkIn = "Check-in cannot be in the past.";
  if (!isIsoDate(checkOut)) errors.checkOut = "Choose a check-out date.";
  else if (!errors.checkIn && checkOut <= checkIn) errors.checkOut = "Check-out must be after check-in.";
  else if (!errors.checkIn && nightsBetween(checkIn, checkOut) > MAX_NIGHTS) {
    errors.checkOut = `Stays are limited to ${MAX_NIGHTS} nights.`;
  }
  return errors;
}

export const toInt = (v: string | undefined, fallback: number, min: number, max = 1000): number => {
  if (v === undefined || !/^\d{1,6}$/.test(v)) return fallback;
  const n = Number(v);
  return n >= min && n <= max ? n : fallback;
};
