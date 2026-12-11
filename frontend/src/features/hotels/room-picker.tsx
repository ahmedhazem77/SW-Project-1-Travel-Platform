"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BedDouble, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/flight-bookings/states";
import { ApiError, apiFetch } from "@/lib/api";
import { loginHref } from "@/lib/flight-bookings/routes";
import { friendlyHotelError } from "@/lib/hotels/errors";
import { formatMoney, plural } from "@/lib/hotels/format";
import { hotelCheckoutRoute } from "@/lib/hotels/routes";
import { MAX_CHILD_AGE } from "@/lib/hotels/rules";
import type { HotelBooking, Room } from "@/lib/hotels/types";
import { fieldClass } from "./search-form";

type Guests = { adults: string; childrenAges: number[] };

const uuid = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * HTL-15, HTL-16, HTL-18: pick one or more free rooms, assign adults and
 * children to each, and place the 10-minute hold. The hold becomes a pending
 * reservation, and payment happens on the shared checkout page.
 */
export function RoomPicker({
  hotelId,
  rooms,
  checkIn,
  checkOut,
  nights,
  currency,
  returnTo,
}: {
  hotelId: string;
  rooms: Room[];
  checkIn: string;
  checkOut: string;
  nights: number;
  currency: string;
  returnTo: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Record<string, Guests>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const attempt = useRef<{ payload: string; key: string } | null>(null);

  const chosen = rooms.filter((r) => selected[r.id]);
  const total = chosen.reduce((sum, r) => sum + (r.stayTotal ?? r.nightlyPrice * nights), 0);

  function toggle(room: Room) {
    setSelected((old) => {
      const next = { ...old };
      if (next[room.id]) delete next[room.id];
      else next[room.id] = { adults: String(Math.min(1, room.occupancy)), childrenAges: [] };
      return next;
    });
    setErrors({});
    setFormError(null);
  }

  function update(roomId: string, patch: Partial<Guests>) {
    setSelected((old) => ({ ...old, [roomId]: { ...old[roomId], ...patch } }));
    setErrors((old) => ({ ...old, [roomId]: "" }));
    setFormError(null);
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    let adults = 0;
    for (const room of chosen) {
      const g = selected[room.id];
      const a = Number(g.adults);
      if (!/^\d+$/.test(g.adults)) found[room.id] = "Enter the number of adults (0 or more).";
      else if (a + g.childrenAges.length > room.occupancy) {
        found[room.id] = `This room sleeps at most ${plural(room.occupancy, "guest")}.`;
      } else adults += a;
    }
    if (!Object.keys(found).length && adults < 1) found.form = "At least one adult is required in the reservation.";
    return found;
  }

  async function submit() {
    if (chosen.length === 0) {
      setFormError("Select at least one room.");
      return;
    }
    const found = validate();
    setErrors(found);
    if (found.form) setFormError(found.form);
    if (Object.keys(found).length) return;

    const body = {
      hotelId,
      checkIn,
      checkOut,
      rooms: chosen.map((r) => ({
        roomId: r.id,
        adults: Number(selected[r.id].adults),
        childrenAges: selected[r.id].childrenAges,
      })),
    };
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: uuid() };

    setSubmitting(true);
    setFormError(null);
    try {
      const booking = await apiFetch<HotelBooking>("/hotel-bookings", {
        method: "POST",
        body: payload,
        headers: { "Idempotency-Key": attempt.current.key },
      });
      router.push(hotelCheckoutRoute(booking.id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setLoggedOut(true);
      setFormError(friendlyHotelError(err, "Only traveller accounts can book hotels."));
      setSubmitting(false);
    }
  }

  if (rooms.length === 0) {
    return (
      <Notice kind="warning" title="No rooms are free for these dates">
        Try different dates or search other hotels.
      </Notice>
    );
  }

  return (
    <div className="grid gap-4">
      <ul className="grid gap-3">
        {rooms.map((room) => {
          const g = selected[room.id];
          const stayTotal = room.stayTotal ?? room.nightlyPrice * nights;
          return (
            <li key={room.id}>
              <Card className={`gap-3 p-4 ${g ? "ring-2 ring-primary" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold capitalize">
                      {room.type} · Room {room.roomNumber}
                    </h3>
                    <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><BedDouble className="size-4" aria-hidden="true" />{plural(room.beds, "bed")}</span>
                      <span className="inline-flex items-center gap-1"><Users className="size-4" aria-hidden="true" />Sleeps {room.occupancy}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{formatMoney(stayTotal, currency)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatMoney(room.nightlyPrice, currency)} × {plural(nights, "night")}
                    </p>
                  </div>
                </div>
                <div>
                  <Button type="button" variant={g ? "default" : "outline"} aria-pressed={!!g} disabled={submitting} onClick={() => toggle(room)}>
                    {g ? "Selected (remove)" : "Select room"}
                  </Button>
                </div>
                {g && (
                  <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
                    <label className="text-sm font-medium">
                      Adults
                      <input type="number" min={0} max={room.occupancy} step={1} className={fieldClass} value={g.adults} aria-invalid={!!errors[room.id]} onChange={(e) => update(room.id, { adults: e.target.value })} />
                    </label>
                    <label className="text-sm font-medium">
                      Children (0–{MAX_CHILD_AGE})
                      <select
                        className={fieldClass}
                        value={g.childrenAges.length}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          update(room.id, { childrenAges: Array.from({ length: n }, (_, i) => g.childrenAges[i] ?? 8) });
                        }}
                      >
                        {Array.from({ length: room.occupancy + 1 }, (_, n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                    {g.childrenAges.map((age, index) => (
                      <label key={index} className="text-sm font-medium">
                        Child {index + 1} age
                        <select
                          className={fieldClass}
                          value={age}
                          onChange={(e) => update(room.id, { childrenAges: g.childrenAges.map((a, i) => (i === index ? Number(e.target.value) : a)) })}
                        >
                          {Array.from({ length: MAX_CHILD_AGE + 1 }, (_, a) => (
                            <option key={a} value={a}>{a}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                    {errors[room.id] && (
                      <p role="alert" className="text-xs text-destructive sm:col-span-2">{errors[room.id]}</p>
                    )}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      <Card className="gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">
              {plural(chosen.length, "room")} · {plural(nights, "night")}
            </p>
            <p className="text-2xl font-bold tabular-nums">{formatMoney(total, currency)}</p>
          </div>
          <Button type="button" size="lg" disabled={submitting} onClick={submit}>
            {submitting ? "Holding your rooms…" : "Book and continue to payment"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Rooms are held for 10 minutes while you pay. If one is taken, nothing is held.
        </p>
        {formError && (
          <Notice kind="error" title="The rooms were not booked">
            {formError}
            {loggedOut && (
              <>
                {" "}
                <Link href={loginHref(returnTo)} className="font-medium underline">Log in</Link>
              </>
            )}
          </Notice>
        )}
      </Card>
    </div>
  );
}
