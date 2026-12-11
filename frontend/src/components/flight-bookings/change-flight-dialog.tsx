"use client";

import { useRef, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api";
import { friendlyBookingError } from "@/lib/flight-bookings/errors";
import { formatMoment, formatMoney } from "@/lib/flight-bookings/format";
import { checkoutRoute } from "@/lib/flight-bookings/routes";
import type { ChangeQuote, ChangeResult } from "@/lib/flight-bookings/types";
import { Notice } from "./states";

function differenceText(q: ChangeQuote): string {
  if (q.differenceMinor > 0) return `Pay ${formatMoney(q.differenceMinor, q.currency)} more`;
  if (q.differenceMinor < 0) return `${formatMoney(-q.differenceMinor, q.currency)} refunded`;
  return "Same price";
}

/**
 * FLT-27: move one leg of a confirmed booking to another flight on the same
 * route and cabin. Shows the alternatives with their price difference, asks
 * for confirmation, then either applies the change (same or lower price, the
 * difference is refunded) or sends the user to pay the difference.
 */
export function ChangeFlightDialog({
  bookingId,
  legIndex,
  flightNumber,
  departureLocalDate,
}: {
  bookingId: string;
  legIndex: number;
  flightNumber: string;
  departureLocalDate: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(departureLocalDate);
  const [options, setOptions] = useState<ChangeQuote[] | null>(null);
  const [chosen, setChosen] = useState<ChangeQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  async function search() {
    const request = ++latest.current;
    setBusy(true);
    setError(null);
    setChosen(null);
    try {
      const result = await apiFetch<{ items: ChangeQuote[] }>(
        `/flight-bookings/${bookingId}/change-options?legIndex=${legIndex}&date=${date}`,
      );
      if (request === latest.current) setOptions(result.items);
    } catch (err) {
      if (request !== latest.current) return;
      setOptions(null);
      setError(friendlyBookingError(err));
    } finally {
      if (request === latest.current) setBusy(false);
    }
  }

  async function confirm() {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<ChangeResult>(`/flight-bookings/${bookingId}/change-flight`, {
        method: "PATCH",
        body: JSON.stringify({ legIndex, newFlightId: chosen.flightId }),
      });
      if (result.applied) {
        setOpen(false);
        router.refresh();
      } else {
        router.push(checkoutRoute(result.change.id));
      }
    } catch (err) {
      setError(friendlyBookingError(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (next) {
          setOptions(null);
          setChosen(null);
          setError(null);
          void search();
        }
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        Change flight {flightNumber}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Change flight {flightNumber}</DialogTitle>
          <DialogDescription>
            Choose another flight on the same route and cabin. Your passengers and baggage move
            with you; seats are chosen again afterwards.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-end gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="change-date">New date</Label>
            <Input id="change-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <Button type="button" variant="outline" onClick={() => void search()} disabled={busy || !date}>
            Search
          </Button>
        </div>
        {error && <Notice kind="error" title="Could not change the flight">{error}</Notice>}
        {options && options.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No other flight with free seats on this route and date.
          </p>
        )}
        {options && options.length > 0 && !chosen && (
          <ul className="grid gap-2" data-testid="change-options">
            {options.map((q) => (
              <li key={q.flightId}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-border p-3 text-left text-sm hover:bg-accent"
                  onClick={() => setChosen(q)}
                >
                  <span>
                    <strong>{q.flightNumber}</strong> · {q.airlineName}
                    <br />
                    {formatMoment(q.departureUtc)}
                  </span>
                  <span className="font-medium">{differenceText(q)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {chosen && (
          <div className="grid gap-2 rounded-lg border border-border p-3 text-sm" data-testid="change-summary">
            <p>
              <strong>{chosen.flightNumber}</strong> · {formatMoment(chosen.departureUtc)}
            </p>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
              <dt>New flight</dt>
              <dd className="tabular-nums">{formatMoney(chosen.newLegPriceMinor, chosen.currency)}</dd>
              <dt>Current flight</dt>
              <dd className="tabular-nums">{formatMoney(chosen.currentLegPriceMinor, chosen.currency)}</dd>
              <dt className="font-semibold">Difference</dt>
              <dd className="font-semibold">{differenceText(chosen)}</dd>
            </dl>
            <p className="text-xs text-muted-foreground">
              {chosen.differenceMinor > 0
                ? "The new seats are held for you while you pay the difference. Until then your current flight stays valid."
                : chosen.differenceMinor < 0
                  ? "The change is made now and the difference goes back to your card."
                  : "The change is made now at no cost."}
            </p>
          </div>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={busy} />}>Keep my flight</DialogClose>
          {chosen && (
            <Button onClick={() => void confirm()} disabled={busy}>
              {busy ? "Changing…" : chosen.differenceMinor > 0 ? "Confirm and pay" : "Confirm change"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Abandons a change that waits for payment, giving the held seats back. */
export function AbandonChangeButton({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await apiFetch(`/flight-bookings/${bookingId}/change-flight`, { method: "DELETE" });
        } finally {
          router.refresh();
          setBusy(false);
        }
      }}
    >
      Cancel the change
    </Button>
  );
}
