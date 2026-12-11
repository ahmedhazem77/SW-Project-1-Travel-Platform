export const CABIN_CLASSES = ["economy", "premium_economy", "business", "first"] as const;
export type CabinClass = (typeof CABIN_CLASSES)[number];

export const cabinLabel = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

export const CURRENCY = process.env.NEXT_PUBLIC_PLATFORM_CURRENCY || "USD";

export interface Tier {
  daysBeforeDeparture: number;
  refundPercent: number;
}

export interface Airline {
  id: string;
  name: string;
  code: string;
  logoUrl?: string;
  status: string;
  baggagePolicy: { extraBagPriceMinor: number; maxExtraBags: number; version: number };
  cancellationPolicy: { tiers: Tier[]; version: number };
}

export interface Airport {
  id: string;
  iataCode: string;
  name: string;
  city?: string;
  timezone: string;
}

export interface Cabin {
  id: string;
  cabinClass: CabinClass;
  totalSeats: number;
  availableSeats: number;
  heldSeats: number;
  bookedSeats: number;
  priceMinor: number;
  freeBags: number;
  maxBagKg: number;
}

export interface Flight {
  id: string;
  flightNumber: string;
  origin: Airport;
  destination: Airport;
  departureLocal: string;
  arrivalLocal: string;
  durationMinutes: number;
  status: "scheduled" | "cancelled" | "departed";
  cabins: Cabin[];
}

export interface ModeratorBooking {
  bookingId: string;
  bookingReference: string;
  passengerNames: string[];
  cabinClass: CabinClass;
  seats: number;
  status: string;
}

export interface Manifest {
  seatsRemaining: { cabinClass: CabinClass; availableSeats: number; heldSeats: number; bookedSeats: number }[];
  items: ModeratorBooking[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/** "2026-12-20T10:30:00+02:00" -> "20 Dec 2026, 10:30 (UTC+02:00)", exactly as the airport clock shows it. */
export function airportTime(local: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?(Z|[+-]\d{2}:\d{2})?/.exec(local);
  if (!match) return local;
  const [, y, mo, d, h, mi, offset] = match;
  const month = new Date(Date.UTC(2000, Number(mo) - 1, 1)).toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
  return `${Number(d)} ${month} ${y}, ${h}:${mi}${offset ? ` (UTC${offset === "Z" ? "+00:00" : offset})` : ""}`;
}

export const duration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
