"use server";

import { getCurrentUser } from "@/lib/auth";
import type { Role } from "@/lib/types";

export type ViewerResult =
  | { ok: true; viewer: { id: string; name: string; role: Role } | null }
  | { ok: false };

/**
 * Who is logged in, for client components. Uses Member 1's getCurrentUser().
 * Runs as a server action, so Member 1's proxy refreshes an expired access
 * token first. Null viewer: logged out (401) or not allowed (403).
 * ok: false: the account service did not answer; the client asks again later.
 */
export async function getViewerAction(): Promise<ViewerResult> {
  try {
    const user = await getCurrentUser();
    return { ok: true, viewer: user && { id: user.id, name: user.name, role: user.role } };
  } catch {
    return { ok: false };
  }
}
