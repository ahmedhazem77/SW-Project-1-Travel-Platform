import { Suspense } from "react";
import { cacheLife } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Clock, MapPin, Wallet } from "lucide-react";
import { FavouriteButton } from "@/components/favourites/favourite-button";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import type { Itinerary } from "@/features/itineraries/types";
import type { Activity } from "@/features/itineraries/activity-api";
import type { TransportEntry } from "@/features/itineraries/transport-api";
import { budgetCategories, categoryRows, currencies, money, formatSubtotal, type BudgetEntry, type ConvertedBudget } from "@/features/itineraries/budget-model";
import { formatTripDate } from "@/features/itineraries/planner-ui";
import { BudgetCurrencySelector } from "@/features/itineraries/budget-currency-selector";
import { PublicActions } from "@/features/itineraries/public-actions";
import { ExportActions } from "@/features/itineraries/export-actions";
import { getOriginalAuthorName } from "@/features/itineraries/original-author";
import { getReferenceList, type Country, type City } from "@/features/itineraries/reference";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type Total = { currency: string; totalMinor: number };
type PublicTrip = Itinerary & {
  clonedFromId?: string | null;
  originalOwnerId?: string | null;
  cityGroups?: { cityId: string; startDayOrder: number; endDayOrder: number; budgetSubtotal: Total[] }[];
};
const backLink = <Link href="/itineraries/public" className="text-sm font-medium text-primary hover:underline">Back to Explore Itineraries</Link>;
const categories = ["Food", "Accommodation", "Local transport", "Activities", "Intercity transport"];
function addTotal(map: Map<string, number>, amount?: number, currency?: string) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || !currency) return;
  map.set(currency, (map.get(currency) ?? 0) + amount);
}
function rows(map: Map<string, number>): Total[] {
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, totalMinor]) => ({ currency, totalMinor }));
}

async function Details({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { id } = await params;
  const requested = (await searchParams).budgetCurrency;
  const selectedCurrency = currencies.find(currency => currency === requested);
  let itinerary: PublicTrip;
  try {
    itinerary = await serverApiFetch<PublicTrip>(`/itineraries/public/${encodeURIComponent(id)}`);
  } catch (error) {
    const unavailable = error instanceof ApiError && [403, 404].includes(error.status);
    return <section role="alert" className="rounded-xl border bg-card p-6">
      <h1 className="text-xl font-semibold">{unavailable ? "Itinerary unavailable" : "Unable to load itinerary"}</h1>
      <p className="mt-2 text-muted-foreground">{unavailable ? "This itinerary may be private, removed or hidden." : "Please try again."}</p>
    </section>;
  }
  const days = [...itinerary.days].sort((a, b) => a.order - b.order);
  const transport = itinerary.transportCosts as TransportEntry[];
  const totals = new Map<string, number>();
  const breakdown = new Map<string, Map<string, number>>(categories.map(category => [category, new Map<string, number>()]));
  const daily = new Map<string, Map<string, number>>();
  function record(category: string, dayId: string | undefined, amount?: number, currency?: string) {
    addTotal(totals, amount, currency);
    if (!breakdown.has(category)) breakdown.set(category, new Map());
    addTotal(breakdown.get(category)!, amount, currency);
    if (dayId) {
      if (!daily.has(dayId)) daily.set(dayId, new Map());
      addTotal(daily.get(dayId)!, amount, currency);
    }
  }
  for (const day of days) {
    for (const entry of day.budgets as BudgetEntry[]) record(budgetCategories[entry.category] ?? entry.category, day._id, entry.amountMinor, entry.currency);
    for (const activity of day.activities as Activity[]) record("Activities", day._id, activity.costMinor, activity.costCurrency);
  }
  for (const entry of transport) record("Intercity transport", entry.dayId, entry.amountMinor, entry.currency);
  let converted: ConvertedBudget | null = null;
  let conversionError: string | null = null;
  if (totals.size) {
    try {
      converted = await serverApiFetch<ConvertedBudget>(`/itineraries/public/${encodeURIComponent(id)}/budget-summary/converted?currency=${selectedCurrency ?? "USD"}`);
    } catch (error) {
      conversionError = error instanceof ApiError && error.status === 400
        ? "That currency is not supported. Pick another one."
        : "Exchange rates are unavailable right now. Original amounts are shown; try again later.";
    }
  }
  return <div className="space-y-8">
    <CachedPlan itinerary={itinerary} days={days} transport={transport} daily={daily}/>
    <section className="space-y-5 rounded-2xl border bg-card p-6 sm:p-8"><h2 className="flex items-center gap-2 text-xl font-semibold"><Wallet className="size-5" aria-hidden="true"/> Trip budget</h2><p className="text-sm text-muted-foreground">Planned expenses converted for comparison, with original currencies shown below. Not live booking prices.</p>
      {!!totals.size && <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-primary p-5 text-primary-foreground">
        <div className="min-w-0 flex-1"><p className="text-xs font-medium opacity-80">Total in {converted?.targetCurrency ?? selectedCurrency ?? "USD"}</p><p className="mt-2 break-words text-3xl font-semibold tabular-nums">{converted ? money(converted.totalMinor, converted.targetCurrency) : "Unavailable"}</p><p className="mt-2 text-xs opacity-85">{converted ? converted.rateDate ? `Exchange rate date: ${formatTripDate(converted.rateDate)}` : "No currency conversion needed." : conversionError}</p></div>
        <BudgetCurrencySelector selectedCurrency={selectedCurrency} defaultLabel="USD (default)"/>
      </div>}
      {converted && <div className="divide-y rounded-xl border">{categoryRows.map(([key, label]) => <div key={key} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span>{label}</span><span className="font-medium tabular-nums">{money(converted.categoryTotals[key], converted.targetCurrency)}</span></div>)}</div>}
      {converted?.rateDate && <p className="text-xs text-muted-foreground">Converted breakdowns may differ from the grand total by small rounding amounts.</p>}
      <div className="grid gap-3 sm:grid-cols-3">{rows(totals).map(row => <div key={row.currency} className="rounded-xl bg-primary/10 p-4"><p className="text-xs text-muted-foreground">{row.currency}</p><p className="mt-1 text-xl font-semibold">{money(row.totalMinor, row.currency)}</p></div>)}</div>
      {!totals.size && <p className="text-sm text-muted-foreground">No expenses yet.</p>}
      <div className="grid gap-5 md:grid-cols-2"><div><h3 className="mb-2 font-medium">By category</h3><div className="divide-y rounded-xl border">{[...breakdown].map(([category, amounts]) => <div key={category} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span>{category}</span><span className="font-medium">{formatSubtotal(rows(amounts))}</span></div>)}</div></div><div><h3 className="mb-2 font-medium">By day</h3><div className="divide-y rounded-xl border">{days.map(day => { const convertedDay = converted?.days.find(row => row.dayId === day._id); return <div key={day._id} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span>Day {day.order}</span><span className="text-right font-medium">{convertedDay && converted ? <>{money(convertedDay.totalMinor, converted.targetCurrency)}<span className="block text-xs font-normal text-muted-foreground">{formatSubtotal(rows(daily.get(day._id) ?? new Map()))}</span></> : formatSubtotal(rows(daily.get(day._id) ?? new Map()))}</span></div>; })}</div></div></div>
    </section>
  </div>;
}


async function CachedPlan({
  itinerary,
  days,
  transport,
  daily,
}: {
  itinerary: PublicTrip;
  days: PublicTrip["days"];
  transport: TransportEntry[];
  daily: Map<string, Map<string, number>>;
}) {
  "use cache";
  cacheLife({ stale: 0, revalidate: 60, expire: 3600 });

  let countries: Country[] = [];
  let cities: City[] = [];
  let referenceError = false;
  try {
    const allCountries = await getReferenceList<Country>(serverApiFetch, "/countries");
    countries = allCountries.filter(country => itinerary.countryIds.includes(country.id));
    cities = await getReferenceList<City>(serverApiFetch, "/cities");
  } catch { referenceError = true; }
  const cityName = (cityId: string) => cities.find(city => city.id === cityId)?.name ?? "City name unavailable";
  const originalAuthor = itinerary.originalOwnerId && itinerary.originalOwnerId === itinerary.author?.id
    ? itinerary.author?.name ?? null
    : await getOriginalAuthorName(itinerary.originalOwnerId);
  return <>
    <header className="space-y-5 rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
      <span className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">Public itinerary · Read-only</span>
      <div className="flex items-start gap-3">
        <h1 className="break-words text-3xl font-bold tracking-tight sm:text-4xl">{itinerary.title}</h1>
        <FavouriteButton type="itinerary" id={itinerary._id} label={itinerary.title} />
      </div>
      {itinerary.author && <p className="text-muted-foreground">By {itinerary.author.name}</p>}
      {itinerary.clonedFromId && <p className="text-sm text-muted-foreground">{originalAuthor ? `Original author: ${originalAuthor}` : "Adapted from another itinerary; original author name unavailable."}</p>}
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
        <p className="flex items-center gap-2"><MapPin className="size-4" aria-hidden="true"/>{countries.map(country => country.name).join(", ") || "Destination names unavailable"}</p>
        <p className="flex items-center gap-2"><CalendarDays className="size-4" aria-hidden="true"/>{formatTripDate(itinerary.startDate)} · {days.length} {days.length === 1 ? "day" : "days"}</p>
      </div>
      <PublicActions key={itinerary._id} itineraryId={itinerary._id} ownerId={itinerary.ownerId}/>
      <ExportActions itineraryId={itinerary._id} />
    </header>
    {referenceError && <p role="status" className="text-sm text-muted-foreground">Some location names could not be loaded.</p>}
    <section className="space-y-5" aria-label="Day-by-day itinerary">
      <h2 className="text-2xl font-semibold tracking-tight">Day-by-day itinerary</h2>
      {!days.length && <p className="rounded-xl border bg-card p-6 text-muted-foreground">No days have been added yet.</p>}
      {days.map((day, index) => {
        const activities = day.activities as Activity[];
        const expenses = day.budgets as BudgetEntry[];
        const group = itinerary.cityGroups?.find(group => group.startDayOrder === day.order);
        return <div key={day._id} className="space-y-3">
          {(index === 0 || days[index - 1].cityId !== day.cityId) && <div className="flex items-start gap-3 pt-2"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><MapPin className="size-5" aria-hidden="true"/></span><div><h3 className="text-lg font-semibold">{cityName(day.cityId)}</h3>{group && <p className="text-sm text-muted-foreground">{group.startDayOrder === group.endDayOrder ? `Day ${group.startDayOrder}` : `Days ${group.startDayOrder}–${group.endDayOrder}`} · {formatSubtotal(group.budgetSubtotal)}</p>}</div></div>}
          <article className="ml-4 space-y-5 border-l-2 pl-5 sm:ml-5 sm:pl-6">
            <div className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-lg font-semibold">Day {day.order}</h4><p className="mt-1 text-sm text-muted-foreground">{formatTripDate(day.date)}</p></div><span className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">{formatSubtotal(rows(daily.get(day._id) ?? new Map()))}</span></div>
              {day.notes && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{day.notes}</p>}
              <div className="space-y-3"><h5 className="font-semibold">Activities</h5>
                {!activities.length && <p className="text-sm text-muted-foreground">No activities planned.</p>}
                {activities.map(activity => <div key={activity._id} className="space-y-3 rounded-xl bg-muted/40 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2"><h6 className="min-w-0 break-words font-semibold">{activity.title}</h6>{typeof activity.costMinor === "number" && activity.costCurrency && <span className="text-sm font-medium">{money(activity.costMinor, activity.costCurrency)}</span>}</div>
                  {activity.time && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Clock className="size-4" aria-hidden="true"/>{activity.time}</p>}
                  {activity.description && <p className="whitespace-pre-wrap break-words text-sm">{activity.description}</p>}
                  {!!activity.images?.length && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{activity.images.map(image => image.url.startsWith("/api/media/") ? <Image key={image._id} src={image.url} alt={`Photo for ${activity.title}`} width={320} height={200} unoptimized className="aspect-[8/5] w-full rounded-lg object-cover"/> : <p key={image._id} className="text-sm text-muted-foreground">Photo unavailable</p>)}</div>}
                </div>)}
              </div>
              {!!expenses.length && <div className="space-y-2"><h5 className="font-semibold">Daily expenses</h5><div className="divide-y rounded-xl border">{expenses.map(entry => <div key={entry._id} className="flex flex-wrap items-center justify-between gap-2 p-3"><div><p className="text-xs text-muted-foreground">{budgetCategories[entry.category] ?? entry.category}</p><p className="break-words text-sm">{entry.description || "Expense"}</p></div><span className="text-sm font-medium">{money(entry.amountMinor, entry.currency)}</span></div>)}</div></div>}
            </div>
          </article>
        </div>;
      })}
    </section>
    {!!transport.length && <section className="space-y-3 rounded-2xl border bg-card p-6"><h2 className="text-xl font-semibold">Intercity transportation</h2><div className="divide-y">{transport.map(entry => <div key={entry._id} className="flex flex-wrap items-start justify-between gap-3 py-3"><div><p className="font-medium">{cityName(entry.fromCityId)} → {cityName(entry.toCityId)}</p><p className="text-sm text-muted-foreground">{entry.mode || "Transport"}{days.find(day => day._id === entry.dayId) ? ` · Day ${days.find(day => day._id === entry.dayId)?.order}` : ""}</p>{entry.description && <p className="mt-1 text-sm">{entry.description}</p>}</div><p className="font-medium">{money(entry.amountMinor, entry.currency)}</p></div>)}</div></section>}
  </>;
}

export default function PublicItineraryDetailsPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
    {backLink}
    <Suspense fallback={<div role="status" className="rounded-xl border bg-card p-8 text-muted-foreground">Loading itinerary...</div>}><Details params={params} searchParams={searchParams}/></Suspense>
  </main>;
}
