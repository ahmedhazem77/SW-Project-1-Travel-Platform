import { ApiError } from "@/lib/api";

async function fetchPage<T>(path: string, page: number): Promise<{ rows: T[]; totalPages: number }> {
  const sep = path.includes("?") ? "&" : "?";
  const response = await fetch(`/api${path}${sep}page=${page}&limit=10`, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message = data && typeof data === "object" && "message" in data && typeof data.message === "string" ? data.message : `Request failed (${response.status})`;
    throw new ApiError(response.status, message, data);
  }
  return { rows: data as T[], totalPages: Number(response.headers.get("X-Total-Pages") ?? 1) || 1 };
}

/** Reads every page of an array endpoint that paginates through X-Total-Pages. */
export async function fetchAllPages<T>(path: string): Promise<T[]> {
  const first = await fetchPage<T>(path, 1);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) => fetchPage<T>(path, i + 2)),
  );
  return [...first.rows, ...rest.flatMap((r) => r.rows)];
}
