"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { fromMinor, toMinor } from "../moderator-dashboard/errors";
import { Field, FormStatus, SELECT_CLASS, useAction } from "../moderator-dashboard/ui";
import { CABIN_CLASSES, CURRENCY, cabinLabel, type Cabin, type Flight } from "./types";

export function FlightTimesForm({ flight }: { flight: Flight }) {
  const [dep, setDep] = useState(flight.departureLocal.slice(0, 16));
  const [arr, setArr] = useState(flight.arrivalLocal.slice(0, 16));
  const { busy, errors, done, run, fail } = useAction(["departureLocal", "arrivalLocal"]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!dep || !arr) return fail({ departureLocal: dep ? "" : "Choose the departure time.", arrivalLocal: arr ? "" : "Choose the arrival time." });
    void run(
      () => apiFetch(`/flights/${flight.id}`, { method: "PATCH", body: JSON.stringify({ departureLocal: dep, arrivalLocal: arr }) }),
      "Times saved. Passengers with confirmed bookings are notified.",
    );
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Departure (${flight.origin.iataCode} local, ${flight.origin.timezone})`} htmlFor="ft-dep" error={errors.fields.departureLocal}>
          <Input id="ft-dep" type="datetime-local" value={dep} onChange={(e) => setDep(e.target.value)} aria-invalid={!!errors.fields.departureLocal} />
        </Field>
        <Field label={`Arrival (${flight.destination.iataCode} local, ${flight.destination.timezone})`} htmlFor="ft-arr" error={errors.fields.arrivalLocal}>
          <Input id="ft-arr" type="datetime-local" value={arr} onChange={(e) => setArr(e.target.value)} aria-invalid={!!errors.fields.arrivalLocal} />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">Airports cannot be changed after creation.</p>
      <FormStatus errors={errors} done={done} />
      <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save times"}</Button>
    </form>
  );
}

const CABIN_FIELDS = ["cabinClass", "seats", "priceMinor", "freeBags", "maxBagKg"];

function CabinForm({ flightId, cabin, taken, onDone }: { flightId: string; cabin?: Cabin; taken: string[]; onDone?: () => void }) {
  const [cabinClass, setCabinClass] = useState<string>(cabin?.cabinClass ?? CABIN_CLASSES.find((c) => !taken.includes(c)) ?? "economy");
  const [seats, setSeats] = useState(cabin ? String(cabin.totalSeats) : "");
  const [price, setPrice] = useState(cabin ? fromMinor(cabin.priceMinor) : "");
  const [freeBags, setFreeBags] = useState(cabin ? String(cabin.freeBags) : "1");
  const [maxBagKg, setMaxBagKg] = useState(cabin ? String(cabin.maxBagKg) : "23");
  const { busy, errors, done, run, fail } = useAction(CABIN_FIELDS);
  const id = cabin?.id ?? "new";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const minor = toMinor(price);
    const fields: Record<string, string> = {};
    if (!/^\d+$/.test(seats) || Number(seats) < 1) fields.seats = "Enter at least 1 seat.";
    if (minor === null || minor < 1) fields.priceMinor = `Enter a price above 0 in ${CURRENCY}.`;
    if (!/^\d+$/.test(freeBags)) fields.freeBags = "Enter 0 or more bags.";
    if (!/^\d+$/.test(maxBagKg) || Number(maxBagKg) < 1) fields.maxBagKg = "Enter at least 1 kg.";
    if (Object.keys(fields).length) return fail(fields);
    const body = { seats: Number(seats), priceMinor: minor, freeBags: Number(freeBags), maxBagKg: Number(maxBagKg) };
    const ok = await run(
      () =>
        cabin
          ? apiFetch(`/flights/${flightId}/cabins/${cabin.id}`, { method: "PATCH", body: JSON.stringify(body) })
          : apiFetch(`/flights/${flightId}/cabins`, { method: "POST", body: JSON.stringify({ cabinClass, ...body }) }),
      cabin ? "Cabin saved." : "Cabin added.",
    );
    if (ok && !cabin) {
      setSeats("");
      setPrice("");
    }
    if (ok) onDone?.();
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border p-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-5">
        <Field label="Cabin" htmlFor={`cb-class-${id}`} error={errors.fields.cabinClass}>
          <select id={`cb-class-${id}`} className={SELECT_CLASS} value={cabinClass} disabled={!!cabin} onChange={(e) => setCabinClass(e.target.value)}>
            {CABIN_CLASSES.map((c) => (
              <option key={c} value={c} disabled={taken.includes(c) && c !== cabin?.cabinClass}>{cabinLabel(c)}</option>
            ))}
          </select>
        </Field>
        <Field label="Seats" htmlFor={`cb-seats-${id}`} error={errors.fields.seats}>
          <Input id={`cb-seats-${id}`} inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value)} aria-invalid={!!errors.fields.seats} />
        </Field>
        <Field label={`Price (${CURRENCY})`} htmlFor={`cb-price-${id}`} error={errors.fields.priceMinor}>
          <Input id={`cb-price-${id}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={!!errors.fields.priceMinor} />
        </Field>
        <Field label="Free bags" htmlFor={`cb-free-${id}`} error={errors.fields.freeBags}>
          <Input id={`cb-free-${id}`} inputMode="numeric" value={freeBags} onChange={(e) => setFreeBags(e.target.value)} aria-invalid={!!errors.fields.freeBags} />
        </Field>
        <Field label="Max kg per bag" htmlFor={`cb-kg-${id}`} error={errors.fields.maxBagKg}>
          <Input id={`cb-kg-${id}`} inputMode="numeric" value={maxBagKg} onChange={(e) => setMaxBagKg(e.target.value)} aria-invalid={!!errors.fields.maxBagKg} />
        </Field>
      </div>
      <FormStatus errors={errors} done={done} />
      <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving..." : cabin ? "Save cabin" : "Add cabin"}</Button>
    </form>
  );
}

export function CabinsManager({ flight, editable }: { flight: Flight; editable: boolean }) {
  const taken = flight.cabins.map((c) => c.cabinClass);
  return (
    <div className="space-y-4">
      {flight.cabins.length === 0 && (
        <p className="rounded-md border p-6 text-center text-muted-foreground">No cabins yet. Add at least one so travelers can book this flight.</p>
      )}
      {flight.cabins.map((cabin) => (
        <section key={cabin.id} className="space-y-2">
          <h3 className="font-medium">
            {cabinLabel(cabin.cabinClass)}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              {cabin.availableSeats} free · {cabin.heldSeats} held · {cabin.bookedSeats} booked of {cabin.totalSeats}
            </span>
          </h3>
          {editable ? (
            <CabinForm flightId={flight.id} cabin={cabin} taken={taken} />
          ) : (
            <p className="text-sm text-muted-foreground">
              {fromMinor(cabin.priceMinor)} {CURRENCY} · {cabin.freeBags} free bags · {cabin.maxBagKg} kg
            </p>
          )}
        </section>
      ))}
      {editable && taken.length < CABIN_CLASSES.length && (
        <section className="space-y-2">
          <h3 className="font-medium">Add a cabin</h3>
          <CabinForm key={taken.join()} flightId={flight.id} taken={taken} />
        </section>
      )}
    </div>
  );
}
