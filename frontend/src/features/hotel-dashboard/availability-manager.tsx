"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { EmptyState } from "../moderator-dashboard/states";
import { ConfirmButton, Field, FormStatus, SELECT_CLASS, usePaged, useAction } from "../moderator-dashboard/ui";
import { fetchAllPages } from "./paged";
import type { Range } from "./types";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function AvailabilityManager({ hotelId, roomId }: { hotelId: string; roomId: string }) {
  const base = `/hotels/${hotelId}/rooms/${roomId}/availability`;
  const [ranges, setRanges] = useState<Range[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kind, setKind] = useState("bookable");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const { busy, errors, done, run, fail } = useAction(["kind", "start", "end"]);
  const { rows, pager } = usePaged((ranges ?? []).filter((r) => !r.removed));

  const load = useCallback(async () => {
    try {
      setRanges(await fetchAllPages<Range>(base));
      setLoadError(null);
    } catch {
      setLoadError("Could not load date ranges. Reload the page to try again.");
    }
  }, [base]);

  useEffect(() => {
    fetchAllPages<Range>(base).then(setRanges, () => setLoadError("Could not load date ranges. Reload the page to try again."));
  }, [base]);

  async function mutate(action: () => Promise<unknown>, message: string) {
    const ok = await run(action, message);
    if (ok) await load();
    return ok;
  }

  function add(event: React.FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    if (!DATE.test(start)) fields.start = "Choose a start date.";
    if (!DATE.test(end)) fields.end = "Choose an end date.";
    else if (DATE.test(start) && end <= start) fields.end = "The end date is exclusive and must be after the start date.";
    if (Object.keys(fields).length) return fail(fields);
    void mutate(() => apiFetch(base, { method: "POST", body: JSON.stringify({ kind, start, end }) }), "Range added.").then((ok) => {
      if (ok) {
        setStart("");
        setEnd("");
      }
    });
  }

  return (
    <div className="space-y-6">
      <form onSubmit={add} className="grid gap-3 sm:grid-cols-4" noValidate>
        <Field label="Type" htmlFor="a-kind" error={errors.fields.kind}>
          <select id="a-kind" className={SELECT_CLASS} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="bookable">Open for booking</option>
            <option value="blocked">Blocked</option>
          </select>
        </Field>
        <Field label="From (first night)" htmlFor="a-start" error={errors.fields.start}>
          <Input id="a-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={!!errors.fields.start} />
        </Field>
        <Field label="Until (exclusive)" htmlFor="a-end" error={errors.fields.end}>
          <Input id="a-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} aria-invalid={!!errors.fields.end} />
        </Field>
        <div className="flex items-end">
          <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Add range"}</Button>
        </div>
        <div className="sm:col-span-4"><FormStatus errors={errors} done={done} /></div>
      </form>

      {loadError && <p role="alert" className="text-sm text-destructive">{loadError}</p>}
      {!ranges && !loadError && <Skeleton className="h-24 w-full" />}
      {ranges && rows.length === 0 && <EmptyState>No date ranges yet. A room can only be booked on nights inside an open range.</EmptyState>}
      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
              <p className="text-sm">
                <Badge variant="outline" className="mr-2">{r.kind === "blocked" ? "Blocked" : "Open"}</Badge>
                {formatDate(r.start)} to {formatDate(r.end)} (exclusive)
              </p>
              <ConfirmButton
                label="Remove"
                title="Remove this range?"
                description="Existing reservations are not cancelled, but the nights stop being open or blocked."
                confirmLabel="Remove range"
                onConfirm={() => mutate(() => apiFetch(base, { method: "PATCH", body: JSON.stringify({ rangeId: r.id, remove: true }) }), "Range removed.")}
              />
            </li>
          ))}
        </ul>
      )}
      {pager}
    </div>
  );
}
