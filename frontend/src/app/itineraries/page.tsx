import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Globe, Lock, Map as MapIcon, MapPin, Plus } from "lucide-react";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import type { ItineraryListResponse } from "@/features/itineraries/types";
import { getReferenceList, type Country } from "@/features/itineraries/reference";
import { formatTripDate } from "@/features/itineraries/planner-ui";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function MyTrips({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const raw = typeof params.page === "string" ? Number(params.page) : 1;
  const page = Number.isSafeInteger(raw) && raw >= 1 ? raw : 1;
  let result: ItineraryListResponse;
  try {
    result = await serverApiFetch<ItineraryListResponse>(`/itineraries?page=${page}&limit=10`, true);
  } catch (error) {
    return <div role="alert" className="rounded-xl border bg-card p-6 text-sm">
      {error instanceof ApiError && error.status === 401
        ? "Sign in to view your itineraries. If you are testing locally, log in through Swagger using localhost."
        : "Unable to load your itineraries. Refresh to try again."}
    </div>;
  }
  let countries: Country[] = [];
  if (result.data.length) {
    try { countries = await getReferenceList<Country>(serverApiFetch, "/countries"); }
    catch { /* Keep the trips accessible even if reference labels are unavailable. */ }
  }
  const names = new Map(countries.map(country => [country.id, country.name]));
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{result.pagination.total} {result.pagination.total === 1 ? "itinerary" : "itineraries"}</p>
      <Link href="/itineraries/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"><Plus size={18} /> Create itinerary</Link>
    </div>
    {result.data.length === 0 ? <div className="rounded-xl border bg-card p-10 text-center">
      <MapIcon className="mx-auto mb-3 text-muted-foreground" size={38} />
      <h2 className="text-lg font-semibold">No itineraries yet</h2>
      <p className="mt-2 text-sm text-muted-foreground">Create an itinerary to start planning your trip.</p>
    </div> : <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {result.data.map(trip => <article key={trip._id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b bg-primary/5 px-5 py-4">
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-medium capitalize">{trip.visibility === "public" ? <Globe size={13} aria-hidden="true"/> : <Lock size={13} aria-hidden="true"/>}{trip.visibility}</span>
          <MapIcon size={20} className="text-primary" aria-hidden="true"/>
        </div>
        <div className="flex flex-1 flex-col gap-4 p-5">
          <h2 className="break-words text-xl font-semibold tracking-tight"><Link prefetch={false} className="hover:underline" href={`/itineraries/${encodeURIComponent(trip._id)}`}>{trip.title}</Link></h2>
          <p className="flex items-start gap-2 text-sm text-muted-foreground"><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true"/><span>{trip.countryIds.map(id => names.get(id) ?? "Country unavailable").join(", ") || "No destinations"}</span></p>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><CalendarDays size={16} aria-hidden="true"/> {formatTripDate(trip.startDate)} · {trip.days.length} {trip.days.length === 1 ? "day" : "days"}</p>
          <div className="mt-auto flex flex-wrap items-center gap-3 border-t pt-4">
            <Link prefetch={false} href={`/itineraries/${encodeURIComponent(trip._id)}`} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Manage <ArrowRight size={16} aria-hidden="true"/></Link>
            {trip.visibility === "public" && <Link prefetch={false} href={`/itineraries/public/${encodeURIComponent(trip._id)}`} className="text-sm font-medium text-primary hover:underline">Public view</Link>}
          </div>
        </div>
      </article>)}
    </div>}
    <nav aria-label="Pagination" className="flex items-center justify-center gap-4 text-sm">
      {page > 1 && <Link className="rounded-lg border bg-card px-4 py-2" href={`/itineraries?page=${page-1}`}>Previous</Link>}
      <span>Page {page} of {Math.max(1,result.pagination.totalPages)}</span>
      {page < result.pagination.totalPages && <Link className="rounded-lg border bg-card px-4 py-2" href={`/itineraries?page=${page+1}`}>Next</Link>}
    </nav>
  </div>;
}

export default function MyItinerariesPage({ searchParams }: { searchParams: SearchParams }) {
  return <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
    <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-3xl font-bold tracking-tight">My Itineraries</h1><p className="mt-2 text-muted-foreground">Create and manage your personal travel plans.</p></div>
      <Link href="/itineraries/public" className="rounded-lg border bg-card px-4 py-3 text-sm text-primary">Explore public itineraries</Link>
    </header>
    <Suspense fallback={<p role="status" className="rounded-xl border bg-card p-6">Loading itineraries...</p>}><MyTrips searchParams={searchParams} /></Suspense>
  </main>;
}
