import { Suspense } from "react";
import Link from "next/link";
import { serverApiFetch } from "@/lib/api.server";
import { ApiError } from "@/lib/api";
import { ItineraryForm } from "@/features/itineraries/itinerary-form";

async function AuthorizedForm() {
  try { await serverApiFetch<unknown>("/auth/me", true); }
  catch (error) { return <div role="alert" className="rounded-xl border bg-card p-6 text-sm">{error instanceof ApiError && error.status === 401 ? "Sign in to create an itinerary." : "Unable to verify your session. Refresh to try again."} <Link className="text-primary underline" href="/itineraries">Back</Link></div>; }
  return <ItineraryForm />;
}
export default function NewItineraryPage() {
  return <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6"><h1 className="mb-2 text-3xl font-bold">Create itinerary</h1><p className="mb-6 text-muted-foreground">Choose your destinations and start date.</p><Suspense fallback={<p role="status">Checking session...</p>}><AuthorizedForm /></Suspense></main>;
}