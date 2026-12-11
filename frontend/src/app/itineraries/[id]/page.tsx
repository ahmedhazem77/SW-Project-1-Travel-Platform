import { PlannerIcon, formatTripDate } from "@/features/itineraries/planner-ui";
import { Suspense } from "react";
import Link from "next/link";
import { serverApiFetch } from "@/lib/api.server";
import { ApiError } from "@/lib/api";
import { ItineraryForm } from "@/features/itineraries/itinerary-form";
import { DayEditor } from "@/features/itineraries/day-editor";
import { BudgetOverview } from "@/features/itineraries/budget-overview";
import { currencies, type BudgetSummary, type ConvertedBudget } from "@/features/itineraries/budget-model";
import type { Itinerary } from "@/features/itineraries/types";
import { getOriginalAuthorName } from "@/features/itineraries/original-author";
import { ExportActions } from "@/features/itineraries/export-actions";

type TripSearchParams = Promise<{ budgetCurrency?: string | string[] }>;

async function OwnedTrip({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: TripSearchParams }) {
  const { id } = await params;
  const { budgetCurrency } = await searchParams;
  const selectedCurrency = currencies.find(currency => currency === budgetCurrency);
  let itinerary: Itinerary;
  try {
    itinerary = await serverApiFetch<Itinerary>(`/itineraries/${encodeURIComponent(id)}`, true);
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 0;
    return <div role="alert" className="rounded-xl border bg-card p-6 text-sm">
      {status === 401 ? "Sign in to manage your itinerary." : status === 403 || status === 404 ? "Itinerary not found or unavailable to your account." : "Unable to load itinerary. Refresh to try again."}{" "}
      <Link href="/itineraries" className="text-primary underline">Back</Link>
    </div>;
  }
  let budgetSummary: BudgetSummary | null = null;
  try { budgetSummary = await serverApiFetch<BudgetSummary>(`/itineraries/${encodeURIComponent(id)}/budget-summary`, true); } catch { /* Keep itinerary usable when budget loading fails. */ }
  let convertedBudget: ConvertedBudget | null = null;
  try { convertedBudget = await serverApiFetch<ConvertedBudget>(`/itineraries/${encodeURIComponent(id)}/budget-summary/converted${selectedCurrency ? `?currency=${encodeURIComponent(selectedCurrency)}` : ""}`, true); } catch { /* Day cards fall back to original currencies. */ }
  const originalAuthor = itinerary.clonedFromId ? await getOriginalAuthorName(itinerary.originalOwnerId) : null;
  const dayCount = itinerary.days.length;
  const activityCount = itinerary.days.reduce((count, day) => count + day.activities.length, 0);
  const sortedDays = [...itinerary.days].sort((a, b) => a.order - b.order);
  const lastDay = sortedDays[dayCount - 1];
  return <div className="space-y-8">
    <Link href="/itineraries" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"><PlannerIcon name="arrow" /> My itineraries</Link>
    <header className="overflow-hidden rounded-3xl border bg-card shadow-sm">
      <div className="bg-primary px-6 py-8 text-primary-foreground sm:px-9 sm:py-10">
        <div className="flex flex-wrap items-center gap-3 text-xs font-medium"><span className="uppercase tracking-[0.18em] opacity-80">Trip planner</span><span className="inline-flex items-center gap-1.5 rounded-full border border-current/30 px-3 py-1"><PlannerIcon name={itinerary.visibility === "public" ? "globe" : "lock"} />{itinerary.visibility === "public" ? "Public" : "Private"}</span></div>
        <h1 className="mt-4 break-words text-3xl font-semibold tracking-tight sm:text-4xl">{itinerary.title}</h1>
        {itinerary.clonedFromId && <p className="mt-2 text-sm opacity-85">{originalAuthor ? `Original author: ${originalAuthor}` : "Adapted from another itinerary; original author name unavailable."}</p>}
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm opacity-85"><PlannerIcon name="calendar" />{formatTripDate(itinerary.startDate)}{lastDay?.date && dayCount > 1 ? ` - ${formatTripDate(lastDay.date)}` : ""}</p>
      </div>
      <div className="grid grid-cols-3 divide-x border-t">
        {[{ label: "Countries", value: itinerary.countryIds.length }, { label: "Trip days", value: dayCount }, { label: "Activities", value: activityCount }].map(stat => <div key={stat.label} className="px-3 py-5 text-center sm:px-6"><p className="text-2xl font-semibold tabular-nums">{stat.value}</p><p className="mt-1 text-xs text-muted-foreground sm:text-sm">{stat.label}</p></div>)}
      </div>
    </header>
    <details className="group rounded-2xl border bg-card shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-4 font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-3"><PlannerIcon name="settings" className="size-5"/><span>Trip settings<span className="mt-0.5 block text-xs font-normal text-muted-foreground">Edit name, dates, destinations and visibility</span></span></span>
        <PlannerIcon name="chevron" className="size-5 text-muted-foreground transition-transform group-open:rotate-180"/>
      </summary>
      <div className="border-t p-3 sm:p-5"><ItineraryForm key={itinerary._id} itinerary={itinerary} /></div>
    </details>
    <ExportActions itineraryId={itinerary._id} />
    <nav aria-label="Trip sections" className="flex flex-wrap gap-2"><a href="#trip-budget" className="rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-muted">Trip budget</a><a href="#trip-days" className="rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-muted">Daily plan</a></nav>
    <Suspense fallback={<p role="status" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading budget and exchange rates...</p>}><BudgetOverview itineraryId={itinerary._id} summary={budgetSummary} selectedCurrency={selectedCurrency}/></Suspense>
    <div id="trip-days" className="scroll-mt-8"><DayEditor key={itinerary._id} itinerary={itinerary} budgetSummary={budgetSummary} converted={convertedBudget} /></div>
  </div>;
}

export default function OwnedItineraryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: TripSearchParams }) {
  return <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 sm:py-12"><Suspense fallback={<p role="status" className="rounded-2xl border bg-card p-6 text-muted-foreground">Loading itinerary...</p>}><OwnedTrip params={params} searchParams={searchParams} /></Suspense></main>;
}
