import { Suspense } from "react";
import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import type { Itinerary } from "@/features/itineraries/types";
import { getReferenceList, type Country, type City } from "@/features/itineraries/reference";

type Params = Promise<{ id: string }>;
const backLink = <Link href="/itineraries/public" className="text-sm font-medium text-primary hover:underline">Back to Explore Itineraries</Link>;

async function Details({ params }: { params: Params }) {
  const { id } = await params;
  let itinerary: Itinerary;
  try {
    itinerary = await serverApiFetch<Itinerary>(`/itineraries/public/${encodeURIComponent(id)}`);
  } catch (error) {
    const unavailable = error instanceof ApiError && [403, 404].includes(error.status);
    return <section role="alert" className="rounded-xl border bg-card p-6">
      <h1 className="text-xl font-semibold">{unavailable ? "Itinerary unavailable" : "Unable to load itinerary"}</h1>
      <p className="mt-2 text-muted-foreground">{unavailable ? "This itinerary may be private, removed or hidden." : "Please try again."}</p>
    </section>;
  }

  // Resolve labels using the public reference datasets. A reference lookup failure
  // must not prevent an otherwise available itinerary from being displayed.
  let countries: Country[] = [];
  let cities: City[] = [];
  let referenceError = false;
  try {
    const allCountries = await getReferenceList<Country>(serverApiFetch, "/countries");
    countries = allCountries.filter((country) => itinerary.countryIds.includes(country.id));
    const neededCities = new Set(itinerary.days.map((day) => day.cityId));
    if (neededCities.size) {
      const lists = await Promise.all(countries.map((country) => getReferenceList<City>(serverApiFetch, "/cities", { country: country.code })));
      cities = lists.flat().filter((city) => neededCities.has(city.id));
    }
  } catch {
    referenceError = true;
  }

  return <div className="space-y-6">
    <header className="space-y-3 rounded-xl border bg-card p-6">
      <span className="rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground">Public itinerary</span>
      <h1 className="text-3xl font-bold tracking-tight">{itinerary.title}</h1>
      {itinerary.author && <p className="text-sm text-muted-foreground">By {itinerary.author.name}</p>}
      <p className="flex items-center gap-2 text-sm"><MapPin size={16} />{countries.map((country) => country.name).join(", ") || "Destination names unavailable"}</p>
      <p className="flex items-center gap-2 text-sm"><CalendarDays size={16} />{itinerary.startDate.slice(0, 10)} - {itinerary.days.length} days</p>
    </header>
    {referenceError && <p role="status" className="text-sm text-muted-foreground">Some location names could not be loaded.</p>}
    <h2 className="text-xl font-semibold">Day-by-day itinerary</h2>
    {itinerary.days.length === 0 ? <section className="rounded-xl border bg-card p-8 text-center text-muted-foreground">No days have been added to this itinerary yet.</section> :
      <div className="space-y-4">
        {[...itinerary.days].sort((a, b) => a.order - b.order).map((day) => <article key={day._id || day.order} className="space-y-3 rounded-xl border bg-card p-5">
          <h3 className="text-lg font-semibold">Day {day.order} - {cities.find((city) => city.id === day.cityId)?.name ?? "City name unavailable"}</h3>
          {day.date && <p className="text-sm text-muted-foreground">{day.date}</p>}
          {day.notes && <p className="whitespace-pre-wrap text-sm">{day.notes}</p>}
          <p className="text-sm text-muted-foreground">{day.activities.length} activities - {day.budgets.length} budget entries</p>
        </article>)}
      </div>}
  </div>;
}

export default function PublicItineraryDetailsPage({ params }: { params: Params }) {
  return <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-10 sm:px-6">
    {backLink}
    <Suspense fallback={<div className="rounded-xl border bg-card p-8 text-muted-foreground">Loading itinerary...</div>}>
      <Details params={params} />
    </Suspense>
  </main>;
}