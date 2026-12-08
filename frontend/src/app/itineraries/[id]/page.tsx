import { Suspense } from "react";
import Link from "next/link";
import { serverApiFetch } from "@/lib/api.server";
import { ApiError } from "@/lib/api";
import { ItineraryForm } from "@/features/itineraries/itinerary-form";
import { DayEditor } from "@/features/itineraries/day-editor";
import type { Itinerary } from "@/features/itineraries/types";

async function OwnedTrip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
  return <div className="space-y-6">
    <header><h1 className="text-3xl font-bold">{itinerary.title}</h1><p className="mt-2 text-muted-foreground">Manage your trip details and day-by-day plan.</p></header>
    <ItineraryForm key={itinerary._id} itinerary={itinerary} />
    <DayEditor key={itinerary._id} itinerary={itinerary} />
  </div>;
}

export default function OwnedItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  return <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6"><Suspense fallback={<p role="status">Loading itinerary...</p>}><OwnedTrip params={params} /></Suspense></main>;
}
