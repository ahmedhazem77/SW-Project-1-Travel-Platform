"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { EmptyState } from "../moderator-dashboard/states";
import { Field } from "../moderator-dashboard/ui";
import { fetchAllPages } from "./paged";
import type { Cell, Room } from "./types";

const STYLE: Record<Cell["state"], string> = {
  available: "bg-green-100 text-green-900",
  booked: "bg-blue-100 text-blue-900",
  held: "bg-amber-100 text-amber-900",
  blocked: "bg-muted text-muted-foreground",
};
const MAX_DAYS = 31;
const DAY = 86_400_000;

function nights(start: string, end: string) {
  return Math.round((Date.parse(end) - Date.parse(start)) / DAY);
}

export function CalendarView({ hotelId, rooms }: { hotelId: string; rooms: Room[] }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [cells, setCells] = useState<Cell[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(event: React.FormEvent) {
    event.preventDefault();
    if (!start || !end) return setError("Choose both dates.");
    const count = nights(start, end);
    if (count < 1) return setError("The end date must be after the start date.");
    if (count > MAX_DAYS) return setError(`Choose at most ${MAX_DAYS} nights at a time.`);
    setError(null);
    setLoading(true);
    try {
      setCells(await fetchAllPages<Cell>(`/hotels/${hotelId}/availability?checkIn=${start}&checkOut=${end}`));
    } catch (e) {
      setCells(null);
      setError(e instanceof ApiError ? e.message : "Could not load the calendar.");
    } finally {
      setLoading(false);
    }
  }

  const dates = cells ? [...new Set(cells.map((c) => c.localDate))].sort() : [];
  const lookup = new Map((cells ?? []).map((c) => [`${c.roomId}|${c.localDate}`, c]));

  return (
    <div className="space-y-6">
      <form onSubmit={load} className="grid gap-3 sm:grid-cols-3" noValidate>
        <Field label="From" htmlFor="c-start"><Input id="c-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Until (exclusive)" htmlFor="c-end"><Input id="c-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        <div className="flex items-end"><Button type="submit" disabled={loading}>{loading ? "Loading..." : "Show calendar"}</Button></div>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {loading && <Skeleton className="h-48 w-full" />}
      {cells && !loading && (dates.length === 0 ? (
        <EmptyState>No rooms to show for these dates.</EmptyState>
      ) : (
        <>
          <ul className="flex flex-wrap gap-3 text-xs">
            {(Object.keys(STYLE) as Cell["state"][]).map((s) => (
              <li key={s} className="flex items-center gap-1"><span className={`inline-block h-3 w-3 rounded ${STYLE[s].split(" ")[0]}`} />{s}</li>
            ))}
          </ul>
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 bg-background p-2 text-left">Room</th>
                  {dates.map((d) => <th key={d} scope="col" className="p-2 font-normal">{d.slice(5)}</th>)}
                </tr>
              </thead>
              <tbody>
                {rooms.map((room) => (
                  <tr key={room.id} className="border-t">
                    <th scope="row" className="sticky left-0 bg-background p-2 text-left font-medium">{room.roomNumber}</th>
                    {dates.map((d) => {
                      const cell = lookup.get(`${room.id}|${d}`);
                      return (
                        <td key={d} className={`p-2 text-center ${cell ? STYLE[cell.state] : ""}`} title={cell?.reference ? `Booking ${cell.reference}` : cell?.state}>
                          {cell ? (cell.reference ?? cell.state.slice(0, 1).toUpperCase()) : ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ))}
    </div>
  );
}
