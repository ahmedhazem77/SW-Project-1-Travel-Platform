"use client";

import { useEffect, useId, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { Paginated, Place } from "@/lib/hotels/types";

type Named = { id: string; name: string; country?: { name: string } };

/** Autocomplete over the reference cities and countries (HTL-11: "city or country"). */
export function PlacePicker({
  value,
  onChange,
  error,
  inputClass,
  inputId,
}: {
  value: Place | null;
  onChange: (place: Place | null) => void;
  error?: string;
  inputClass: string;
  inputId: string;
}) {
  const id = useId();
  const [text, setText] = useState(value?.name ?? "");
  const [options, setOptions] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const q = text.trim();
    if (!open || q.length < 2 || value?.name === text) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setFailed(false);
      try {
        const [cities, countries] = await Promise.all([
          apiFetch<Paginated<Named>>(`/cities?q=${encodeURIComponent(q)}&limit=5`, { signal: controller.signal }),
          apiFetch<Paginated<Named>>(`/countries?q=${encodeURIComponent(q)}&limit=3`, { signal: controller.signal }),
        ]);
        setOptions([
          ...cities.data.map((c): Place => ({ kind: "city", id: c.id, name: c.name, detail: c.country?.name ?? "City" })),
          ...countries.data.map((c): Place => ({ kind: "country", id: c.id, name: c.name, detail: "Country" })),
        ]);
      } catch {
        if (!controller.signal.aborted) {
          setOptions([]);
          setFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [text, open, value]);

  return (
    <div className="relative">
      <input
        id={inputId}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        autoComplete="off"
        placeholder="City or country"
        className={inputClass}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          if (value) onChange(null);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
      />
      {open && text.trim().length >= 2 && !value && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-popover p-1 text-sm shadow-md"
        >
          {loading && <li className="px-3 py-2 text-muted-foreground">Searching…</li>}
          {failed && <li className="px-3 py-2 text-destructive">Places could not be loaded.</li>}
          {!loading && !failed && options.length === 0 && (
            <li className="px-3 py-2 text-muted-foreground">No matching place.</li>
          )}
          {options.map((place) => (
            <li
              key={`${place.kind}-${place.id}`}
              role="option"
              aria-selected={false}
              tabIndex={-1}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted"
              onMouseDown={(e) => {
                e.preventDefault();
                setText(place.name);
                setOpen(false);
                onChange(place);
              }}
            >
              <span>{place.name}</span>
              <span className="text-xs text-muted-foreground">{place.detail}</span>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <span id={`${id}-error`} role="alert" className="mt-1 block text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
