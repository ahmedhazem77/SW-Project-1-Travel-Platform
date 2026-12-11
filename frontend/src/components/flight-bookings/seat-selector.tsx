"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { friendlyBookingError } from "@/lib/flight-bookings/errors";
import type { CabinClass, SeatMap } from "@/lib/flight-bookings/types";
import { cn } from "@/lib/utils";

/**
 * FLT-28: seat map of one flight and cabin. `value` holds the seat of each
 * passenger (by index); picking a free seat gives it to the active passenger,
 * picking their own seat again clears it. Seats the booking already holds
 * count as free, because the map reports them as taken.
 */
export function SeatSelector({
  flightId,
  cabinClass,
  passengers,
  value,
  onChange,
  disabled,
  reloadKey = 0,
}: {
  flightId: string;
  cabinClass: CabinClass;
  passengers: { index: number; name: string }[];
  value: Record<number, string | null>;
  onChange: (passengerIndex: number, seat: string | null) => void;
  disabled?: boolean;
  reloadKey?: number;
}) {
  const [map, setMap] = useState<SeatMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(passengers[0]?.index ?? 0);

  useEffect(() => {
    let current = true;
    apiFetch<SeatMap>(`/flights/${flightId}/seat-map?cabinClass=${cabinClass}`)
      .then((result) => current && setMap(result))
      .catch((err) => current && setError(friendlyBookingError(err)));
    return () => {
      current = false;
    };
  }, [flightId, cabinClass, reloadKey]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!map) return <p className="text-sm text-muted-foreground">Loading seat map…</p>;

  const mine = new Map(Object.entries(value).flatMap(([i, s]) => (s ? [[s, Number(i)] as const] : [])));
  const status = new Map(map.seats.map((s) => [s.seat, s.status]));
  const rows = new Map<string, string[]>();
  for (const { seat } of map.seats) {
    const row = seat.slice(0, -1);
    rows.set(row, [...(rows.get(row) ?? []), seat]);
  }
  const gapAfter = map.columns.length / 2;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Passenger to seat">
        {passengers.map((p) => (
          <Button
            key={p.index}
            type="button"
            size="sm"
            variant={active === p.index ? "default" : "outline"}
            role="radio"
            aria-checked={active === p.index}
            onClick={() => setActive(p.index)}
          >
            {p.name || `Passenger ${p.index + 1}`}: {value[p.index] ?? "no seat"}
          </Button>
        ))}
      </div>
      <div className="grid w-fit gap-1 rounded-lg border border-border p-3" aria-label="Seat map">
        <div className="flex gap-1 text-center text-xs text-muted-foreground">
          <span className="w-7" />
          {map.columns.map((c, i) => (
            <span key={c} className={cn("w-8", i === gapAfter && "ml-4")}>
              {c}
            </span>
          ))}
        </div>
        {[...rows.entries()].map(([row, seats]) => (
          <div key={row} className="flex gap-1">
            <span className="w-7 self-center text-xs text-muted-foreground">{row}</span>
            {map.columns.map((c, i) => {
              const seat = `${row}${c}`;
              const exists = status.has(seat) && seats.includes(seat);
              if (!exists) return <span key={c} className={cn("w-8", i === gapAfter && "ml-4")} />;
              const owner = mine.get(seat);
              const taken = status.get(seat) === "taken" && owner === undefined;
              const own = owner === active;
              return (
                <button
                  key={c}
                  type="button"
                  data-seat={seat}
                  aria-label={`Seat ${seat}${taken ? ", taken" : owner !== undefined ? ", selected" : ""}`}
                  aria-pressed={owner !== undefined}
                  disabled={disabled || taken}
                  onClick={() => onChange(active, own ? null : seat)}
                  className={cn(
                    "h-8 w-8 rounded text-xs font-medium",
                    i === gapAfter && "ml-4",
                    taken && "cursor-not-allowed bg-muted text-muted-foreground line-through",
                    !taken && owner === undefined && "border border-input bg-background hover:bg-accent",
                    owner !== undefined && (own ? "bg-primary text-primary-foreground" : "bg-primary/40"),
                  )}
                >
                  {c}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Struck-through seats are taken. Infants travel on a lap and have no seat of their own.
      </p>
    </div>
  );
}
