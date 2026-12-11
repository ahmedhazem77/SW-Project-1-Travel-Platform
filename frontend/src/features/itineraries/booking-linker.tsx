"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { money } from "./budget-model";
import { formatTripDate } from "./planner-ui";
import type { Itinerary, LinkedBooking } from "./types";

type Mutate = (action: () => Promise<Itinerary>, message: string) => Promise<boolean>;
type Option = { kind: "flight" | "hotel"; bookingId: string; label: string };
type FlightRow = { id: string; bookingReference: string; status: string; legs: { origin: { iataCode: string }; destination: { iataCode: string } }[] };
type HotelRow = { id: string; reference?: string; status: string; terms: { hotelName: string }; checkIn: string; checkOut: string };

const button = "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const field = "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";

const bookingsPath = (id: string) => `/itineraries/${encodeURIComponent(id)}/bookings`;

const MAX_PAGES = 5;

async function pages<T>(fetchPage: (page: number) => Promise<{ rows: T[]; totalPages: number }>): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetchPage(page).catch(() => ({ rows: [] as T[], totalPages: 0 }));
    all.push(...res.rows);
    if (page >= res.totalPages) break;
  }
  return all;
}

async function loadOptions(): Promise<Option[]> {
  const [flights, hotels] = await Promise.all([
    pages<FlightRow>(async page => {
      const res = await apiFetch<{ items: FlightRow[]; meta: { totalPages: number } }>(`/flight-bookings?limit=10&page=${page}`);
      return { rows: res.items, totalPages: res.meta.totalPages };
    }),
    pages<HotelRow>(async page => {
      const res = await apiFetch<{ groups: Record<string, HotelRow[]>; total: number; limit: number }>(`/hotel-bookings?status=confirmed&limit=10&page=${page}`);
      return { rows: Object.values(res.groups).flat(), totalPages: Math.ceil(res.total / res.limit) };
    }),
  ]);
  const out: Option[] = [];
  for (const f of flights) {
    if (f.status !== "confirmed") continue;
    const route = f.legs.map(l => `${l.origin.iataCode}→${l.destination.iataCode}`).join(", ");
    out.push({ kind: "flight", bookingId: f.id, label: `Flight ${f.bookingReference} (${route})` });
  }
  for (const h of hotels) {
    if (h.status !== "confirmed") continue;
    out.push({ kind: "hotel", bookingId: h.id, label: `Hotel ${h.terms.hotelName}${h.reference ? ` ${h.reference}` : ""} (${h.checkIn.slice(0, 10)} to ${h.checkOut.slice(0, 10)})` });
  }
  return out;
}

export function BookingLinker({ itinerary, disabled, mutate }: { itinerary: Itinerary; disabled: boolean; mutate: Mutate }) {
  const [options, setOptions] = useState<Option[] | null>(null);
  const [pick, setPick] = useState("");
  const [dayId, setDayId] = useState("");
  const days = [...itinerary.days].sort((a, b) => a.order - b.order);
  useEffect(() => {
    let active = true;
    loadOptions().then(rows => { if (active) setOptions(rows); });
    return () => { active = false; };
  }, []);
  const linked = new Set((itinerary.linkedBookings ?? []).map(l => `${l.kind}:${l.bookingId}`));
  const free = (options ?? []).filter(o => !linked.has(`${o.kind}:${o.bookingId}`));
  const chosen = free.find(o => `${o.kind}:${o.bookingId}` === pick);
  const day = dayId || days[0]?._id || "";
  return <section id="trip-bookings" className="scroll-mt-8 space-y-3 rounded-2xl border bg-card p-4 shadow-sm sm:p-6 print:hidden" aria-label="Link bookings">
    <div><p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Your bookings</p><h3 className="mt-1 text-xl font-semibold">Link a booking to a day</h3><p className="mt-1 text-sm text-muted-foreground">Confirmed flights and hotels count towards the trip budget.</p></div>
    {!options && <p role="status" className="text-sm text-muted-foreground">Loading your bookings...</p>}
    {options && !free.length && <p className="text-sm text-muted-foreground">No confirmed bookings available to link.</p>}
    {!!free.length && !!days.length && <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={event => { event.preventDefault(); if (!chosen || !day) return; void mutate(() => apiFetch<Itinerary>(bookingsPath(itinerary._id), { method: "POST", body: JSON.stringify({ kind: chosen.kind, bookingId: chosen.bookingId, dayId: day }) }), "Booking linked.").then(ok => { if (ok) setPick(""); }); }}>
      <div className="space-y-1"><label htmlFor="link-booking" className="text-sm font-medium">Booking</label><select id="link-booking" className={field} value={pick} onChange={e => setPick(e.target.value)}><option value="">Select booking</option>{free.map(o => <option key={`${o.kind}:${o.bookingId}`} value={`${o.kind}:${o.bookingId}`}>{o.label}</option>)}</select></div>
      <div className="space-y-1"><label htmlFor="link-day" className="text-sm font-medium">Day</label><select id="link-day" className={field} value={day} onChange={e => setDayId(e.target.value)}>{days.map(d => <option key={d._id} value={d._id}>Day {d.order} ({formatTripDate(d.date)})</option>)}</select></div>
      <button type="submit" className={button} disabled={disabled || !chosen}>Link booking</button>
    </form>}
  </section>;
}

export function DayBookings({ itinerary, dayId, disabled, mutate }: { itinerary: Itinerary; dayId: string; disabled: boolean; mutate: Mutate }) {
  const rows: LinkedBooking[] = (itinerary.linkedBookings ?? []).filter(l => l.dayId === dayId);
  if (!rows.length) return null;
  return <ul className="space-y-2" aria-label="Linked bookings">{rows.map(l => <li key={l._id} data-testid="linked-booking" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-sm"><span className="min-w-0 break-words"><span className="font-medium">{l.kind === "flight" ? "✈" : "🏨"}</span> {l.label}</span><span className="flex items-center gap-2"><span className="font-medium tabular-nums">{money(l.amountMinor, l.currency)}</span><button type="button" className={`${button} h-8 text-destructive print:hidden`} disabled={disabled} onClick={() => { void mutate(() => apiFetch<Itinerary>(`${bookingsPath(itinerary._id)}/${encodeURIComponent(l._id)}`, { method: "DELETE" }), "Booking unlinked."); }}>Unlink</button></span></li>)}</ul>;
}
