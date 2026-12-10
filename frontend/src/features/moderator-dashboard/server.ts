import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";

interface ProviderProfile {
  providerType?: "hotel" | "airline";
  providerId?: string;
}

const getProfile = cache(() => serverApiFetch<ProviderProfile>("/auth/me", true));

/** The hotel or airline id the signed-in moderator is assigned to, or null. */
export async function getAssignedProviderId(type: "hotel" | "airline"): Promise<string | null> {
  const profile = await getProfile();
  return profile.providerType === type ? (profile.providerId ?? null) : null;
}

/** Server fetch for a moderator page: auth failures redirect, other errors are returned. */
export async function loadForModerator<T>(
  path: string,
  loginNext: string,
): Promise<{ data: T; error: null } | { data: null; error: string }> {
  try {
    return { data: await serverApiFetch<T>(path, true), error: null };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect(`/login?next=${loginNext}`);
    if (error instanceof ApiError && error.status === 403) redirect("/");
    return {
      data: null,
      error: error instanceof ApiError && error.status === 404 ? "Not found." : "Could not load this page. Try again.",
    };
  }
}

export function intParam(value: string | string[] | undefined, fallback = 1): number {
  const parsed = Number.parseInt(Array.isArray(value) ? value[0] : (value ?? ""), 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : fallback;
}
