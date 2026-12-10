"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { Field, FormStatus, useAction } from "../moderator-dashboard/ui";

const FIELDS = ["airlineId", "flightNumber", "origin", "destination", "departureLocal", "arrivalLocal"];

export function CreateFlightForm({ airlineId }: { airlineId: string }) {
  const router = useRouter();
  const [v, setV] = useState({ flightNumber: "", origin: "", destination: "", departureLocal: "", arrivalLocal: "" });
  const { busy, errors, run, fail } = useAction(FIELDS);
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [key]: e.target.value });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    if (!/^[A-Za-z0-9]{2,3}\d{1,4}$/.test(v.flightNumber.trim())) fields.flightNumber = "Use a flight number like MS777.";
    if (!/^[A-Za-z]{3}$/.test(v.origin.trim())) fields.origin = "Enter a 3-letter IATA airport code.";
    if (!/^[A-Za-z]{3}$/.test(v.destination.trim())) fields.destination = "Enter a 3-letter IATA airport code.";
    else if (v.destination.trim().toUpperCase() === v.origin.trim().toUpperCase()) fields.destination = "Choose a different airport from the origin.";
    if (!v.departureLocal) fields.departureLocal = "Choose the departure time.";
    if (!v.arrivalLocal) fields.arrivalLocal = "Choose the arrival time.";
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
        <Field label="Departure airport (IATA)" htmlFor="fl-origin" error={errors.fields.origin}>
          <Input id="fl-origin" value={v.origin} maxLength={3} onChange={set("origin")} aria-invalid={!!errors.fields.origin} />
        </Field>
        <Field label="Arrival airport (IATA)" htmlFor="fl-dest" error={errors.fields.destination}>
          <Input id="fl-dest" value={v.destination} maxLength={3} onChange={set("destination")} aria-invalid={!!errors.fields.destination} />
        </Field>
        <Field label="Departure time (origin airport local time)" htmlFor="fl-dep" error={errors.fields.departureLocal}>
          <Input id="fl-dep" type="datetime-local" value={v.departureLocal} onChange={set("departureLocal")} aria-invalid={!!errors.fields.departureLocal} />
        </Field>
        <Field label="Arrival time (destination airport local time)" htmlFor="fl-arr" error={errors.fields.arrivalLocal}>
          <Input id="fl-arr" type="datetime-local" value={v.arrivalLocal} onChange={set("arrivalLocal")} aria-invalid={!!errors.fields.arrivalLocal} />
        </Field>
      </div>
      {errors.fields.airlineId && <p role="alert" className="text-sm text-destructive">{errors.fields.airlineId}</p>}
      <FormStatus errors={errors} />
      <Button type="submit" disabled={busy}>{busy ? "Creating..." : "Create flight"}</Button>
    </form>
  );
}
