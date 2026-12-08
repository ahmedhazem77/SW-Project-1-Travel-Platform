import "server-only";

import { cookies } from "next/headers";
import { ApiError } from "./api";

const backendUrl = (
  process.env.BACKEND_URL || "http://localhost:3000"
).replace(/\/+$/, "");

export async function serverApiFetch<T>(
  path: string,
  authenticated = false
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("Invalid API path");
  }

  const headers = new Headers({
    Accept: "application/json",
  });

  if (authenticated) {
    const cookieStore = await cookies();
    const accessToken = cookieStore.get("access_token");

    if (!accessToken) {
      throw new ApiError(401, "Authentication required");
    }

    headers.set(
      "Cookie",
      `access_token=${accessToken.value}`
    );
  }

  const response = await fetch(
    `${backendUrl}/api${path}`,
    {
      method: "GET",
      headers,
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new ApiError(
      response.status,
      `Request failed (${response.status})`
    );
  }

  return (await response.json()) as T;
}
