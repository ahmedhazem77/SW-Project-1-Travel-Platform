"use client";

import { useState } from "react";
import Link from "next/link";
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
import { MY_BOOKINGS_PATH } from "@/lib/teammate-routes"; 

type ErrorState = { message: string; showBookingsLink: boolean } | null;

export function DeactivateAccount() {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ErrorState>(null);

  function onOpenChange(next: boolean) {
    if (submitting) return;
    setOpen(next);
    if (!next) setError(null);
  }

  async function deactivate() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch("/users/me", {
        method: "DELETE",
        body: JSON.stringify({ confirm: true }),
      });
      // Backend clears the auth cookies; do a full reload to reset all state.
      window.location.assign("/");
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError) {
        if (err.status === 401) {
          window.location.assign("/login?next=/account/profile");
          return;
        }
        if (err.status === 409 && err.message.toLowerCase().includes("upcoming")) {
          setError({
            message:
              "You have upcoming confirmed bookings. Cancel them before deactivating your account.",
            showBookingsLink: true,
          });
          return;
        }
        if (err.status === 503) {
          setError({
            message:
              "We could not verify your bookings right now. Please try again later.",
            showBookingsLink: false,
          });
          return;
        }
        setError({ message: err.message, showBookingsLink: false });
        return;
      }
      setError({
        message: "Something went wrong. Please try again.",
        showBookingsLink: false,
      });
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="destructive"
        onClick={() => setOpen(true)}
      >
        Deactivate my account
      </Button>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Deactivate your account?</DialogTitle>
            <DialogDescription>
              You will be logged out and will not be able to log in again. Your
              posts and public itineraries will be hidden, and your comments and
              reviews will be shown as &quot;Deleted user&quot;. This cannot be
              undone from the app.
            </DialogDescription>
          </DialogHeader>

          {error && (
            <div role="alert" className="space-y-1 text-sm text-destructive">
              <p>{error.message}</p>
              {error.showBookingsLink && (
                <Link href={MY_BOOKINGS_PATH} className="underline">
                  Go to my bookings
                </Link>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={deactivate}
              disabled={submitting}
            >
              {submitting ? "Deactivating..." : "Yes, deactivate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}