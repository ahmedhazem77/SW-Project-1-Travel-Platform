"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hotelRoutes } from "@/lib/hotels/routes";
import { SORT_LABELS, SEARCH_SORTS, todayIn, validateStay } from "@/lib/hotels/rules";
import type { Place } from "@/lib/hotels/types";
import { PlacePicker } from "./place-picker";

export const fieldClass =
  "mt-1 block min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm aria-invalid:border-destructive";

export type SearchCriteria = {
  place: Place | null;
  checkIn: string;
  checkOut: string;
  guests: string;
  roomCount: string;
  minPrice: string;
  maxPrice: string;
  minRating: string;
  sort: string;
};

type Errors = Partial<Record<keyof SearchCriteria, string>>;

function validate(c: SearchCriteria): Errors {
  const errors: Errors = { ...validateStay(c.checkIn, c.checkOut, todayIn()) };
  if (!c.place) errors.place = "Choose a city or country from the list.";
  const guests = Number(c.guests);
  if (!/^\d+$/.test(c.guests) || guests < 1) errors.guests = "Enter at least 1 guest.";
  const rooms = Number(c.roomCount);
  if (!/^\d+$/.test(c.roomCount) || rooms < 1) errors.roomCount = "Enter at least 1 room.";
  const min = c.minPrice === "" ? null : Number(c.minPrice);
  const max = c.maxPrice === "" ? null : Number(c.maxPrice);
  if (min !== null && (!Number.isFinite(min) || min < 0)) errors.minPrice = "Enter 0 or more.";
  if (max !== null && (!Number.isFinite(max) || max < 0)) errors.maxPrice = "Enter 0 or more.";
  if (!errors.minPrice && !errors.maxPrice && min !== null && max !== null && min > max) {
    errors.maxPrice = "Maximum must be at least the minimum.";
  }
  return errors;
}

/** Search URL. Price inputs are in major units; the API takes minor units (x100). */
export function searchHref(c: SearchCriteria): string {
  const q = new URLSearchParams({
    ...(c.place ? { [c.place.kind === "city" ? "cityId" : "countryId"]: c.place.id, place: c.place.name } : {}),
    checkIn: c.checkIn,
    checkOut: c.checkOut,
    guests: c.guests,
    roomCount: c.roomCount,
  });
  if (c.minPrice) q.set("minPrice", c.minPrice);
  if (c.maxPrice) q.set("maxPrice", c.maxPrice);
  if (c.minRating) q.set("minRating", c.minRating);
  if (c.sort && c.sort !== "id") q.set("sort", c.sort);
  return `${hotelRoutes.search}?${q}`;
}

export function HotelSearchForm({ initial, searched }: { initial: SearchCriteria; searched: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>(() => (searched ? validate(initial) : {}));

  function set<K extends keyof SearchCriteria>(key: K, value: SearchCriteria[K]) {
    setDraft((old) => ({ ...old, [key]: value }));
    setErrors((old) => ({ ...old, [key]: undefined }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    startTransition(() => router.push(searchHref(draft)));
  }

  const msg = (key: keyof SearchCriteria) =>
    errors[key] ? (
      <span className="mt-1 block text-xs text-destructive" role="alert">
        {errors[key]}
      </span>
    ) : null;

  return (
    <form noValidate onSubmit={submit} className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="text-sm font-medium sm:col-span-2">
          <label htmlFor="hotel-place">Destination</label>
          <PlacePicker
            inputId="hotel-place"
            value={draft.place}
            onChange={(place) => set("place", place)}
            error={errors.place}
            inputClass={fieldClass}
          />
        </div>
        <label className="text-sm font-medium">
          Check-in
          <input type="date" className={fieldClass} value={draft.checkIn} min={todayIn()} aria-invalid={!!errors.checkIn} onChange={(e) => set("checkIn", e.target.value)} />
          {msg("checkIn")}
        </label>
        <label className="text-sm font-medium">
          Check-out
          <input type="date" className={fieldClass} value={draft.checkOut} min={draft.checkIn || todayIn()} aria-invalid={!!errors.checkOut} onChange={(e) => set("checkOut", e.target.value)} />
          {msg("checkOut")}
        </label>
        <label className="text-sm font-medium">
          Guests
          <input type="number" min={1} step={1} className={fieldClass} value={draft.guests} aria-invalid={!!errors.guests} onChange={(e) => set("guests", e.target.value)} />
          {msg("guests")}
        </label>
        <label className="text-sm font-medium">
          Rooms
          <input type="number" min={1} step={1} className={fieldClass} value={draft.roomCount} aria-invalid={!!errors.roomCount} onChange={(e) => set("roomCount", e.target.value)} />
          {msg("roomCount")}
        </label>
        <label className="text-sm font-medium">
          Min price per night
          <input type="number" min={0} step="0.01" className={fieldClass} value={draft.minPrice} aria-invalid={!!errors.minPrice} onChange={(e) => set("minPrice", e.target.value)} />
          {msg("minPrice")}
        </label>
        <label className="text-sm font-medium">
          Max price per night
          <input type="number" min={0} step="0.01" className={fieldClass} value={draft.maxPrice} aria-invalid={!!errors.maxPrice} onChange={(e) => set("maxPrice", e.target.value)} />
          {msg("maxPrice")}
        </label>
        <label className="text-sm font-medium">
          Minimum rating
          <select className={fieldClass} value={draft.minRating} onChange={(e) => set("minRating", e.target.value)}>
            <option value="">Any rating</option>
            {[5, 4.5, 4, 3, 2, 1].map((r) => (
              <option key={r} value={r}>
                {r}+ stars
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Sort by
          <select className={fieldClass} value={draft.sort} onChange={(e) => set("sort", e.target.value)}>
            {SEARCH_SORTS.map((s) => (
              <option key={s} value={s}>
                {SORT_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <p className="text-xs text-muted-foreground">
        Prices are per night in each hotel&apos;s currency. Rated filters hide hotels without ratings.
      </p>
      <Button type="submit" size="lg" disabled={pending}>
        <Search aria-hidden="true" />
        {pending ? "Searching…" : "Search hotels"}
      </Button>
    </form>
  );
}
