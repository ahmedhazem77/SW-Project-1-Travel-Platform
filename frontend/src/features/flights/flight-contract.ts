import type { Airport, FlightResult, SearchMeta } from "@/features/itineraries/provider-search-api";
import { toMinor } from "@/features/itineraries/budget-model";

export type { Airport };
export const currency = process.env.NEXT_PUBLIC_PLATFORM_CURRENCY || "USD";
export const cabins = ["economy", "premium_economy", "business", "first"];
export type SearchFlight = Omit<FlightResult, "cabins"> & { departureUtc: string; arrivalUtc: string; cabins: (FlightResult["cabins"][number] & { priceMinor: number })[] };
export type Leg = { items: SearchFlight[]; meta: SearchMeta };
export type Results = { tripType: "one_way" | "round_trip"; outbound: Leg; inbound?: Leg };
export type Detail = Omit<SearchFlight, "flightId" | "fromPriceMinor" | "cabins"> & { id: string; status: string; cabins: Omit<SearchFlight["cabins"][number], "totalPriceMinor">[]; policies: { cancellationTiers: { daysBeforeDeparture: number; refundPercent: number }[] } };
export const defaults = { origin: "", destination: "", tripType: "one_way", departureDate: "", returnDate: "", adults: "1", children: "0", infants: "0", cabinClass: "", minPrice: "", maxPrice: "", sortBy: "price", sortOrder: "asc" };
export type Criteria = typeof defaults;
export function validate(c: Criteria) {
  const errors: Partial<Record<keyof Criteria, string>> = {};
  if (!["one_way", "round_trip"].includes(c.tripType)) errors.tripType = "Choose a valid trip type.";
  if (c.cabinClass && !cabins.includes(c.cabinClass)) errors.cabinClass = "Choose a valid cabin.";
  if (!["price", "duration", "departure_time"].includes(c.sortBy)) errors.sortBy = "Choose a valid sort field.";
  if (!["asc", "desc"].includes(c.sortOrder)) errors.sortOrder = "Choose a valid sort order.";
  if (!c.origin) errors.origin = "Select a departure airport.";
  if (!c.destination || c.destination === c.origin) errors.destination = "Choose a different arrival airport.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.departureDate)) errors.departureDate = "Choose a departure date.";
  if (c.tripType === "round_trip" && (!/^\d{4}-\d{2}-\d{2}$/.test(c.returnDate) || c.returnDate < c.departureDate)) errors.returnDate = "Return must be on or after departure.";
  for (const k of ["adults", "children", "infants"] as const) if (!/^\d+$/.test(c[k]) || Number(c[k]) < (k === "adults" ? 1 : 0) || Number(c[k]) > 100) errors[k] = "Enter a valid passenger count (maximum 100).";
  if (Number(c.infants) > Number(c.adults)) errors.infants = "Infants cannot outnumber adults.";
  for (const k of ["minPrice", "maxPrice"] as const) if (c[k] && !Number.isSafeInteger(toMinor(c[k], currency))) errors[k] = "Enter a valid non-negative fare.";
  if (c.minPrice && c.maxPrice && toMinor(c.minPrice, currency) > toMinor(c.maxPrice, currency)) errors.maxPrice = "Maximum cannot be less than minimum.";
  return errors;
}
export function searchUrl(c: Criteria, page = 1) { return `/flights?${new URLSearchParams({...c, page: String(page), search: "1"})}`; }
export function apiQuery(c: Criteria, page: number) {
  const p = new URLSearchParams();
  for (const [k,v] of Object.entries(c)) if (v && (k !== "returnDate" || c.tripType === "round_trip")) p.set(k, k === "minPrice" || k === "maxPrice" ? String(toMinor(v,currency)) : v);
  p.set("page", String(page)); p.set("limit", "10"); return p.toString();
}
export const cabinName = (c: string) => c.replaceAll("_", " ");
export const duration = (n: number) => `${Math.floor(n/60)}h ${n%60}m`;
export function localTime(value: string) { return value.replace("T", " "); }
