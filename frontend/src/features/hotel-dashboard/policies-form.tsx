"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { Field, FormStatus, useAction } from "../moderator-dashboard/ui";
import type { Hotel } from "./types";

interface Row { days: string; percent: string }

export function HotelPoliciesForm({ hotel }: { hotel: Hotel }) {
  const [checkIn, setCheckIn] = useState(hotel.checkInTime);
  const [checkOut, setCheckOut] = useState(hotel.checkOutTime);
  const [rows, setRows] = useState<Row[]>(hotel.tiers.map((t) => ({ days: String(t.daysBefore), percent: String(t.refundPercent) })));
  const { busy, errors, done, run, fail } = useAction(["checkInTime", "checkOutTime", "tiers"]);

  const update = (i: number, patch: Partial<Row>) =>
    setRows((c) => c.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(checkIn)) fields.checkInTime = "Use 24-hour HH:mm, e.g. 14:00.";
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(checkOut)) fields.checkOutTime = "Use 24-hour HH:mm, e.g. 11:00.";
    if (rows.some((r) => !/^\d+$/.test(r.days) || !/^\d+$/.test(r.percent) || Number(r.percent) > 100)) {
      fields.tiers = "Days must be whole numbers 0 or more and refund a whole number from 0 to 100.";
    } else if (new Set(rows.map((r) => Number(r.days))).size !== rows.length) {
      fields.tiers = "Each days-before-check-in threshold must be unique.";
    }
    if (Object.keys(fields).length) return fail(fields);
    void run(
      () =>
        apiFetch(`/hotels/${hotel.id}/policies`, {
          method: "PUT",
          body: JSON.stringify({
            checkInTime: checkIn,
            checkOutTime: checkOut,
            tiers: rows.map((r) => ({ daysBefore: Number(r.days), refundPercent: Number(r.percent) })),
          }),
        }),
      "Policies saved. New bookings use them; existing bookings keep the terms they bought.",
    );
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Check-in time (${hotel.timeZone})`} htmlFor="p-in" error={errors.fields.checkInTime}>
          <Input id="p-in" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} placeholder="14:00" aria-invalid={!!errors.fields.checkInTime} />
        </Field>
        <Field label={`Check-out time (${hotel.timeZone})`} htmlFor="p-out" error={errors.fields.checkOutTime}>
          <Input id="p-out" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} placeholder="11:00" aria-invalid={!!errors.fields.checkOutTime} />
        </Field>
      </div>
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Cancellation refunds</h2>
        <p className="text-sm text-muted-foreground">A guest who cancels at least N days before check-in gets the matching refund.</p>
        <ul className="space-y-2">
          {rows.map((row, i) => (
            <li key={i} className="flex flex-wrap items-end gap-2">
              <Field label="Days before check-in" htmlFor={`t-d-${i}`}>
                <Input id={`t-d-${i}`} inputMode="numeric" className="w-36" value={row.days} onChange={(e) => update(i, { days: e.target.value })} />
              </Field>
              <Field label="Refund %" htmlFor={`t-p-${i}`}>
                <Input id={`t-p-${i}`} inputMode="numeric" className="w-28" value={row.percent} onChange={(e) => update(i, { percent: e.target.value })} />
              </Field>
              <Button type="button" variant="outline" size="sm" aria-label={`Remove tier ${i + 1}`} onClick={() => setRows((c) => c.filter((_, j) => j !== i))}>Remove</Button>
            </li>
          ))}
        </ul>
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No tiers: cancellations are not refunded.</p>}
        {errors.fields.tiers && <p role="alert" className="text-sm text-destructive">{errors.fields.tiers}</p>}
        <Button type="button" variant="outline" onClick={() => setRows((c) => [...c, { days: "", percent: "" }])}>Add tier</Button>
      </section>
      <FormStatus errors={errors} done={done} />
      <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save policies"}</Button>
    </form>
  );
}
