"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api";
import { friendlyBookingError } from "@/lib/flight-bookings/errors";
import { formatCountdown, formatMoney, PASSENGER_LABELS, plural } from "@/lib/flight-bookings/format";
import { checkoutRoute, loginHref } from "@/lib/flight-bookings/routes";
import {
  ageOn,
  DOCUMENT_MAX,
  FULL_NAME_MAX,
  passengerSlots,
  passengerTypeFor,
  todayIso,
} from "@/lib/flight-bookings/rules";
import type {
  CabinClass,
  ExtraBaggageInput,
  FlightBooking,
  Hold,
  PassengerCounts,
  PassengerInput,
} from "@/lib/flight-bookings/types";
import { Notice } from "./states";
import { SeatSelector } from "./seat-selector";

/** What the form needs to know about each flight of the trip. */
export type BookingLegInfo = {
  flightId: string;
  flightNumber: string;
  label: string;
  cabinClass: CabinClass;
  departureUtc: string;
  freeBags: number;
  maxBagKg: number;
  extraBagPriceMinor: number;
  maxExtraBags: number;
};

type Phase = "idle" | "holding" | "held" | "submitting" | "expired";

function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** Keeps the key in the address bar, so reloading the page gets the same hold back. */
function rememberKey(key: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("key", key);
  window.history.replaceState(null, "", url);
}

const emptyPassenger = (): PassengerInput => ({ fullName: "", dateOfBirth: "", documentNumber: "" });

/**
 * FLT-22, FLT-19, FLT-21: reserve the seats for 10 minutes, enter the
 * passengers and extra baggage, then create the booking and continue to
 * Member 4's checkout page.
 */
export function BookingForm({
  legs,
  passengers: counts,
  initialKey,
  returnTo,
}: {
  legs: BookingLegInfo[];
  passengers: PassengerCounts;
  initialKey: string | null;
  returnTo: string;
}) {
  const router = useRouter();
  const keyRef = useRef<string | null>(initialKey);
  const [phase, setPhase] = useState<Phase>("idle");
  const [hold, setHold] = useState<Hold | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loggedOut, setLoggedOut] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const slots = useMemo(() => passengerSlots(counts), [counts]);
  const [people, setPeople] = useState<PassengerInput[]>(() => slots.map(emptyPassenger));
  // bags[passengerIndex][legIndex] = extra bags
  const [bags, setBags] = useState<number[][]>(() => slots.map(() => legs.map(() => 0)));

  // seats[legIndex][passengerIndex] = seat label
  const [seats, setSeats] = useState<Record<number, string | null>[]>(() => legs.map(() => ({})));
  const [seatReload, setSeatReload] = useState(0);

  const expiresAt = hold ? Date.parse(hold.expiresAt) : 0;
  const secondsLeft = hold ? Math.max(0, Math.ceil((expiresAt - now) / 1000)) : 0;
  const expired = phase === "expired" || (hold !== null && secondsLeft === 0);

  useEffect(() => {
    if (!hold) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hold]);

  const baggageTotal = bags.reduce(
    (sum, row) => sum + row.reduce((s, n, legIndex) => s + n * legs[legIndex].extraBagPriceMinor, 0),
    0,
  );

  function fail(err: unknown) {
    if (err instanceof ApiError && err.status === 401) setLoggedOut(true);
    setError(friendlyBookingError(err));
  }

  async function reserve(fresh: boolean) {
    const key = (!fresh && keyRef.current) || newIdempotencyKey();
    keyRef.current = key;
    rememberKey(key);
    setError(null);
    setPhase("holding");
    try {
      const result = await apiFetch<Hold>("/flight-bookings/hold", {
        method: "POST",
        body: JSON.stringify({
          legs: legs.map((leg) => ({ flightId: leg.flightId, cabinClass: leg.cabinClass })),
          passengers: counts,
          idempotencyKey: key,
        }),
      });
      if (result.bookingId) {
        // This hold already became a booking (e.g. the page was reloaded after submitting).
        router.replace(checkoutRoute(result.bookingId));
        return;
      }
      const current = new Date().getTime();
      setNow(current);
      if (result.status !== "active" || Date.parse(result.expiresAt) <= current) {
        setHold(null);
        setPhase("expired");
        return;
      }
      setHold(result);
      setPhase("held");
    } catch (err) {
      setPhase("idle");
      fail(err);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hold || expired) return;
    for (let i = 0; i < slots.length; i++) {
      const dob = people[i].dateOfBirth;
      if (!dob) {
        setError(`Enter a date of birth for passenger ${i + 1}.`);
        return;
      }
      const age = ageOn(dob, firstDeparture);
      if (age === null || age < 0 || passengerTypeFor(age) !== slots[i]) {
        setError(
          `Passenger ${i + 1}: the date of birth does not match ${PASSENGER_LABELS[slots[i]].toLowerCase()} on the departure date. Change the date or the passenger counts.`,
        );
        return;
      }
    }
    setError(null);
    setPhase("submitting");

    const baggage: ExtraBaggageInput[] = [];
    bags.forEach((row, passengerIndex) =>
      row.forEach((extraBags, legIndex) => {
        if (extraBags > 0 && slots[passengerIndex] !== "infant") {
          baggage.push({ passengerIndex, legIndex, extraBags });
        }
      }),
    );

    const chosenSeats = seats.flatMap((row, legIndex) =>
      Object.entries(row).flatMap(([passengerIndex, seat]) =>
        seat && slots[Number(passengerIndex)] !== "infant"
          ? [{ passengerIndex: Number(passengerIndex), legIndex, seat }]
          : [],
      ),
    );

    try {
      const booking = await apiFetch<FlightBooking>("/flight-bookings", {
        method: "POST",
        body: JSON.stringify({
          holdId: hold.id,
          passengers: people.map((p) => ({
            fullName: p.fullName.trim(),
            dateOfBirth: p.dateOfBirth,
            documentNumber: p.documentNumber.trim(),
          })),
          baggage,
          ...(chosenSeats.length > 0 && { seats: chosenSeats }),
        }),
      });
      router.replace(checkoutRoute(booking.id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && /expired|already used/i.test(err.message)) {
        // The hold expired, or it was already turned into a booking by an
        // earlier click. Asking for the hold again tells which.
        await reserve(false);
        return;
      }
      setPhase("held");
      setSeatReload((n) => n + 1);
      fail(err);
    }
  }

  function updatePerson(index: number, field: keyof PassengerInput, value: string) {
    setPeople((list) => list.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  }

  function updateBags(passengerIndex: number, legIndex: number, value: number) {
    setBags((rows) =>
      rows.map((row, i) =>
        i === passengerIndex ? row.map((n, j) => (j === legIndex ? value : n)) : row,
      ),
    );
  }

  const busy = phase === "holding" || phase === "submitting";
  const firstDeparture = legs[0].departureUtc;

  if (loggedOut) {
    return (
      <Notice kind="warning" title="Please log in to book">
        Your session has ended.{" "}
        <Link href={loginHref(returnTo)} className="font-medium underline">
          Log in
        </Link>{" "}
        and you will come back to this page.
      </Notice>
    );
  }

  if (!hold || expired) {
    return (
      <Card className="gap-4 p-5">
        {expired ? (
          <Notice kind="warning" title="Your reserved seats were released">
            The 10-minute hold ran out before the booking was finished. Reserve the seats again to
            continue; availability and prices may have changed.
          </Notice>
        ) : (
          <div className="grid gap-1">
            <h2 className="text-lg font-semibold">Reserve your seats</h2>
            <p className="text-sm text-muted-foreground">
              We hold {plural(counts.adults + counts.children, "seat")} for 10 minutes while you
              enter the passenger details. Infants travel on an adult&apos;s lap.
            </p>
          </div>
        )}
        {error && <Notice kind="error" title="The seats could not be reserved">{error}</Notice>}
        <div>
          <Button onClick={() => reserve(expired)} disabled={busy}>
            {phase === "holding" ? "Reserving…" : expired ? "Reserve again" : "Reserve seats"}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-6">
      <div
        role="timer"
        aria-live="off"
        className={
          secondsLeft <= 120
            ? "flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
            : "flex items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm"
        }
      >
        <Clock className="size-4 shrink-0" aria-hidden="true" />
        <span>
          Seats held for <strong className="tabular-nums">{formatCountdown(secondsLeft)}</strong>.
          Finish the details before the time runs out.
        </span>
      </div>

      <fieldset className="grid gap-4" disabled={busy}>
        <legend className="mb-2 text-lg font-semibold">Passengers</legend>
        <p className="-mt-2 text-sm text-muted-foreground">
          Enter names as they appear on the passport or ID. Passenger types are decided by age on
          the departure date.
        </p>
        {slots.map((type, index) => {
          const person = people[index];
          const age = person.dateOfBirth ? ageOn(person.dateOfBirth, firstDeparture) : null;
          const actual = age !== null && age >= 0 ? passengerTypeFor(age) : null;
          const id = `p${index}`;
          return (
            <Card key={index} className="gap-4 p-4">
              <p className="font-medium">
                Passenger {index + 1} · {PASSENGER_LABELS[type]}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor={`${id}-name`}>Full name</Label>
                  <Input
                    id={`${id}-name`}
                    autoComplete={index === 0 ? "name" : "off"}
                    required
                    maxLength={FULL_NAME_MAX}
                    value={person.fullName}
                    onChange={(e) => updatePerson(index, "fullName", e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-dob`}>Date of birth</Label>
                  <Input
                    id={`${id}-dob`}
                    type="date"
                    required
                    max={todayIso()}
                    value={person.dateOfBirth}
                    aria-describedby={actual && actual !== type ? `${id}-dob-hint` : undefined}
                    onChange={(e) => updatePerson(index, "dateOfBirth", e.target.value)}
                  />
                  {actual && actual !== type && (
                    <p id={`${id}-dob-hint`} className="text-xs text-amber-800">
                      On the departure date this passenger counts as{" "}
                      {PASSENGER_LABELS[actual].toLowerCase()}, but this place is for{" "}
                      {PASSENGER_LABELS[type].toLowerCase()}.
                    </p>
                  )}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`${id}-doc`}>Passport or ID number</Label>
                  <Input
                    id={`${id}-doc`}
                    required
                    autoComplete="off"
                    maxLength={DOCUMENT_MAX}
                    value={person.documentNumber}
                    onChange={(e) => updatePerson(index, "documentNumber", e.target.value)}
                  />
                </div>
              </div>

              {type === "infant" ? (
                <p className="text-sm text-muted-foreground">Infants have no baggage allowance.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {legs.map((leg, legIndex) => {
                    const selectId = `${id}-bags-${legIndex}`;
                    return (
                      <div key={leg.flightId} className="grid gap-1.5">
                        <Label htmlFor={selectId}>
                          Extra bags · {leg.label} ({leg.flightNumber})
                        </Label>
                        <select
                          id={selectId}
                          className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
                          value={bags[index][legIndex]}
                          onChange={(e) => updateBags(index, legIndex, Number(e.target.value))}
                          disabled={leg.maxExtraBags === 0}
                        >
                          {Array.from({ length: leg.maxExtraBags + 1 }, (_, n) => (
                            <option key={n} value={n}>
                              {n === 0
                                ? "No extra bags"
                                : `${plural(n, "bag")} · ${formatMoney(n * leg.extraBagPriceMinor, hold.currency)}`}
                            </option>
                          ))}
                        </select>
                        <p className="text-xs text-muted-foreground">
                          Included: {plural(leg.freeBags, "bag")} up to {leg.maxBagKg} kg each.
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          );
        })}
      </fieldset>

      <fieldset className="grid gap-4" disabled={busy}>
        <legend className="mb-2 text-lg font-semibold">Seats (optional)</legend>
        <p className="-mt-2 text-sm text-muted-foreground">
          Pick seats now, or leave them and choose later from the booking page.
        </p>
        {legs.map((leg, legIndex) => (
          <Card key={leg.flightId} className="gap-3 p-4">
            <p className="font-medium">
              {leg.label} · {leg.flightNumber}
            </p>
            <SeatSelector
              flightId={leg.flightId}
              cabinClass={leg.cabinClass}
              passengers={slots.flatMap((type, index) =>
                type === "infant" ? [] : [{ index, name: people[index].fullName.trim() }],
              )}
              value={seats[legIndex]}
              reloadKey={seatReload}
              onChange={(passengerIndex, seat) =>
                setSeats((rows) =>
                  rows.map((row, i) =>
                    i === legIndex
                      ? {
                          ...Object.fromEntries(
                            Object.entries(row).map(([k, v]) => [k, seat && v === seat ? null : v]),
                          ),
                          [passengerIndex]: seat,
                        }
                      : row,
                  ),
                )
              }
            />
          </Card>
        ))}
      </fieldset>

      <Card className="gap-3 p-4">
        <h2 className="text-lg font-semibold">Price</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt>Fare ({plural(counts.adults + counts.children + counts.infants, "passenger")})</dt>
          <dd className="text-right tabular-nums">{formatMoney(hold.fareTotalMinor, hold.currency)}</dd>
          <dt>Extra baggage</dt>
          <dd className="text-right tabular-nums">{formatMoney(baggageTotal, hold.currency)}</dd>
          <dt className="font-semibold">Total</dt>
          <dd className="text-right font-semibold tabular-nums">
            {formatMoney(hold.fareTotalMinor + baggageTotal, hold.currency)}
          </dd>
        </dl>
        <p className="text-xs text-muted-foreground">
          The final price is fixed when you continue. You review the baggage and cancellation
          policies and pay on the next page.
        </p>
      </Card>

      {error && <Notice kind="error" title="The booking could not be created">{error}</Notice>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {phase === "submitting" ? "Creating booking…" : "Continue to payment"}
        </Button>
      </div>
    </form>
  );
}
