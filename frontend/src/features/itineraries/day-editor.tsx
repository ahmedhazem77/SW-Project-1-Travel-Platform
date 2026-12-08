"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { addDay, updateDay, deleteDay, reorderDays } from "./day-api";
import { ActivityEditor } from "./activity-editor";
import { getReferenceList, type Country, type City } from "./reference";
import type { Itinerary, ItineraryDay } from "./types";

const button = "rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
const primary = "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";
const field = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";

type Draft = { id: string | null; cityId: string; notes: string };
type CityResult = { key: string; cities: City[]; error: boolean };

export function DayEditor({ itinerary }: { itinerary: Itinerary }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<CityResult | null>(null);
  const countryKey = JSON.stringify([...itinerary.countryIds].sort());
  const lookupKey = `${countryKey}:${retry}`;
  const busy = saving || refreshing;
  const days = [...itinerary.days].sort((a, b) => a.order - b.order);
  const cities = result?.key === lookupKey ? result.cities : [];
  const lookupError = result?.key === lookupKey && result.error;
  const loading = result?.key !== lookupKey;

  useEffect(() => {
    let active = true;
    const ids = new Set<string>(JSON.parse(countryKey));
    async function load() {
      try {
        const countries = await getReferenceList<Country>(apiFetch, "/countries");
        const selected = countries.filter(country => ids.has(country.id));
        if (selected.length !== ids.size) throw new Error("Country reference unavailable");
        const lists = await Promise.all(selected.map(country =>
          getReferenceList<City>(apiFetch, "/cities", { country: country.code })));
        const rows = lists.flat().filter(city => ids.has(city.country.id));
        const unique = [...new Map(rows.map(city => [city.id, city])).values()];
        unique.sort((a, b) => a.country.name.localeCompare(b.country.name) || a.name.localeCompare(b.name));
        if (active) setResult({ key: lookupKey, cities: unique, error: false });
      } catch {
        if (active) setResult({ key: lookupKey, cities: [], error: true });
      }
    }
    void load();
    return () => { active = false; };
  }, [countryKey, lookupKey]);

  const cityName = (id: string) => cities.find(city => city.id === id)?.name ?? "City name unavailable";
  const visibleCities = cities.filter(city => city.id === draft?.cityId ||
    `${city.name} ${city.country.name} ${city.code}`.toLowerCase().includes(query.trim().toLowerCase()));
  const groups: { cityId: string; days: ItineraryDay[] }[] = [];
  for (const day of days) {
    const previous = groups[groups.length - 1];
    if (previous?.cityId === day.cityId) previous.days.push(day);
    else groups.push({ cityId: day.cityId, days: [day] });
  }

  function open(day?: ItineraryDay) {
    setError(""); setNotice(""); setQuery("");
    setDraft(day ? { id: day._id, cityId: day.cityId, notes: day.notes ?? "" } : { id: null, cityId: "", notes: "" });
  }

  async function mutate(action: () => Promise<Itinerary>, message: string) {
    if (busy) return false;
    setSaving(true); setError(""); setNotice("");
    try {
      await action();
      setDraft(null);
      setNotice(message);
      startTransition(() => router.refresh());
      return true;
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "Your session expired. Sign in and try again." : err instanceof Error ? err.message : "Request failed. Try again.");
      return false;
    } finally { setSaving(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy || loading || lookupError) return;
    if (!cities.some(city => city.id === draft.cityId)) { setError("Choose an available city in your trip countries."); return; }
    if (!draft.id && days.length >= 60) { setError("An itinerary can contain at most 60 days."); return; }
    const input = { cityId: draft.cityId, notes: draft.notes.trim() };
    const dayId = draft.id;
    void mutate(() => dayId ? updateDay(itinerary._id, dayId, input) : addDay(itinerary._id, input), dayId ? "Day updated." : "Day added.");
  }

  function remove(day: ItineraryDay) {
    if (busy || draft || !window.confirm(`Delete day ${day.order}? Its activities, budget entries and assigned transport expenses will also be removed.`)) return;
    void mutate(() => deleteDay(itinerary._id, day._id), "Day deleted. Remaining days have been renumbered.");
  }

  function move(dayId: string, position: number) {
    if (busy || draft || !Number.isInteger(position) || position < 0 || position >= days.length) return;
    const ids = days.map(day => day._id);
    const index = ids.indexOf(dayId);
    if (index < 0 || position === index) return;
    ids.splice(index, 1); ids.splice(position, 0, dayId);
    void mutate(() => reorderDays(itinerary._id, ids), "Day moved. Dates and city groups have been updated.");
  }

  return <section className="space-y-5 rounded-xl border bg-card p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-semibold">Trip days</h2><p className="text-sm text-muted-foreground">{days.length} / 60 days. Dates follow the trip start date.</p></div>
      <button type="button" className={primary} disabled={busy || !!draft || days.length >= 60 || loading || lookupError || !cities.length} onClick={() => open()}>Add day</button>
    </div>
    {loading && <p role="status" className="text-sm text-muted-foreground">Loading cities...</p>}
    {lookupError && <p role="alert" className="text-sm text-destructive">Could not load city reference data. <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
    {!loading && !lookupError && !cities.length && <p className="text-sm text-muted-foreground">No cities are available for the selected trip countries.</p>}
    {error && <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm text-green-700 dark:text-green-400">{notice}</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground">Updating itinerary...</p>}
    {draft && <form onSubmit={submit} className="space-y-3 rounded-lg border bg-background p-4">
      <h3 className="font-semibold">{draft.id ? `Edit day ${days.find(day => day._id === draft.id)?.order ?? ""}` : `Add day ${days.length + 1}`}</h3>
      <div className="space-y-1"><label htmlFor="day-city-search" className="text-sm font-medium">Find a city</label><input id="day-city-search" className={field} value={query} onChange={event => setQuery(event.target.value)} placeholder="Search cities or countries" disabled={busy || loading} /></div>
      <div className="space-y-1"><label htmlFor="day-city" className="text-sm font-medium">City</label><select id="day-city" className={field} required value={draft.cityId} disabled={busy || loading || lookupError} onChange={event => setDraft({ ...draft, cityId: event.target.value })}>
        <option value="">Select a city</option>
        {draft.cityId && !cities.some(city => city.id === draft.cityId) && <option value={draft.cityId} disabled>Saved city unavailable</option>}
        {visibleCities.map(city => <option key={city.id} value={city.id}>{city.name}, {city.country.name}</option>)}
      </select></div>
      <div className="space-y-1"><label htmlFor="day-notes" className="text-sm font-medium">Notes (optional)</label><textarea id="day-notes" className={field} rows={3} value={draft.notes} disabled={busy} onChange={event => setDraft({ ...draft, notes: event.target.value })} /></div>
      <div className="flex gap-2"><button type="submit" className={primary} disabled={busy || loading || lookupError || !cities.some(city => city.id === draft.cityId)}>Save day</button><button type="button" className={button} disabled={busy} onClick={() => { setDraft(null); setError(""); }}>Cancel</button></div>
    </form>}
    {days.length === 0 && !draft && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No days yet. Add your first destination to start planning.</p>}
    {groups.map(group => <div key={group.days[0]._id} className="space-y-3">
      <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold"><span className="size-2 rounded-full bg-primary" aria-hidden="true" />{cityName(group.cityId)} <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">{group.days.length > 1 ? "Days" : "Day"} {group.days[0].order}{group.days.length > 1 ? `-${group.days[group.days.length - 1].order}` : ""}</span></h3>
      {group.days.map(day => <article key={day._id} className="space-y-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-semibold">Day {day.order} - {cityName(day.cityId)}</h4><p className="text-sm text-muted-foreground">{day.date?.slice(0, 10) ?? "Date unavailable"}</p></div><div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy || !!draft || loading || lookupError} onClick={() => open(day)}>Edit</button><button type="button" className={`${button} text-destructive`} disabled={busy || !!draft} onClick={() => remove(day)}>Delete</button></div></div>
        {day.notes && <p className="whitespace-pre-wrap text-sm">{day.notes}</p>}
        <p className="text-xs text-muted-foreground">{day.activities.length} {day.activities.length === 1 ? "activity" : "activities"} / {day.budgets.length} {day.budgets.length === 1 ? "budget entry" : "budget entries"}</p>
        <label className="flex items-center gap-2 text-sm">Move to position <select className="rounded-md border bg-background px-2 py-1" aria-label={`Move day ${day.order} to position`} value={day.order - 1} disabled={busy || !!draft || days.length < 2} onChange={event => move(day._id, Number(event.target.value))}>{days.map((_, index) => <option key={index} value={index}>{index + 1}</option>)}</select></label>
        <ActivityEditor itineraryId={itinerary._id} day={day} disabled={busy || !!draft} mutate={mutate} />
      </article>)}
    </div>)}
  </section>;
}
