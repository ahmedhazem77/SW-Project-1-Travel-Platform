import "server-only";

import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { serverApiFetch } from "@/lib/api.server";
import { loginHref } from "./routes";
import { isObjectId } from "./rules";
import type {
  BookingGroup,
  ETicket,
  Flight,
  FlightBookingDetail,
  FlightBookingPage,
} from "./types";

/*
 * Server-side reads for the flight booking pages. All of them run per request
 * (booking data is private and changes with payments), so nothing is cached.
 *
 * Login: a missing or ended session (401) sends the user to the login page
 * with a link back here. An expired access token is refreshed by Member 1's
 * proxy before the page renders.
 */

/** `at` is when the response arrived, used as "now" for deadline checks while rendering. */
export type Settled<T> =
  | { ok: true; data: T; at: number }
  | { ok: false; status: number };

async function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  try {
    const data = await promise;
    return { ok: true, data, at: Date.now() };
  } catch (error) {
    return { ok: false, status: error instanceof ApiError ? error.status : 0 };
  }
}

/** Sends a logged-out visitor to the login page. Call outside any try/catch. */
export function redirectIfLoggedOut(result: Settled<unknown>, returnTo: string): void {
  if (!result.ok && result.status === 401) redirect(loginHref(returnTo));
}

export type Viewer = { id: string; name: string; role: string; mustChangePassword: boolean };

/**
 * The logged-in user from Member 1's getCurrentUser(). No user (logged out,
 * or refused with 401/403) is reported as 401 so the page sends them to login.
 */
export async function getViewer(): Promise<Settled<Viewer>> {
  const result = await settle(getCurrentUser());
  if (!result.ok) return result;
  const user = result.data;
  if (!user) return { ok: false, status: 401 };
  return {
    ...result,
    data: { id: user.id, name: user.name, role: user.role, mustChangePassword: user.mustChangePassword },
  };
}

/** Public flight details (FLT-17). Null when the id is invalid or unknown. */
export async function getFlight(id: string): Promise<Settled<Flight | null>> {
  if (!isObjectId(id)) return { ok: true, data: null, at: 0 };
  const result = await settle(serverApiFetch<Flight>(`/flights/${id}`));
  if (!result.ok && (result.status === 404 || result.status === 400)) {
    return { ok: true, data: null, at: 0 };
  }
  return result;
}

export function getMyBookings(group: BookingGroup | undefined, page: number) {
  const query = new URLSearchParams({ page: String(page) });
  if (group) query.set("group", group);
  return settle(serverApiFetch<FlightBookingPage>(`/flight-bookings?${query}`, true));
}

/** One of the user's bookings with its refund records. 404 also covers "not yours". */
export async function getMyBooking(id: string): Promise<Settled<FlightBookingDetail | null>> {
  if (!isObjectId(id)) return { ok: true, data: null, at: 0 };
  const result = await settle(
    serverApiFetch<FlightBookingDetail>(`/flight-bookings/${id}`, true),
  );
  if (!result.ok && result.status === 404) return { ok: true, data: null, at: 0 };
  return result;
}

/** E-ticket data (FLT-23). 409 means the booking is not confirmed. */
export async function getETicket(id: string): Promise<Settled<ETicket | null>> {
  if (!isObjectId(id)) return { ok: true, data: null, at: 0 };
  const result = await settle(serverApiFetch<ETicket>(`/flight-bookings/${id}/e-ticket`, true));
  if (!result.ok && result.status === 404) return { ok: true, data: null, at: 0 };
  return result;
}
