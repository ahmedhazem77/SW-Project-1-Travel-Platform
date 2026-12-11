"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { PlannerIcon, formatTripDate } from "./planner-ui";
import { currencies, digits, money, toMinor } from "./budget-model";
import { getReferenceList, type City } from "./reference";
import { addTransport, updateTransport, deleteTransport, type TransportEntry } from "./transport-api";
import type { Itinerary } from "./types";

type Draft = { id: string | null; dayId: string; fromCityId: string; toCityId: string; mode: string; description: string; amount: string; currency: string };
type Props = { itinerary: Itinerary; disabled: boolean; mutate: (action: () => Promise<Itinerary>, message: string) => Promise<boolean> };
const button = "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const field = "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring";
export function TransportEditor({ itinerary, disabled, mutate }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [lookup, setLookup] = useState<{ cities: City[]; error: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  const days = [...itinerary.days].sort((a,b) => a.order-b.order);
  const entries = itinerary.transportCosts as TransportEntry[];
  const cities = lookup?.cities ?? [];
  useEffect(() => {
    let active = true;
    getReferenceList<City>(apiFetch, "/cities").then(rows => {
      if (active) setLookup({ cities: rows.sort((a,b) => a.name.localeCompare(b.name)), error: false });
    }).catch(() => { if (active) setLookup({ cities: [], error: true }); });
    return () => { active = false; };
  }, [retry]);
  const cityName = (id: string) => cities.find(city => city.id === id)?.name ?? "City unavailable";
  function open(entry?: TransportEntry) {
    setError("");
    setDraft(entry ? { id: entry._id, dayId: entry.dayId ?? "", fromCityId: entry.fromCityId, toCityId: entry.toCityId, mode: entry.mode ?? "", description: entry.description ?? "", amount: (entry.amountMinor / 10 ** digits(entry.currency)).toFixed(digits(entry.currency)), currency: entry.currency } : { id: null, dayId: days[1]?._id ?? days[0]?._id ?? "", fromCityId: days[0]?.cityId ?? "", toCityId: days[1]?.cityId !== days[0]?.cityId ? days[1]?.cityId ?? "" : "", mode: "", description: "", amount: "", currency: "EGP" });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || disabled) return;
    setError("");
    if (!days.some(day => day._id === draft.dayId)) { setError("Select an itinerary day."); return; }
    if (!cities.some(city => city.id === draft.fromCityId) || !cities.some(city => city.id === draft.toCityId) || draft.fromCityId === draft.toCityId) { setError("Choose two different available cities."); return; }
    const mode = draft.mode.trim();
    if (!mode || mode.length > 50) { setError("Enter a transport mode of 1-50 characters."); return; }
    const amountMinor = toMinor(draft.amount, draft.currency);
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0 || !currencies.some(currency => currency === draft.currency)) { setError("Enter a non-negative amount in a supported currency."); return; }
    const input = { dayId: draft.dayId, fromCityId: draft.fromCityId, toCityId: draft.toCityId, mode, description: draft.description.trim(), amountMinor, currency: draft.currency };
    const id = draft.id;
    if (await mutate(() => id ? updateTransport(itinerary._id, id, input) : addTransport(itinerary._id, input), id ? "Transport expense updated." : "Transport expense added.")) setDraft(null);
  }
  return <section id="trip-transport" className="scroll-mt-8 space-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-6" aria-label="Intercity transportation">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Between destinations</p><h3 className="mt-1 text-xl font-semibold">Intercity transportation</h3><p className="mt-1 text-sm text-muted-foreground">Record travel expenses between cities. These are included in your trip budget, not actual bookings.</p></div><button type="button" className={button} disabled={disabled || !!draft || !days.length || cities.length < 2} onClick={() => open()}><PlannerIcon name="plus"/> Add transport</button></div>
    {!lookup && <p role="status" className="text-sm text-muted-foreground">Loading cities...</p>}
    {lookup?.error && <p role="alert" className="text-sm text-destructive">Could not load cities. <button type="button" className="underline" onClick={() => {setLookup(null); setRetry(n=>n+1);}}>Retry</button></p>}
    {!days.length && <p className="text-sm text-muted-foreground">Add a trip day before recording transport.</p>}
    {lookup && !lookup.error && cities.length < 2 && <p className="text-sm text-muted-foreground">At least two reference cities are needed.</p>}
    {error && <p role="alert" className="rounded-lg bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {draft && <form onSubmit={submit} className="space-y-4 rounded-xl border bg-muted/25 p-4"><h4 className="font-semibold">{draft.id ? "Edit transport" : "New transport expense"}</h4>
      <fieldset disabled={disabled} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><label htmlFor="transport-from" className="text-sm font-medium">Departure city</label><select id="transport-from" required className={field} value={draft.fromCityId} onChange={e=>setDraft({...draft,fromCityId:e.target.value})}><option value="">Select city</option>{cities.map(city=><option key={city.id} value={city.id}>{city.name}, {city.country.name}</option>)}</select></div>
          <div className="space-y-1"><label htmlFor="transport-to" className="text-sm font-medium">Arrival city</label><select id="transport-to" required className={field} value={draft.toCityId} onChange={e=>setDraft({...draft,toCityId:e.target.value})}><option value="">Select city</option>{cities.map(city=><option key={city.id} value={city.id}>{city.name}, {city.country.name}</option>)}</select></div>
          <div className="space-y-1"><label htmlFor="transport-day" className="text-sm font-medium">Assign to day</label><select id="transport-day" required className={field} value={draft.dayId} onChange={e=>setDraft({...draft,dayId:e.target.value})}><option value="">Select day</option>{days.map(day=><option key={day._id} value={day._id}>Day {day.order} - {cityName(day.cityId)} ({formatTripDate(day.date)})</option>)}</select></div>
          <div className="space-y-1"><label htmlFor="transport-mode" className="text-sm font-medium">Mode</label><input id="transport-mode" required maxLength={50} list="transport-modes" className={field} value={draft.mode} onChange={e=>setDraft({...draft,mode:e.target.value})} placeholder="e.g. Flight, train or bus"/><datalist id="transport-modes">{["Flight","Train","Bus","Car","Ferry","Other"].map(mode=><option key={mode} value={mode}/>)}</datalist></div>
          <div className="space-y-1"><label htmlFor="transport-amount" className="text-sm font-medium">Amount</label><input id="transport-amount" required type="number" min="0" step={digits(draft.currency)?"0.01":"1"} className={field} value={draft.amount} onChange={e=>setDraft({...draft,amount:e.target.value})}/></div>
          <div className="space-y-1"><label htmlFor="transport-currency" className="text-sm font-medium">Currency</label><select id="transport-currency" className={field} value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value})}>{currencies.map(currency=><option key={currency}>{currency}</option>)}</select></div>
        </div>
        <div className="space-y-1"><label htmlFor="transport-description" className="text-sm font-medium">Description (optional)</label><input id="transport-description" className={field} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></div>
        <div className="flex flex-wrap justify-end gap-2"><button type="button" className={button} onClick={()=>{setDraft(null);setError("");}}>Cancel</button><button type="submit" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50" disabled={disabled || !lookup || lookup.error}>Save transport</button></div>
      </fieldset></form>}
    {!entries.length && !draft && <div className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">No intercity transport expenses recorded yet.</div>}
    {!!entries.length && <div className="divide-y rounded-xl border">{entries.map(entry=>{const day=days.find(row=>row._id===entry.dayId); return <article key={entry._id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0 flex-1"><p className="text-xs font-medium text-muted-foreground">{entry.mode || "Transport"} · {day ? `Day ${day.order} - ${formatTripDate(day.date)}` : "Unassigned day"}</p><p className="break-words font-semibold">{cityName(entry.fromCityId)} <span aria-label="to">→</span> {cityName(entry.toCityId)}</p>{entry.description && <p className="break-words text-sm text-muted-foreground">{entry.description}</p>}</div><p className="font-semibold tabular-nums">{money(entry.amountMinor,entry.currency)}</p><div className="flex gap-1"><button type="button" className={button} aria-label="Edit transport expense" title="Edit transport" disabled={disabled || !!draft || cities.length<2} onClick={()=>open(entry)}><PlannerIcon name="edit"/></button><button type="button" className={`${button} text-destructive`} aria-label="Delete transport expense" title="Delete transport" disabled={disabled || !!draft} onClick={()=>{if(window.confirm("Delete this transport expense?")) void mutate(()=>deleteTransport(itinerary._id,entry._id),"Transport expense deleted.");}}><PlannerIcon name="trash"/></button></div></article>;})}</div>}
  </section>;
}
