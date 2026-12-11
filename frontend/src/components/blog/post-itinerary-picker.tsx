"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { PostItinerary } from "@/lib/blog/types";

type Mine = { _id: string; title: string; visibility: "public" | "private" };

const field = "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";
const button = "inline-flex h-9 items-center justify-center rounded-lg border bg-background px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";

export function PostItineraryPicker({ postId, current }: { postId: string; current: PostItinerary | null }) {
  const [attached, setAttached] = useState(current);
  const [options, setOptions] = useState<Mine[]>([]);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      const all: Mine[] = [];
      let page = 1, pages = 1;
      do {
        const res = await apiFetch<{ data: Mine[]; pagination: { totalPages: number } }>(`/itineraries?page=${page}&limit=10`);
        all.push(...res.data);
        pages = Math.min(res.pagination.totalPages, 10);
      } while (++page <= pages);
      if (active) setOptions(all.filter(i => i.visibility === "public"));
    })().catch(() => { if (active) setMessage("Could not load your itineraries."); });
    return () => { active = false; };
  }, []);

  async function save(itineraryId: string | null) {
    setBusy(true); setMessage("");
    try {
      const post = await apiFetch<{ itinerary?: PostItinerary | null }>(`/posts/${postId}/itinerary`, { method: "PATCH", body: JSON.stringify({ itineraryId }) });
      setAttached(post.itinerary ?? null);
      setPick("");
      setMessage(itineraryId ? "Itinerary attached." : "Itinerary removed.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not update the itinerary.");
    } finally { setBusy(false); }
  }

  return <section aria-labelledby="itinerary-heading" className="grid gap-3">
    <h2 id="itinerary-heading" className="text-lg font-semibold">Attached itinerary</h2>
    {attached ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      <span>{attached.title} · {attached.dayCount} {attached.dayCount === 1 ? "day" : "days"}</span>
      <button type="button" className={button} disabled={busy} onClick={() => void save(null)}>Remove itinerary</button>
    </div> : <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
      <label className="sr-only" htmlFor="post-itinerary">Public itinerary</label>
      <select id="post-itinerary" className={field} value={pick} onChange={e => setPick(e.target.value)}>
        <option value="">{options.length ? "Select one of your public itineraries" : "No public itineraries"}</option>
        {options.map(o => <option key={o._id} value={o._id}>{o.title}</option>)}
      </select>
      <button type="button" className={button} disabled={busy || !pick} onClick={() => void save(pick)}>Attach itinerary</button>
    </div>}
    <p role="status" className="text-sm text-muted-foreground">{message}</p>
  </section>;
}
