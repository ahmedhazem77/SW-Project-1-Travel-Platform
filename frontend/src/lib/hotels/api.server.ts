import "server-only";

import { cacheLife } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { loginHref } from "@/lib/flight-bookings/routes";
import { isObjectId } from "./rules";
import type {
  BookingGroup,
  GroupedBookings,
  Hotel,
  HotelBookingDetail,
  Paginated,
  Review,
  ReviewSort,
  Room,
  RoomPage,
  SearchPage,
} from "./types";

const backendUrl = (process.env.BACKEND_URL || "http://localhost:4000").replace(/\/+$/, "");

/** Like serverApiFetch, but keeps the backend's message so search errors can be shown. */
async function hotelFetch<T>(path: string, authenticated = false): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (authenticated) {
    const token = (await cookies()).get("access_token");
    if (!token) throw new ApiError(401, "Authentication required");
    headers.set("Cookie", `access_token=${token.value}`);
  }
  const response = await fetch(`${backendUrl}/api${path}`, { headers, cache: "no-store" });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) message = body.message.join(", ");
      else if (typeof body.message === "string") message = body.message;
    } catch {
      // keep the default message
    }
    throw new ApiError(response.status, message);
  }
  return (await response.json()) as T;
}

export type Settled<T> = { ok: true; data: T; at: number } | { ok: false; status: number; message: string };

async function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, data: await promise, at: Date.now() };
  } catch (error) {
    return error instanceof ApiError
      ? { ok: false, status: error.status, message: error.message }
      : { ok: false, status: 0, message: "The hotel service is not responding." };
  }
}

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return search.toString();
};

export function redirectIfLoggedOut(result: Settled<unknown>, returnTo: string): void {
  if (!result.ok && result.status === 401) redirect(loginHref(returnTo));
}

/** 404/400 (unknown or malformed id) become null. */
async function orNull<T>(promise: Promise<Settled<T>>): Promise<Settled<T | null>> {
  const result = await promise;
  return !result.ok && (result.status === 404 || result.status === 400) ? { ok: true, data: null, at: Date.now() } : result;
}

export const searchHotels = (params: Record<string, string | number | undefined>) =>
  settle(hotelFetch<SearchPage>(`/hotels/search?${query(params)}`));

/** Profile only (no dates), cached for the page metadata and public reads. */
export async function getHotelProfile(id: string): Promise<Hotel | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 3600 });
  if (!isObjectId(id)) return null;
  try {
    return await hotelFetch<Hotel>(`/hotels/${id}`);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}

/** Hotel with the dated rooms summary (HTL-02). */
export const getHotelForStay = (id: string, checkIn?: string, checkOut?: string) =>
  orNull(settle(hotelFetch<Hotel>(`/hotels/${id}?${query({ checkIn, checkOut })}`)));

/** Every free room for a stay (HTL-15), paged 10 at a time by the backend. */
export async function getAvailableRooms(id: string, checkIn: string, checkOut: string): Promise<Settled<Room[]>> {
  const rooms: Room[] = [];
  for (let page = 1; page <= 20; page++) {
    const result = await settle(
      hotelFetch<RoomPage>(`/hotels/${id}/rooms/available?${query({ checkIn, checkOut, page, limit: 10 })}`),
    );
    if (!result.ok) return result;
    rooms.push(...result.data.items);
    if (rooms.length >= result.data.total || result.data.items.length === 0) break;
  }
  return { ok: true, data: rooms, at: Date.now() };
}

export const getHotelReviews = (id: string, page: number, sort: ReviewSort = "newest") =>
  settle(hotelFetch<Paginated<Review>>(`/hotels/${id}/reviews?${query({ page, limit: 10, sort })}`));

export const getMyHotelBookings = (group: BookingGroup | undefined, page: number) =>
  settle(hotelFetch<GroupedBookings>(`/hotel-bookings?${query({ group, page, limit: 10 })}`, true));

export const getMyHotelBooking = (id: string) =>
  isObjectId(id)
    ? orNull(settle(hotelFetch<HotelBookingDetail>(`/hotel-bookings/${id}`, true)))
    : Promise.resolve<Settled<null>>({ ok: true, data: null, at: Date.now() });

/** The viewer's id and role, from GET /auth/me. */
export async function getViewer(): Promise<Settled<{ id: string; role: string }>> {
  const result = await settle(hotelFetch<{ _id: string; role: string }>("/auth/me", true));
  return result.ok ? { ...result, data: { id: result.data._id, role: result.data.role } } : result;
}

/**
 * The viewer's own review of a stay. The API has no "review of booking X"
 * lookup, so this scans the hotel's newest reviews for one by the viewer
 * for the checkout month.
 */
export async function findMyReview(hotelId: string, viewerId: string, stayMonth: string): Promise<Review | null> {
  for (let page = 1; page <= 5; page++) {
    const result = await getHotelReviews(hotelId, page);
    if (!result.ok) return null;
    const mine = result.data.data.find((r) => r.reviewer.id === viewerId && r.stayMonth === stayMonth);
    if (mine) return mine;
    if (page >= result.data.totalPages) break;
  }
  return null;
}
