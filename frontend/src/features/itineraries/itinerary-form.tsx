"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch, ApiError } from "@/lib/api";
import { createItinerary, updateItinerary, deleteItinerary } from "./api";
import { getReferenceList, type Country } from "./reference";
import type { Itinerary, ItineraryVisibility } from "./types";

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm";
function errorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) return "Your session is missing or expired. Sign in and try again.";
  return error instanceof Error ? error.message : "Request failed. Try again.";
}

export function ItineraryForm({ itinerary }: { itinerary?: Itinerary }) {
  const router = useRouter();
  const [title,setTitle] = useState(itinerary?.title ?? "");
  const [startDate,setStartDate] = useState(itinerary?.startDate.slice(0,10) ?? "");
  const [visibility,setVisibility] = useState<ItineraryVisibility>(itinerary?.visibility ?? "private");
  const [countryIds,setCountryIds] = useState<string[]>(itinerary?.countryIds ?? []);
  const [countries,setCountries] = useState<Country[]>([]);
  const [status,setStatus] = useState<"loading"|"ready"|"error">("loading");
  const [query,setQuery] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [saved,setSaved] = useState(false);
  useEffect(() => {
    let active = true;
    getReferenceList<Country>(apiFetch,"/countries").then(data => {
      if (active) { setCountries(data); setStatus("ready"); }
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  },[]);
  const visibleCountries = countries.filter(c => countryIds.includes(c.id) || `${c.name} ${c.code}`.toLowerCase().includes(query.trim().toLowerCase()));
  const missingCountry = countryIds.some(id => !countries.some(c => c.id === id));
  function toggle(id: string) {
    setCountryIds(old => old.includes(id) ? old.filter(value => value !== id) : [...old,id]);
    setSaved(false);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSaved(false);
    if (busy) return;
    if (!title.trim() || title.trim().length > 100 || !startDate || !countryIds.length || missingCountry || status !== "ready") {
      setError("Enter a title, valid start date and at least one available country."); return;
    }
    setBusy(true);
    try {
      const input = { title: title.trim(), startDate, countryIds, visibility };
      if (itinerary) {
        await updateItinerary(itinerary._id,input);
        setSaved(true);
        router.refresh();
      } else {
        const created = await createItinerary(input);
        router.replace(`/itineraries/${encodeURIComponent(created._id)}`);
        router.refresh();
      }
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!itinerary || busy || !window.confirm(`Delete "${itinerary.title}"? This cannot be undone.`)) return;
    setBusy(true); setError("");
    try { await deleteItinerary(itinerary._id); router.replace("/itineraries"); router.refresh(); }
    catch (err) { setError(errorMessage(err)); setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-5 rounded-xl border bg-card p-5 sm:p-6">
    <div className="space-y-2"><label htmlFor="trip-title" className="text-sm font-medium">Title</label><input id="trip-title" className={field} required maxLength={100} value={title} onChange={e=>{setTitle(e.target.value);setSaved(false);}} placeholder="e.g. Exploring Egypt" /></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><label htmlFor="trip-date" className="text-sm font-medium">Start date</label><input id="trip-date" type="date" required className={field} value={startDate} onChange={e=>{setStartDate(e.target.value);setSaved(false);}} /></div>
      <div className="space-y-2"><label htmlFor="trip-visibility" className="text-sm font-medium">Visibility</label><select id="trip-visibility" className={field} value={visibility} onChange={e=>{setVisibility(e.target.value as ItineraryVisibility);setSaved(false);}}><option value="private">Private</option><option value="public">Public</option></select></div>
    </div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Countries ({countryIds.length} selected)</legend>
      <input aria-label="Search countries" className={field} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a country" />
      {status === "loading" && <p role="status" className="text-sm">Loading countries...</p>}
      {status === "error" && <p role="alert" className="text-sm text-destructive">Could not load countries. Refresh to retry.</p>}
      {status === "ready" && <div className="max-h-56 overflow-y-auto rounded-lg border p-2">
        {visibleCountries.length === 0 && <p className="p-2 text-sm text-muted-foreground">No matching countries.</p>}
        {visibleCountries.map(country=><label key={country.id} className="flex cursor-pointer items-center gap-3 rounded p-2 text-sm hover:bg-muted"><input type="checkbox" checked={countryIds.includes(country.id)} onChange={()=>toggle(country.id)} className="size-4 accent-primary" /> {country.name} ({country.code})</label>)}
      </div>}
      {status === "ready" && missingCountry && <div role="alert" className="text-sm text-destructive">Some saved countries are unavailable. <button type="button" className="underline" onClick={()=>setCountryIds(old=>old.filter(id=>countries.some(c=>c.id===id)))}>Remove unavailable selections</button></div>}
    </fieldset>
    {error && <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">{error}</p>}
    {saved && <p role="status" className="text-sm text-green-700">Itinerary saved.</p>}
    <div className="flex flex-wrap items-center gap-3">
      <button type="submit" disabled={busy || status !== "ready" || missingCountry || !countryIds.length} className="h-11 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground disabled:opacity-50">{busy ? "Working..." : itinerary ? "Save changes" : "Create itinerary"}</button>
      <Link href="/itineraries" className="rounded-lg border px-5 py-3 text-sm">Back to my itineraries</Link>
      {itinerary && <button type="button" onClick={remove} disabled={busy} className="ml-auto rounded-lg border border-destructive px-4 py-3 text-sm font-medium text-destructive disabled:opacity-50">Delete itinerary</button>}
    </div>
  </form>;
}