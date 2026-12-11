"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";

export type FavouriteType = "hotel" | "itinerary";
type Ids = Record<FavouriteType, string[]>;

export function FavouriteButton({
  type,
  id,
  label,
}: {
  type: FavouriteType;
  id: string;
  label: string;
}) {
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    // Plain fetch: anonymous visitors get a 401 that must not trigger apiFetch's login redirect.
    fetch("/api/favourites/ids", { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<Ids>) : null))
      .then((ids) => ids && !cancelled && setSaved(ids[type]?.includes(id) ?? false))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [type, id]);

  async function toggle() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch(`/favourites/${type}/${id}`, { method: saved ? "DELETE" : "PUT" });
      setSaved(!saved);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign(
          `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
        );
        return;
      }
      setError(err instanceof ApiError ? err.message : "Could not update favourites.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${label} from favourites` : `Save ${label} to favourites`}
        data-testid={`fav-${type}-${id}`}
        className="inline-flex size-9 items-center justify-center rounded-full border bg-background hover:bg-muted disabled:opacity-60"
      >
        <Heart
          className={`size-4 ${saved ? "fill-red-500 text-red-500" : "text-muted-foreground"}`}
          aria-hidden="true"
        />
      </button>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </span>
  );
}
