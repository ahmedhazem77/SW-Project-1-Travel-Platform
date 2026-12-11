"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ResetPasswordDialog } from "@/components/ui/admin/ResetPasswordDialog";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminAccount } from "@/lib/types";

type Action = "suspend" | "reactivate";

export function AccountActions({ account }: { account: AdminAccount }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The backend rejects these for admins and deactivated accounts, so hide them.
  const canSuspend = account.status === "active" && account.role !== "admin";
  const canReactivate = account.status === "suspended";
  const canReset = account.role !== "admin" && account.status !== "deactivated";

  if (!canSuspend && !canReactivate && !canReset) {
    return <span className="text-xs text-muted-foreground">-</span>;
  }

  async function run(action: Action) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/admin/accounts/${account._id}/${action}`, {
        method: "PATCH",
      });
      setOpen(false);
      router.refresh();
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

  function onOpenChange(next: boolean) {
    if (busy) return;
    setOpen(next);
    if (!next) setError(null);
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        {canSuspend && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setOpen(true)}
          >
            Suspend
          </Button>
        )}
        {canReactivate && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => run("reactivate")}
            disabled={busy}
          >
            {busy ? "Reactivating..." : "Reactivate"}
          </Button>
        )}
        {canReset && <ResetPasswordDialog account={account} />}
      </div>

      {error && !open && (
        <p role="alert" className="max-w-48 text-xs text-destructive">
          {error}
        </p>
      )}

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend {account.name}?</DialogTitle>
            <DialogDescription>
              {account.email} will be signed out and will not be able to log in
              until you reactivate the account. Existing bookings remain valid.
            </DialogDescription>
          </DialogHeader>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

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
              onClick={() => run("suspend")}
              disabled={busy}
            >
              {busy ? "Suspending..." : "Yes, suspend"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}