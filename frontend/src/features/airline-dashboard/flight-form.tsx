"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import type { Airport } from "@/features/itineraries/provider-search-api";
import { Field, FormStatus, useAction } from "../moderator-dashboard/ui";

function sameZone(airports: Airport[], a: string, b: string) {
  const tz = (code: string) => airports.find((x) => x.iataCode === code.toUpperCase())?.timezone;
  return !!tz(a) && tz(a) === tz(b);
}

const SELECT = "mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm";
const FIELDS = ["airlineId", "flightNumber", "origin", "destination", "departureLocal", "arrivalLocal"];

export function CreateFlightForm({ airlineId, airports, airportError }: { airlineId: string; airports: Airport[]; airportError?: string }) {
  const router = useRouter();
  const [v, setV] = useState({ flightNumber: "", origin: "", destination: "", departureLocal: "", arrivalLocal: "" });
  const { busy, errors, run, fail } = useAction(FIELDS);
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [key]: e.target.value });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    if (!/^[A-Za-z0-9]{2,3}\d{1,4}$/.test(v.flightNumber.trim())) fields.flightNumber = "Use a flight number like MS777.";
    if (!v.origin) fields.origin = "Choose the departure airport.";
    if (!v.destination) fields.destination = "Choose the arrival airport.";
    else if (v.destination.trim().toUpperCase() === v.origin.trim().toUpperCase()) fields.destination = "Choose a different airport from the origin.";
    if (!v.departureLocal) fields.departureLocal = "Choose the departure time.";
    if (!v.arrivalLocal) fields.arrivalLocal = "Choose the arrival time.";
    else if (v.departureLocal && v.arrivalLocal <= v.departureLocal && sameZone(airports, v.origin, v.destination)) fields.arrivalLocal = "Arrival must be after departure.";
    if (v.departureLocal && !fields.departureLocal && new Date(v.departureLocal) < new Date(Date.now() - 864e5)) fields.departureLocal = "Departure cannot be in the past.";
    if (Object.keys(fields).length) return fail(fields);

    let createdId: string | null = null;
    const ok = await run(async () => {
      const created = await apiFetch<{ id: string }>("/flights", {
        method: "POST",
        body: JSON.stringify({
          airlineId,
          flightNumber: v.flightNumber.trim().toUpperCase(),
          origin: v.origin.trim().toUpperCase(),
          destination: v.destination.trim().toUpperCase(),
          departureLocal: v.departureLocal,
          arrivalLocal: v.arrivalLocal,
        }),
      });
      createdId = created.id;
    }, "Flight created.");
    if (ok && createdId) router.push(`/airline/flights/${createdId}`);
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-4" noValidate>
      <Field label="Flight number" htmlFor="fl-number" error={errors.fields.flightNumber}>
        <Input id="fl-number" value={v.flightNumber} onChange={set("flightNumber")} aria-invalid={!!errors.fields.flightNumber} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Departure airport" htmlFor="fl-origin" error={errors.fields.origin}>
          <select id="fl-origin" className={SELECT} value={v.origin} onChange={set("origin")} aria-invalid={!!errors.fields.origin}>
            <option value="">Choose airport</option>
            {airports.map((a) => <option key={a.id} value={a.iataCode}>{a.iataCode} - {a.city || a.name} ({a.name})</option>)}
          </select>
        </Field>
        <Field label="Arrival airport" htmlFor="fl-dest" error={errors.fields.destination}>
          <select id="fl-dest" className={SELECT} value={v.destination} onChange={set("destination")} aria-invalid={!!errors.fields.destination}>
            <option value="">Choose airport</option>
            {airports.map((a) => <option key={a.id} value={a.iataCode}>{a.iataCode} - {a.city || a.name} ({a.name})</option>)}
          </select>
        </Field>
        <Field label="Departure time (origin airport local time)" htmlFor="fl-dep" error={errors.fields.departureLocal}>
          <Input id="fl-dep" type="datetime-local" value={v.departureLocal} onChange={set("departureLocal")} aria-invalid={!!errors.fields.departureLocal} />
        </Field>
        <Field label="Arrival time (destination airport local time)" htmlFor="fl-arr" error={errors.fields.arrivalLocal}>
          <Input id="fl-arr" type="datetime-local" value={v.arrivalLocal} onChange={set("arrivalLocal")} aria-invalid={!!errors.fields.arrivalLocal} />
        </Field>
      </div>
      {airportError && <p role="alert" className="text-sm text-destructive">{airportError}</p>}
      {errors.fields.airlineId && <p role="alert" className="text-sm text-destructive">{errors.fields.airlineId}</p>}
      <FormStatus errors={errors} />
      <Button type="submit" disabled={busy}>{busy ? "Creating..." : "Create flight"}</Button>
    </form>
  );
}
