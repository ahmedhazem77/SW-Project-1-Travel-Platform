"use client";

import { PlannerIcon, formatTripDate } from "./planner-ui";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/api";
import { addDay, updateDay, deleteDay, reorderDays } from "./day-api";
import { ActivityEditor } from "./activity-editor";
import { BudgetEditor } from "./budget-editor";
import { TransportEditor } from "./transport-editor";
import { BookingLinker, DayBookings } from "./booking-linker";
import { ProviderSearch } from "./provider-search";
import { formatSubtotal, groupSubtotal, money, type BudgetSummary, type ConvertedBudget } from "./budget-model";
import { getReferenceList, type Country, type City } from "./reference";
import type { Itinerary, ItineraryDay } from "./types";

const button = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";
const primary = "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";
const field = "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";

type Draft = { id: string | null; cityId: string; notes: string };
type CityResult = { key: string; cities: City[]; error: boolean };

export function DayEditor({ itinerary, budgetSummary, converted }: { itinerary: Itinerary; budgetSummary: BudgetSummary | null; converted?: ConvertedBudget | null }) {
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

  return <section className="space-y-7" aria-label="Daily itinerary">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Your schedule</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight">Day-by-day plan</h2>
        <p className="mt-1 text-sm text-muted-foreground">{days.length} of 60 days planned. Dates follow your trip start date.</p>
      </div>
      <button type="button" className={primary} disabled={busy || !!draft || days.length >= 60 || loading || lookupError || !cities.length} onClick={() => open()}><PlannerIcon name="plus" /> Add day</button>
    </div>
    {loading && <p role="status" className="text-sm text-muted-foreground">Loading cities...</p>}
    {lookupError && <p role="alert" className="text-sm text-destructive">Could not load city reference data. <button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
    {!loading && !lookupError && !cities.length && <p className="text-sm text-muted-foreground">No cities are available for the selected trip countries. Check your trip settings.</p>}
    {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">{notice}</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground">Updating itinerary...</p>}
    {draft && <form onSubmit={submit} className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <h3 className="text-lg font-semibold">{draft.id ? `Edit day ${days.find(day => day._id === draft.id)?.order ?? ""}` : `Plan day ${days.length + 1}`}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><label htmlFor="day-city-search" className="text-sm font-medium">Find a city</label><input id="day-city-search" className={field} value={query} onChange={event => setQuery(event.target.value)} placeholder="Search cities or countries" disabled={busy || loading} /></div>
        <div className="space-y-1.5"><label htmlFor="day-city" className="text-sm font-medium">City</label><select id="day-city" className={field} required value={draft.cityId} disabled={busy || loading || lookupError} onChange={event => setDraft({ ...draft, cityId: event.target.value })}>
          <option value="">Select a city</option>
          {draft.cityId && !cities.some(city => city.id === draft.cityId) && <option value={draft.cityId} disabled>Saved city unavailable</option>}
          {visibleCities.map(city => <option key={city.id} value={city.id}>{city.name}, {city.country.name}</option>)}
        </select></div>
      </div>
      <div className="space-y-1.5"><label htmlFor="day-notes" className="text-sm font-medium">Notes (optional)</label><textarea id="day-notes" className={field} rows={3} placeholder="What would you like to do?" value={draft.notes} disabled={busy} onChange={event => setDraft({ ...draft, notes: event.target.value })} /></div>
      <div className="flex flex-wrap justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={() => { setDraft(null); setError(""); }}>Cancel</button><button type="submit" className={primary} disabled={busy || loading || lookupError || !cities.some(city => city.id === draft.cityId)}>Save day</button></div>
    </form>}
    {days.length === 0 && !draft && <div className="rounded-2xl border border-dashed px-6 py-12 text-center"><PlannerIcon name="calendar" className="mx-auto mb-3 size-8 text-muted-foreground"/><h3 className="font-semibold">Your adventure starts here</h3><p className="mt-1 text-sm text-muted-foreground">Add your first destination to start planning.</p></div>}
    <TransportEditor itinerary={itinerary} disabled={busy || !!draft} mutate={mutate} />
    <BookingLinker itinerary={itinerary} disabled={busy || !!draft} mutate={mutate} />
    <ProviderSearch itinerary={itinerary} cities={cities} />
    {groups.map(group => <div key={group.days[0]._id} className="relative space-y-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><PlannerIcon name="pin" className="size-5"/></span>
        <div className="min-w-0"><h3 className="break-words text-lg font-semibold">{cityName(group.cityId)}</h3><p className="text-xs text-muted-foreground">{cities.find(city => city.id === group.cityId)?.country.name ?? ""} · {group.days.length} {group.days.length === 1 ? "day" : "days"}</p><p className="mt-1 text-xs font-medium">Group subtotal: {converted ? money(converted.days.filter(d => group.days.some(day => day._id === d.dayId)).reduce((n, d) => n + d.totalMinor, 0), converted.targetCurrency) : budgetSummary ? groupSubtotal(budgetSummary, group.days.map(day => day._id)) : "Unavailable"}</p></div>
        <span className="ml-auto shrink-0 rounded-full bg-muted px-3 py-1 text-xs font-medium">{group.days.length > 1 ? "Days" : "Day"} {group.days[0].order}{group.days.length > 1 ? `-${group.days[group.days.length - 1].order}` : ""}</span>
      </div>
      <div className="ml-4 space-y-5 border-l-2 border-border pl-5 sm:ml-5 sm:pl-7">
        {group.days.map(day => <article key={day._id} className="relative rounded-2xl border bg-card shadow-sm">
          <span aria-hidden="true" className="absolute -left-[27px] top-6 size-3 rounded-full border-2 border-background bg-primary sm:-left-[35px]" />
          <div className="flex flex-wrap items-start justify-between gap-3 border-b bg-muted/25 px-4 py-4 sm:rounded-t-2xl sm:px-5">
            <div className="min-w-0"><h4 className="text-base font-semibold">Day {day.order}</h4><p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><PlannerIcon name="calendar" />{formatTripDate(day.date)}</p></div>
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Move to<select className="h-9 rounded-lg border bg-background px-2 text-sm text-foreground" aria-label={`Move day ${day.order} to position`} value={day.order - 1} disabled={busy || !!draft || days.length < 2} onChange={event => move(day._id, Number(event.target.value))}>{days.map((_, index) => <option key={index} value={index}>{index + 1}</option>)}</select></label>
              <button type="button" className={button} title="Edit day" aria-label={`Edit day ${day.order}`} disabled={busy || !!draft || loading || lookupError} onClick={() => open(day)}><PlannerIcon name="edit" /></button>
              <button type="button" className={`${button} text-destructive`} title="Delete day" aria-label={`Delete day ${day.order}`} disabled={busy || !!draft} onClick={() => remove(day)}><PlannerIcon name="trash" /></button>
            </div>
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            {day.notes && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{day.notes}</p>}
            <p className="text-xs text-muted-foreground">{day.activities.length} {day.activities.length === 1 ? "activity" : "activities"} <span aria-hidden="true">/</span> {day.budgets.length} {day.budgets.length === 1 ? "budget entry" : "budget entries"}</p>
            <p className="rounded-lg bg-muted/40 px-3 py-2 text-sm font-medium">Day total: {converted?.days.find(row => row.dayId === day._id) ? money(converted.days.find(row => row.dayId === day._id)!.totalMinor, converted.targetCurrency) : budgetSummary ? formatSubtotal(budgetSummary.days.find(row => row.dayId === day._id)?.currencies ?? []) : "Unavailable"}</p>
            <DayBookings itinerary={itinerary} dayId={day._id} disabled={busy || !!draft} mutate={mutate} />
            <ActivityEditor itineraryId={itinerary._id} day={day} disabled={busy || !!draft} mutate={mutate} />
            <BudgetEditor itineraryId={itinerary._id} day={day} disabled={busy || !!draft} mutate={mutate} />
          </div>
        </article>)}
      </div>
    </div>)}
  </section>;
}
