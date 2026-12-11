"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export function VerifyEmailBanner({ email }: { email: string }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function resend() {
    setBusy(true);
    try {
      await apiFetch("/auth/resend-verification", { method: "POST" });
      setMsg("Verification email sent. Check your inbox.");
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Could not send the email.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      data-testid="verify-banner"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900"
    >
      <span>Verify {email} to book flights and hotels.</span>
      <button type="button" onClick={resend} disabled={busy} className="underline disabled:opacity-60">
        Resend verification email
      </button>
      {msg && <span>{msg}</span>}
    </div>
  );
}
