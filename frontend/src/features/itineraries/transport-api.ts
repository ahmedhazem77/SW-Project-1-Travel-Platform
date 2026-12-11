import { apiFetch } from "@/lib/api";
import type { Itinerary } from "./types";

export interface TransportInput {
  dayId: string;
  fromCityId: string;
  toCityId: string;
  mode: string;
  description: string;
  amountMinor: number;
  currency: string;
}
export interface TransportEntry extends Omit<TransportInput, "dayId" | "mode" | "description">, Record<string, unknown> {
  _id: string;
  dayId?: string;
  mode?: string;
  description?: string;
}
const pathFor = (id: string) => `/itineraries/${encodeURIComponent(id)}/transport-costs`;
export function addTransport(id: string, input: TransportInput) {
  return apiFetch<Itinerary>(pathFor(id), { method: "POST", body: JSON.stringify(input) });
}
export function updateTransport(id: string, entry: string, input: TransportInput) {
  return apiFetch<Itinerary>(`${pathFor(id)}/${encodeURIComponent(entry)}`, { method: "PATCH", body: JSON.stringify(input) });
}
export function deleteTransport(id: string, entry: string) {
  return apiFetch<Itinerary>(`${pathFor(id)}/${encodeURIComponent(entry)}`, { method: "DELETE" });
}
