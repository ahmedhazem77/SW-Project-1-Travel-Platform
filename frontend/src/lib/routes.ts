import type { Role } from "@/lib/types";

export function homeForRole(role: Role): string {
  if (role === "admin") return "/admin/accounts";
  if (role === "hotel_moderator") return "/hotel/dashboard";
  if (role === "airline_moderator") return "/airline/dashboard";
  return "/";
}

// Only allow same-site relative paths (prevents open redirects).
export function safeNextPath(
  next: string | null | undefined,
  fallback = "/",
): string {
  if (!next) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}