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
import { Notice } from "@/components/flight-bookings/states";
import { apiFetch } from "@/lib/api";
import { friendlyHotelError } from "@/lib/hotels/errors";
import { formatMoney } from "@/lib/hotels/format";
import type { CancellationQuote } from "@/lib/hotels/types";

type Quote =
  | { state: "loading" }
  | { state: "ready"; quote: CancellationQuote }
  | { state: "error"; message: string };

/** HTL-21: cancel the whole reservation after seeing the refund from its purchased policy. */
export function CancelHotelBookingDialog({ bookingId, reference }: { bookingId: string; reference: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [quote, setQuote] = useState<Quote>({ state: "loading" });
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadQuote() {
    setQuote({ state: "loading" });
    try {
      setQuote({ state: "ready", quote: await apiFetch<CancellationQuote>(`/hotel-bookings/${bookingId}/cancellation-quote`) });
    } catch (err) {
      setQuote({ state: "error", message: friendlyHotelError(err) });
    }
  }

  function onOpenChange(next: boolean) {
    if (cancelling) return;
    setOpen(next);
    setError(null);
    if (next) void loadQuote();
  }

  async function confirm() {
    if (quote.state !== "ready") return;
    setCancelling(true);
    setError(null);
    try {
      await apiFetch(`/hotel-bookings/${bookingId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ quoteId: quote.quote.id, confirm: true }),
      });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(friendlyHotelError(err));
      void loadQuote();
    } finally {
      setCancelling(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="destructive" />}>Cancel reservation</DialogTrigger>
      <DialogContent showCloseButton={!cancelling}>
        <DialogHeader>
          <DialogTitle>Cancel reservation {reference}?</DialogTitle>
          <DialogDescription>All rooms in this reservation are cancelled and released. This cannot be undone.</DialogDescription>
        </DialogHeader>
        {quote.state === "loading" && <p className="text-sm text-muted-foreground" aria-busy="true">Checking your refund…</p>}
        {quote.state === "error" && (
          <Notice kind="error" title="The refund could not be calculated">{quote.message}</Notice>
        )}
        {quote.state === "ready" && (
          <p className="text-sm">
            {quote.quote.refundPercent > 0 ? (
              <>
                You will get <strong>{formatMoney(quote.quote.refundAmount, quote.quote.currency)}</strong> back ({quote.quote.refundPercent}% of{" "}
                {formatMoney(quote.quote.total, quote.quote.currency)}), with {quote.quote.daysRemaining} days to check-in, following the policy you accepted when booking.
              </>
            ) : (
              <>Under the cancellation policy you accepted, <strong>no refund</strong> is due if you cancel now.</>
            )}
          </p>
        )}
        {error && <Notice kind="error" title="The reservation was not cancelled">{error}</Notice>}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={cancelling} />}>Keep reservation</DialogClose>
          <Button variant="destructive" onClick={confirm} disabled={cancelling || quote.state !== "ready"}>
            {cancelling ? "Cancelling…" : "Yes, cancel reservation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
