"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

export function LogoutButton() {
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // Even if the request fails, send the user to the login page.
    } finally {
      window.location.assign("/login");
    }
  }

  return (
    <Button type="button" variant="ghost" onClick={logout} disabled={pending}>
      {pending ? "Logging out..." : "Log out"}
    </Button>
  );
}