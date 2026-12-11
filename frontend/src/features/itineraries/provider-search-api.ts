import { apiFetch } from "@/lib/api";

export interface SearchMeta { page: number; limit: number; total: number; totalPages: number }
export interface Airport { id: string; iataCode: string; name: string; city?: string; country?: string; timezone: string }
export interface AirportPage { items: Airport[]; meta: SearchMeta }
export interface HotelRoom { id: string; roomNumber: string; type: string; occupancy: number; nightlyPrice: number; stayTotal?: number }
export interface HotelResult {
  hotel: { id: string; name: string; address: string; starClass: number; amenities: string[] };
  rating: { average: number | null; count: number };
  matchingNightlyPrice: number; currency: string; rooms: HotelRoom[];
}
export interface HotelPage { items: HotelResult[]; total: number; page: number; limit: number; checkIn: string; checkOut: string }
export interface FlightResult {
  flightId: string; flightNumber: string; airline: { id: string; name: string; code: string; logoUrl?: string | null };
  origin: Airport; destination: Airport; departureLocal: string; arrivalLocal: string; durationMinutes: number;
  fromPriceMinor: number; cabins: { cabinClass: string; availableSeats: number; totalPriceMinor: number; freeBags: number; maxBagKg: number }[];
}
export interface FlightLeg { items: FlightResult[]; meta: SearchMeta }
export interface FlightPage { tripType: "one_way" | "round_trip"; outbound: FlightLeg; inbound?: FlightLeg }
export type SearchParams = Record<string, string | number>;
function query(values: SearchParams) {
  return new URLSearchParams(Object.entries(values).filter(([, v]) => v !== "").map(([k, v]) => [k, String(v)])).toString();
}
export function searchAirports(q = "", page = 1) {
  return apiFetch<AirportPage>(`/airports?${query({ q, page, limit: 10 })}`);
}
export function searchHotelsForTrip(id: string, values: SearchParams, page = 1) {
  return apiFetch<HotelPage>(`/itineraries/${encodeURIComponent(id)}/hotels?${query({ ...values, page, limit: 10 })}`);
}
export function searchFlightsForTrip(id: string, values: SearchParams, page = 1) {
  return apiFetch<FlightPage>(`/itineraries/${encodeURIComponent(id)}/flights?${query({ ...values, page, limit: 10 })}`);
}
