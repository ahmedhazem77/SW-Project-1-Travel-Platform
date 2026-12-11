"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CopyButton,
  TempPasswordField,
} from "@/components/ui/admin/TempPasswordField";
import { ApiError, apiFetch } from "@/lib/api";
import { generateTemporaryPassword } from "@/lib/password";
import type { AdminAccount } from "@/lib/types";
import { passwordError } from "@/lib/validation";

export function ResetPasswordDialog({ account }: { account: AdminAccount }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  function openDialog() {
    setPassword(generateTemporaryPassword());
    setError(null);
    setDone(null);
    setOpen(true);
  }

  function onOpenChange(next: boolean) {
    if (busy) return;
    setOpen(next);
    if (!next) {
      setPassword("");
      setError(null);
      setDone(null);
    }
  }

  async function submit() {
    if (busy) return;
    const rule = passwordError(password);
    if (rule) {
      setError(rule);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/admin/users/${account._id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ temporaryPassword: password }),
      });
      setDone(password);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign("/login?next=/admin/accounts");
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={openDialog}>
        Reset password
      </Button>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          {done ? (
            <>
              <DialogHeader>
                <DialogTitle>Password reset</DialogTitle>
                <DialogDescription>
                  {account.name} was signed out of all sessions and must change
                  this password at the next login. Share it now; it is not shown
                  again.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-muted px-2 py-1 font-mono">
                  {done}
                </code>
                <CopyButton value={done} />
              </div>
              <DialogFooter>
                <Button type="button" onClick={() => onOpenChange(false)}>
                  Done
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Reset password for {account.name}?</DialogTitle>
                <DialogDescription>
                  Set a temporary password for {account.email}. They will be
                  signed out everywhere and must choose a new password at their
                  next login.
                </DialogDescription>
              </DialogHeader>

              <TempPasswordField
                id={`reset-password-${account._id}`}
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  setError(null);
                }}
                error={error ?? undefined}
              />

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={submit}
                  disabled={busy}
                >
                  {busy ? "Resetting..." : "Reset password"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}