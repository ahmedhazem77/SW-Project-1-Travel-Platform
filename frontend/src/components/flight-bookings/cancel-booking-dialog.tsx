"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { apiFetch } from "@/lib/api";
import { friendlyBookingError } from "@/lib/flight-bookings/errors";
import { formatMoney } from "@/lib/flight-bookings/format";
import type { CancellationQuote } from "@/lib/flight-bookings/types";
import { Notice } from "./states";

type Quote =
  | { state: "loading" }
  | { state: "ready"; quote: CancellationQuote }
  | { state: "error"; message: string };

/**
 * FLT-26: cancel a confirmed booking. Opening the dialog asks the backend
 * how much would be refunded now, so the user confirms with the real amount.
 */
export function CancelBookingDialog({
  bookingId,
  reference,
}: {
  bookingId: string;
  reference: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState<Quote>({ state: "loading" });
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadQuote() {
    setQuote({ state: "loading" });
    try {
      const result = await apiFetch<CancellationQuote>(
        `/flight-bookings/${bookingId}/cancellation-quote`,
      );
      setQuote({ state: "ready", quote: result });
    } catch (err) {
      setQuote({ state: "error", message: friendlyBookingError(err) });
    }
  }

  function onOpenChange(next: boolean) {
    if (cancelling) return;
    setOpen(next);
    setError(null);
    if (next) void loadQuote();
  }

  async function confirm() {
    setCancelling(true);
    setError(null);
    try {
      await apiFetch(`/flight-bookings/${bookingId}/cancel`, { method: "POST" });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(friendlyBookingError(err));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="destructive" />}>Cancel booking</DialogTrigger>
      <DialogContent showCloseButton={!cancelling}>
        <DialogHeader>
          <DialogTitle>Cancel booking {reference}?</DialogTitle>
          <DialogDescription>
            All passengers and flights in this booking are cancelled. This cannot be undone.
          </DialogDescription>
        </DialogHeader>

        {quote.state === "loading" && (
          <p className="text-sm text-muted-foreground" aria-busy="true">
            Checking your refund…
          </p>
        )}
        {quote.state === "error" && (
          <Notice kind="error" title="The refund could not be calculated">
            {quote.message}
          </Notice>
        )}
        {quote.state === "ready" && (
          <p className="text-sm">
            {quote.quote.refundPercent > 0 ? (
              <>
                You will get <strong>{formatMoney(quote.quote.refundAmountMinor, quote.quote.currency)}</strong>{" "}
                back ({quote.quote.refundPercent}% of the price), following the cancellation policy
                you accepted when booking.
              </>
            ) : (
              <>
                Under the cancellation policy you accepted, <strong>no refund</strong> is due if you
                cancel now.
              </>
            )}
          </p>
        )}
        {error && <Notice kind="error" title="The booking was not cancelled">{error}</Notice>}

        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={cancelling} />}>
            Keep booking
          </DialogClose>
          <Button
            variant="destructive"
            onClick={confirm}
            disabled={cancelling || quote.state !== "ready"}
          >
            {cancelling ? "Cancelling…" : "Yes, cancel booking"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
