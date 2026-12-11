import { NextResponse, type NextRequest } from "next/server";

const BACKEND = (process.env.BACKEND_URL || "http://localhost:4000").replace(
  /\/+$/,
  "",
);
const CHANGE_PASSWORD_PATH = "/change-password";

export async function proxy(request: NextRequest) {
  let access = request.cookies.get("access_token")?.value;
  const refresh = request.cookies.get("refresh_token")?.value;
  let setCookies: string[] = [];

  // 1) Access token expired (cookie gone) but refresh token present: rotate.
  if (!access && refresh) {
    try {
      const res = await fetch(`${BACKEND}/api/auth/refresh`, {
        method: "POST",
        headers: { cookie: `refresh_token=${refresh}` },
        cache: "no-store",
      });
      if (res.ok) {
        setCookies = res.headers.getSetCookie();
        for (const raw of setCookies) {
          const pair = raw.split(";")[0];
          const i = pair.indexOf("=");
          if (i === -1) continue;
          const name = pair.slice(0, i).trim();
          const value = pair.slice(i + 1).trim();
          request.cookies.set(name, value);
          if (name === "access_token") access = value;
        }
      }
    } catch {
      // Backend unreachable: let the page handle it.
    }
  }

  // 2) Forced password change gate (ACC-07a). UX only; the backend enforces it too.
  let response: NextResponse | null = null;
  if (access && request.nextUrl.pathname !== CHANGE_PASSWORD_PATH) {
    try {
      const me = await fetch(`${BACKEND}/api/auth/me`, {
        headers: { cookie: `access_token=${access}` },
        cache: "no-store",
      });
      if (me.ok) {
        const user = (await me.json()) as { mustChangePassword?: boolean };
        if (user.mustChangePassword) {
          response = NextResponse.redirect(
            new URL(CHANGE_PASSWORD_PATH, request.url),
          );
        }
      }
    } catch {
      // Ignore: never block navigation because the check failed.
    }
  }

  if (!response) {
    response = NextResponse.next({ request: { headers: request.headers } });
  }
  for (const raw of setCookies) {
    response.headers.append("set-cookie", raw);
  }
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};