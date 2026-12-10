"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { fromMinor, toMinor } from "../moderator-dashboard/errors";
import { Field, FormStatus, useAction } from "../moderator-dashboard/ui";
import { CURRENCY, type Airline } from "./types";

export function BaggagePolicyForm({ airline }: { airline: Airline }) {
  const [price, setPrice] = useState(fromMinor(airline.baggagePolicy.extraBagPriceMinor));
  const [max, setMax] = useState(String(airline.baggagePolicy.maxExtraBags));
  const { busy, errors, done, run, fail } = useAction(["extraBagPriceMinor", "maxExtraBags"]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const minor = toMinor(price);
    const fields: Record<string, string> = {};
    if (minor === null || minor < 1) fields.extraBagPriceMinor = `Enter a price above 0 in ${CURRENCY}, e.g. 25.00.`;
    if (!/^\d+$/.test(max) || Number(max) > 20) fields.maxExtraBags = "Enter a whole number from 0 to 20.";
    if (Object.keys(fields).length) return fail(fields);
    void run(
      () =>
        apiFetch(`/airlines/${airline.id}/baggage-policy`, {
          method: "PUT",
          body: JSON.stringify({ extraBagPriceMinor: minor, maxExtraBags: Number(max) }),
        }),
      "Baggage policy saved.",
    );
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-4" noValidate>
      <Field label={`Price per extra bag (${CURRENCY})`} htmlFor="bag-price" error={errors.fields.extraBagPriceMinor}>
        <Input id="bag-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={!!errors.fields.extraBagPriceMinor} />
      </Field>
      <Field label="Max extra bags per passenger" htmlFor="bag-max" error={errors.fields.maxExtraBags} hint="Every extra bag has the same weight limit as the cabin's free bags.">
        <Input id="bag-max" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} aria-invalid={!!errors.fields.maxExtraBags} />
      </Field>
      <FormStatus errors={errors} done={done} />
      <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save baggage policy"}</Button>
    </form>
  );
}

interface Row { days: string; percent: string }

export function CancellationPolicyForm({ airline }: { airline: Airline }) {
  const [rows, setRows] = useState<Row[]>(
    airline.cancellationPolicy.tiers.map((t) => ({ days: String(t.daysBeforeDeparture), percent: String(t.refundPercent) })),
  );
  const { busy, errors, done, run, fail } = useAction(["tiers"]);

  function update(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const tiers = rows.map((r) => ({ daysBeforeDeparture: Number(r.days), refundPercent: Number(r.percent) }));
    if (rows.length === 0) return fail({ tiers: "Add at least one tier." });
    if (rows.some((r) => !/^\d+$/.test(r.days) || !/^\d+$/.test(r.percent) || Number(r.percent) > 100)) {
      return fail({ tiers: "Days must be whole numbers 0 or more and refund a whole number from 0 to 100." });
    }
    if (new Set(tiers.map((t) => t.daysBeforeDeparture)).size !== tiers.length) {
      return fail({ tiers: "Each days-before-departure threshold must be unique." });
    }
    void run(
      () => apiFetch(`/airlines/${airline.id}/cancellation-policy`, { method: "PUT", body: JSON.stringify({ tiers }) }),
      "Cancellation policy saved.",
    );
  }

  return (
    <form onSubmit={submit} className="max-w-xl space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">
        A passenger who cancels at least N days before departure gets the matching refund. The largest matching threshold applies.
      </p>
      <ul className="space-y-2">
        {rows.map((row, i) => (
          <li key={i} className="flex flex-wrap items-end gap-2">
            <Field label="Days before departure" htmlFor={`tier-days-${i}`}>
              <Input id={`tier-days-${i}`} inputMode="numeric" className="w-36" value={row.days} onChange={(e) => update(i, { days: e.target.value })} />
            </Field>
            <Field label="Refund %" htmlFor={`tier-pct-${i}`}>
              <Input id={`tier-pct-${i}`} inputMode="numeric" className="w-28" value={row.percent} onChange={(e) => update(i, { percent: e.target.value })} />
            </Field>
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((c) => c.filter((_, j) => j !== i))} aria-label={`Remove tier ${i + 1}`}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No tiers yet.</p>}
      {errors.fields.tiers && <p role="alert" className="text-sm text-destructive">{errors.fields.tiers}</p>}
      <FormStatus errors={errors} done={done} />
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={() => setRows((c) => [...c, { days: "", percent: "" }])}>Add tier</Button>
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save cancellation policy"}</Button>
      </div>
    </form>
  );
}
