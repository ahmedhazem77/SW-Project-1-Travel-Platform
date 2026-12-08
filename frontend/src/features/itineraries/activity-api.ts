import { apiFetch } from "@/lib/api";
import type { Itinerary } from "./types";

export interface ActivityImage {
  _id: string;
  url: string;
  filename?: string;
}

export interface Activity extends Record<string, unknown> {
  _id: string;
  title: string;
  description?: string;
  time?: string | null;
  costMinor?: number;
  costCurrency?: string;
  images?: ActivityImage[];
}

export interface ActivityInput {
  title: string;
  description: string;
  time?: string | null;
  costMinor?: number;
  costCurrency?: string;
}

const pathFor = (id: string, dayId: string) =>
  `/itineraries/${encodeURIComponent(id)}/days/${encodeURIComponent(dayId)}/activities`;
const activityPath = (id: string, dayId: string, activityId: string) =>
  `${pathFor(id, dayId)}/${encodeURIComponent(activityId)}`;

export function addActivity(id: string, dayId: string, input: ActivityInput) {
  return apiFetch<Itinerary>(pathFor(id, dayId), { method: "POST", body: JSON.stringify(input) });
}
export function updateActivity(id: string, dayId: string, activityId: string, input: ActivityInput) {
  return apiFetch<Itinerary>(activityPath(id, dayId, activityId), { method: "PATCH", body: JSON.stringify(input) });
}
export function deleteActivity(id: string, dayId: string, activityId: string) {
  return apiFetch<Itinerary>(activityPath(id, dayId, activityId), { method: "DELETE" });
}
export async function uploadActivityImages(id: string, dayId: string, activityId: string, files: File[]) {
  const body = new FormData();
  for (const file of files) body.append("images", file);
  // Use the same-origin API proxy. The browser supplies the multipart boundary.
  const response = await fetch(`/api${activityPath(id, dayId, activityId)}/images`, {
    method: "POST", credentials: "include", body,
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Your session expired. Sign in and try again.");
    const payload = await response.json().catch(() => null) as { message?: string | string[] } | null;
    throw new Error(Array.isArray(payload?.message) ? payload.message.join("; ") : payload?.message ?? `Image upload failed (${response.status}).`);
  }
  return await response.json() as Itinerary;
}
export function deleteActivityImage(id: string, dayId: string, activityId: string, imageId: string) {
  return apiFetch<Itinerary>(`${activityPath(id, dayId, activityId)}/images/${encodeURIComponent(imageId)}`, { method: "DELETE" });
}
