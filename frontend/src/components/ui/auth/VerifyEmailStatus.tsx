"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ApiError, apiFetch } from "@/lib/api";

export function VerifyEmailStatus({ token }: { token: string }) {
  const [state, setState] = useState<"working" | "ok" | "error">("working");
  const [message, setMessage] = useState("");

  const verification = useRef<{
    token: string;
    request: Promise<unknown>;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (verification.current?.token !== token) {
      verification.current = {
        token,
        request: apiFetch(`/auth/verify-email?token=${encodeURIComponent(token)}`),
      };
    }

    verification.current.request
      .then(() => !cancelled && setState("ok"))
      .catch((err) => {
        if (cancelled) return;
        setMessage(err instanceof ApiError ? err.message : "Verification failed.");
        setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (state === "working") {
    return <p role="status" className="text-sm text-muted-foreground">Verifying your email...</p>;
  }
  if (state === "ok") {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-md border p-3 text-sm text-green-700">
          Email verified. You can book flights and hotels now.
        </p>
        <Link href="/login" className="text-sm underline">Continue</Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p role="alert" className="text-sm text-destructive">{message}</p>
      <p className="text-sm text-muted-foreground">
        Log in and use the banner at the top to request a new verification link.
      </p>
      <Link href="/login" className="text-sm underline">Log in</Link>
    </div>
  );
}
