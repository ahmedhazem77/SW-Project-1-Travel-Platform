"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLE_LABELS, STATUS_LABELS } from "@/lib/format";

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function AccountFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const role = params.get("role") ?? "";
  const status = params.get("status") ?? "";
  const urlSearch = params.get("search") ?? "";
  const [search, setSearch] = useState(urlSearch);

  function update(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete("page"); // any filter change returns to page 1
    const qs = next.toString();
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    });
  }

  // Debounced search (about 400 ms).
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === urlSearch) return;
    const timer = setTimeout(() => update({ search: trimmed || undefined }), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const hasFilters = Boolean(role || status || urlSearch || search);

  function clear() {
    setSearch("");
    startTransition(() => router.replace(pathname));
  }

  return (
    <div
      className={`grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_12rem_auto] lg:items-end ${
        isPending ? "opacity-70" : ""
      }`}
    >
      <div className="space-y-2">
        <Label htmlFor="account-search">Search</Label>
        <Input
          id="account-search"
          type="search"
          placeholder="Name or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="account-role">Role</Label>
        <select
          id="account-role"
          className={SELECT_CLASS}
          value={role}
          onChange={(e) => update({ role: e.target.value || undefined })}
        >
          <option value="">All roles</option>
          {Object.entries(ROLE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="account-status">Status</Label>
        <select
          id="account-status"
          className={SELECT_CLASS}
          value={status}
          onChange={(e) => update({ status: e.target.value || undefined })}
        >
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <Button
        type="button"
        variant="outline"
        onClick={clear}
        disabled={!hasFilters}
      >
        Clear filters
      </Button>
    </div>
  );
}