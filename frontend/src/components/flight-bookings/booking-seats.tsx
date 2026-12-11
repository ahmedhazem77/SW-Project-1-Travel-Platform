"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";
import { friendlyBookingError } from "@/lib/flight-bookings/errors";
import type { FlightBooking } from "@/lib/flight-bookings/types";
import { SeatSelector } from "./seat-selector";
import { Notice } from "./states";

/** FLT-28: show and change the seats of a booking; every click is saved at once. */
export function BookingSeats({ booking, editable }: { booking: FlightBooking; editable: boolean }) {
  const router = useRouter();
  const [seats, setSeats] = useState(booking.seats);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const people = booking.passengers.flatMap((p, index) =>
    p.type === "infant" ? [] : [{ index, name: p.fullName }],
  );

  async function choose(legIndex: number, passengerIndex: number, seat: string | null) {
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<FlightBooking>(`/flight-bookings/${booking.id}/seat`, {
        method: "PATCH",
        body: JSON.stringify({ legIndex, passengerIndex, seat }),
      });
      setSeats(updated.seats);
      router.refresh();
    } catch (err) {
      setError(friendlyBookingError(err));
    } finally {
      setReload((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <Card className="gap-4 p-5" data-testid="booking-seats">
      <h2 className="text-lg font-semibold">Seats</h2>
      {error && <Notice kind="error" title="The seat could not be saved">{error}</Notice>}
      {booking.legs.map((leg, legIndex) => {
        const value: Record<number, string | null> = {};
        for (const s of seats) if (s.legIndex === legIndex) value[s.passengerIndex] = s.seat;
        return (
          <div key={`${leg.flightId}-${legIndex}`} className="grid gap-2">
            <p className="font-medium">
              {leg.flightNumber} · {leg.origin.iataCode} → {leg.destination.iataCode}
            </p>
            {editable ? (
              <SeatSelector
                flightId={leg.flightId}
                cabinClass={leg.cabinClass}
                passengers={people}
                value={value}
                reloadKey={reload}
                disabled={busy}
                onChange={(passengerIndex, seat) => void choose(legIndex, passengerIndex, seat)}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                {people.map((p) => `${p.name}: ${value[p.index] ?? "no seat"}`).join(" · ")}
              </p>
            )}
          </div>
        );
      })}
    </Card>
  );
}
