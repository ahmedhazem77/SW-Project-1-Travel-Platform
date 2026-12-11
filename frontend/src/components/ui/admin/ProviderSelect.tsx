"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";

export type ProviderOption = { id: string; name: string; active: boolean };

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** Searchable hotel/airline picker backed by GET /admin/providers/:type. */
export function ProviderSelect({
  id,
  type,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string;
  type: "hotel" | "airline";
  value: string;
  onChange: (id: string, name: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<ProviderOption[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
        setOptions(await apiFetch<ProviderOption[]>(`/admin/providers/${type}${query}`, { signal: controller.signal }));
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [type, q]);

  return (
    <div className="space-y-2">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={`Search ${type}s by name`}
        aria-label={`Search ${type}s`}
        autoComplete="off"
      />
      <select
        id={id}
        className={SELECT_CLASS}
        value={value}
        onChange={(e) => onChange(e.target.value, options.find((o) => o.id === e.target.value)?.name ?? "")}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
      >
        <option value="">Select {/^[aeiou]/i.test(type) ? "an" : "a"} {type}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
            {o.active ? "" : " (inactive)"}
          </option>
        ))}
      </select>
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          Could not load the list.
        </p>
      )}
    </div>
  );
}
