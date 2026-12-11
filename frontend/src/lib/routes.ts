import type { Role } from "@/lib/types";

export function homeForRole(role: Role): string {
  return role === "admin" ? "/admin/accounts" : "/";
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