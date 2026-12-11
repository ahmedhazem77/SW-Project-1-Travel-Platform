import "server-only";

import { cache } from "react";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import type { CurrentUser } from "@/lib/types";

type RawUser = Omit<CurrentUser, "id"> & { id?: string; _id?: string };

// Returns the logged-in user, or null when not authenticated / suspended.
export const getCurrentUser = cache(
  async (): Promise<CurrentUser | null> => {
    try {
      const raw = await serverApiFetch<RawUser>("/auth/me", true);
      return {
        id: raw.id ?? raw._id ?? "",
        name: raw.name,
        email: raw.email,
        role: raw.role,
        status: raw.status,
        phone: raw.phone,
        preferredCurrency: raw.preferredCurrency,
        mustChangePassword: Boolean(raw.mustChangePassword),
        emailVerified: raw.emailVerified !== false,
      };
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        return null;
      }
      throw error;
    }
  },
);