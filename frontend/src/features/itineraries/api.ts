import { apiFetch } from "@/lib/api";

import type {
  CreateItineraryInput,
  UpdateItineraryInput,
  Itinerary,
  ItineraryListResponse,
  PublicItinerarySearchResponse,
  PublicItineraryFilters,
} from "./types";

export function getMyItineraries(page = 1) {
  return apiFetch<ItineraryListResponse>(
    `/itineraries?page=${page}&limit=10`
  );
}

export function getItinerary(id: string) {
  return apiFetch<Itinerary>(
    `/itineraries/${encodeURIComponent(id)}`
  );
}

export function createItinerary(input: CreateItineraryInput) {
  return apiFetch<Itinerary>("/itineraries", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateItinerary(
  id: string,
  input: UpdateItineraryInput
) {
  return apiFetch<Itinerary>(
    `/itineraries/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    }
  );
}

export function deleteItinerary(id: string) {
  return apiFetch<void>(
    `/itineraries/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

export function searchPublicItineraries(
  filters: PublicItineraryFilters = {}
) {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") {
      query.set(key, String(value));
    }
  }

  return apiFetch<PublicItinerarySearchResponse>(
    `/itineraries/public?${query.toString()}`
  );
}

export function getPublicItinerary(id: string) {
  return apiFetch<Itinerary>(
    `/itineraries/public/${encodeURIComponent(id)}`
  );
}

export function cloneItinerary(id: string) {
  return apiFetch<Itinerary>(
    `/itineraries/${encodeURIComponent(id)}/clone`,
    { method: "POST" }
  );
}
