"use client";

/*
 * Session check for client components, in one place. It asks Member 1's
 * getCurrentUser() through a server action (./actions), so an expired access
 * token is refreshed by Member 1's proxy before the check runs.
 * Exports: useViewer, loginHref, currentPath, forgetViewer.
 */

import { useEffect, useState } from "react";
import type { Role } from "@/lib/types";
import { getViewerAction } from "./actions";

export type { Role };

export type Viewer = { id: string; name: string; role: Role };

export type ViewerState =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "user"; viewer: Viewer };

/** Member 1's login page; it reads the return path from ?next=. */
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
  pending ??= getViewerAction()
    .then((result) => {
      // The account service did not answer: treat as logged out, but ask again next time.
      if (!result.ok) pending = null;
      return result.ok ? result.viewer : null;
    })
    .catch(() => {
      pending = null;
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
