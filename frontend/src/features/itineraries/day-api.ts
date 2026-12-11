import { apiFetch } from "@/lib/api";
import type { Itinerary } from "./types";

export interface DayInput {
  cityId: string;
  notes: string;
}

const pathFor = (id: string) => `/itineraries/${encodeURIComponent(id)}/days`;

export function addDay(id: string, input: DayInput) {
  return apiFetch<Itinerary>(pathFor(id), { method: "POST", body: JSON.stringify(input) });
}

export function updateDay(id: string, dayId: string, input: DayInput) {
  return apiFetch<Itinerary>(`${pathFor(id)}/${encodeURIComponent(dayId)}`, {
    method: "PATCH", body: JSON.stringify(input),
  });
}

export function deleteDay(id: string, dayId: string) {
  return apiFetch<Itinerary>(`${pathFor(id)}/${encodeURIComponent(dayId)}`, { method: "DELETE" });
}

export function reorderDays(id: string, dayIds: string[]) {
  return apiFetch<Itinerary>(`${pathFor(id)}/reorder`, {
    method: "PATCH", body: JSON.stringify({ dayIds }),
  });
}
