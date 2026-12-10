"use client";

/*
 * TEMPORARY session check, in one place on purpose.
 *
 * Member 1's frontend auth helpers are not on develop yet. Until they are,
 * client components ask Member 1's backend endpoint GET /auth/me who is
 * logged in. When the real helpers land, replace the body of this file (or
 * re-export theirs) and keep the same exports: useViewer, loginHref,
 * forgetViewer. Nothing else in the blog or reports code calls /auth/me.
 *
 * Known gap: an expired access token is not refreshed here (POST
 * /auth/refresh); the user is treated as logged out. Member 1's helper
 * should handle that.
 */

import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export type Role = "traveler" | "hotel_moderator" | "airline_moderator" | "admin";

export type Viewer = { id: string; name: string; role: Role };

export type ViewerState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "user"; viewer: Viewer };

/** Member 1's login page. TODO: confirm the path and the "return to" parameter with Member 1. */
export const LOGIN_ROUTE = "/login";

export function loginHref(returnTo: string): string {
  return `${LOGIN_ROUTE}?next=${encodeURIComponent(returnTo)}`;
}

/** The current page, for "log in and come back here" links. */
export function currentPath(): string {
  return typeof window === "undefined" ? "/" : window.location.pathname + window.location.search;
}

// One request per page load, shared by every component that asks.
let pending: Promise<Viewer | null> | null = null;

function fetchViewer(): Promise<Viewer | null> {
  pending ??= apiFetch<{ _id: string; name: string; role: Role }>("/auth/me")
    .then((me) => ({ id: me._id, name: me.name, role: me.role }))
    .catch((error: unknown) => {
      // 401: not logged in. Other failures: treat as logged out, but ask again next time.
      if (!(error instanceof ApiError && error.status === 401)) pending = null;
      return null;
    });
  return pending;
}

/** Call after a 401 from another endpoint: the session has ended. */
export function forgetViewer(): void {
  pending = Promise.resolve(null);
}

export function useViewer(): ViewerState {
  const [state, setState] = useState<ViewerState>({ status: "loading" });
  useEffect(() => {
    let active = true;
    void fetchViewer().then((viewer) => {
      if (active) setState(viewer ? { status: "user", viewer } : { status: "guest" });
    });
    return () => {
      active = false;
    };
  }, []);
  return state;
}
