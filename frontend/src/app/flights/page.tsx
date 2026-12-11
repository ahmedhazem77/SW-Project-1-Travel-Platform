import { Suspense } from "react";
import { serverApiFetch } from "@/lib/api.server";
import type { AirportPage } from "@/features/itineraries/provider-search-api";
import { defaults, validate, apiQuery, type Airport, type Criteria, type Results } from "@/features/flights/flight-contract";
import { FlightSearch } from "@/features/flights/flight-search";

async function SearchContent({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const q = await searchParams;
  const c = {...defaults};
  for (const k of Object.keys(c) as (keyof Criteria)[]) { const value = q[k]; if (typeof value === "string") c[k] = value; }
  const page = typeof q.page === "string" && Number.isSafeInteger(Number(q.page)) && Number(q.page)>0 ? Number(q.page) : 1;
  const airports: Airport[] = [];
  let airportError = ""; let error = ""; let results: Results | null = null;
  try {
    for (let p=1; ;p++) { const data=await serverApiFetch<AirportPage>(`/airports?page=${p}&limit=10`); airports.push(...data.items); if(p>=data.meta.totalPages) break; }
  } catch { airportError = "Unable to load airports. Refresh to retry."; }
  if(q.search === "1") {
    if(Object.keys(validate(c)).length) error = "Please correct the highlighted search fields.";
    else { try { results = await serverApiFetch<Results>(`/flights/search?${apiQuery(c,page)}`); } catch(e) { error = e instanceof Error ? e.message : "Unable to search flights. Try again."; } }
  }
  return <FlightSearch key={JSON.stringify(c)} criteria={c} airports={airports} airportError={airportError} results={results} error={error} searched={q.search === "1"}/>;
}
export default function FlightsPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  return <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6"><header className="rounded-2xl bg-primary px-6 py-8 text-primary-foreground sm:px-9"><p className="text-xs font-medium uppercase tracking-widest opacity-80">Travel planning</p><h1 className="mt-2 text-3xl font-bold sm:text-4xl">Find flights</h1><p className="mt-2 text-sm opacity-90">Compare routes, choose your fare and plan your next journey.</p></header><Suspense fallback={<p role="status" className="rounded-xl border bg-card p-6">Loading flight search...</p>}><SearchContent searchParams={searchParams}/></Suspense></main>;
}
