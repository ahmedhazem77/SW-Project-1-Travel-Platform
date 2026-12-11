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
import { ApiError, apiFetch } from "@/lib/api";

type Action = "dismiss" | "hide" | "delete";

const COPY: Record<
  Action,
  { title: string; description: string; confirm: string; busy: string }
> = {
  dismiss: {
    title: "Dismiss this report?",
    description:
      "The content stays visible and the report is closed as dismissed.",
    confirm: "Yes, dismiss",
    busy: "Dismissing...",
  },
  hide: {
    title: "Hide this content?",
    description:
      "The content will be visible only to its author and admins. The report is closed.",
    confirm: "Yes, hide",
    busy: "Hiding...",
  },
  delete: {
    title: "Delete this content?",
    description:
      "The content is permanently deleted and the report is closed. This cannot be undone.",
    confirm: "Yes, delete",
    busy: "Deleting...",
  },
};

export function ReportActions({ reportId }: { reportId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onOpenChange(open: boolean) {
    if (busy) return;
    if (!open) {
      setPending(null);
      setError(null);
    }
  }

  async function confirm() {
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/admin/reports/${reportId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: pending }),
      });
      setPending(null);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign("/login?next=/admin/reports");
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

  const copy = pending ? COPY[pending] : null;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setPending("dismiss")}
        >
          Dismiss
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setPending("hide")}
        >
          Hide content
        </Button>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          onClick={() => setPending("delete")}
        >
          Delete content
        </Button>
      </div>

      <Dialog open={pending !== null} onOpenChange={onOpenChange}>
        <DialogContent>
          {copy && (
            <>
              <DialogHeader>
                <DialogTitle>{copy.title}</DialogTitle>
                <DialogDescription>{copy.description}</DialogDescription>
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
                  variant={pending === "dismiss" ? "default" : "destructive"}
                  onClick={confirm}
                  disabled={busy}
                >
                  {busy ? copy.busy : copy.confirm}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}