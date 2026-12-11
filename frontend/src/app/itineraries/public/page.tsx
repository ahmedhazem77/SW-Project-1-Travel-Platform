import { Suspense } from "react";
import Link from "next/link";
import { CalendarDays, Map as MapIcon, MapPin, Search, User } from "lucide-react";

import { FavouriteButton } from "@/components/favourites/favourite-button";
import { serverApiFetch } from "@/lib/api.server";
import { formatTripDate } from "@/features/itineraries/planner-ui";
import { getReferenceList, type City, type Country } from "@/features/itineraries/reference";
import { ReferenceFilters } from "@/features/itineraries/reference-filters";
import type {
  PublicItinerarySearchResponse,
} from "@/features/itineraries/types";

type SearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

function single(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

function LoadingResults() {
  return (
    <div className="animate-pulse rounded-xl border bg-card p-8">
      <div className="mb-4 h-6 w-48 rounded bg-muted" />
      <div className="h-20 rounded bg-muted" />
    </div>
  );
}

async function ItineraryResults({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;

  const search = single(params.search).trim().slice(0, 100);
  const minDays = single(params.minDays);
  const maxDays = single(params.maxDays);
  const mongoId = (value: string) => /^[a-f0-9]{24}$/i.test(value) ? value : "";
  const countryId = mongoId(single(params.countryId));
  const cityId = mongoId(single(params.cityId));
  const cityQuery = single(params.cityQuery).trim().slice(0, 100);

  const requestedPage = Number(single(params.page) || "1");
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage >= 1
      ? requestedPage
      : 1;

  const validDuration = (value: string) =>
    !value ||
    (/^\d+$/.test(value) &&
      Number(value) >= 1 &&
      Number(value) <= 60);

  const invalidDuration =
    !validDuration(minDays) ||
    !validDuration(maxDays) ||
    Boolean(
      minDays && maxDays &&
      Number(minDays) > Number(maxDays)
    );

  const query = new URLSearchParams({
    page: String(page),
    limit: "10",
  });

  if (search) query.set("search", search);
  if (minDays) query.set("minDays", minDays);
  if (maxDays) query.set("maxDays", maxDays);
  if (countryId) query.set("countryId", countryId);
  if (cityId) query.set("cityId", cityId);

  let result: PublicItinerarySearchResponse | null = null;
  let error = "";

  if (invalidDuration) {
    error = "Enter a valid duration range between 1 and 60 days.";
  } else {
    try {
      result = await serverApiFetch<PublicItinerarySearchResponse>(
        `/itineraries/public?${query.toString()}`
      );
    } catch {
      error = "Unable to load itineraries. Please try again.";
    }
  }

  const countryNames = new Map<string, string>();
  const cityNames = new Map<string, string>();
  if (result?.data.length) {
    try {
      const [allCountries, allCities] = await Promise.all([
        getReferenceList<Country>(serverApiFetch, "/countries"),
        getReferenceList<City>(serverApiFetch, "/cities"),
      ]);
      allCountries.forEach(country => countryNames.set(country.id, country.name));
      allCities.forEach(city => cityNames.set(city.id, city.name));
    } catch {}
  }
  const names = (ids: string[] | undefined, lookup: Map<string, string>) =>
    (ids ?? []).map(id => lookup.get(id)).filter(Boolean).join(", ");

  function pageUrl(nextPage: number) {
    const next = new URLSearchParams(query);
    next.set("page", String(nextPage));
    if (cityQuery) next.set("cityQuery", cityQuery);
    return `/itineraries/public?${next.toString()}`;
  }

  return (
    <div className="space-y-6">
      <form
        action="/itineraries/public"
        method="get"
        className="space-y-4 rounded-xl border bg-card p-5"
      >
        <div className="space-y-2">
          <label
            htmlFor="search"
            className="text-sm font-medium"
          >
            Search itineraries
          </label>
          <input
            id="search"
            name="search"
            defaultValue={search}
            maxLength={100}
            placeholder="Search by title or destination"
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
          />
        </div>

        <ReferenceFilters
          key={JSON.stringify([countryId, cityId, cityQuery])}
          initialCountryId={countryId}
          initialCityId={cityId}
          initialCityQuery={cityQuery}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="minDays" className="text-sm font-medium">
              Minimum days
            </label>
            <input
              id="minDays"
              name="minDays"
              type="number"
              min={1}
              max={60}
              defaultValue={minDays}
              placeholder="1"
              className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="maxDays" className="text-sm font-medium">
              Maximum days
            </label>
            <input
              id="maxDays"
              name="maxDays"
              type="number"
              min={1}
              max={60}
              defaultValue={maxDays}
              placeholder="60"
              className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Search size={16} />
            Search itineraries
          </button>

          <Link
            href="/itineraries/public"
            className="inline-flex h-11 items-center rounded-lg border px-5 text-sm font-medium hover:bg-muted"
          >
            Reset filters
          </Link>
        </div>
      </form>

      {error && (
        <div role="alert" className="rounded-xl border border-destructive bg-card p-5 text-sm text-destructive">
          {error}
        </div>
      )}

      {result && (
        <>
          <p className="text-sm text-muted-foreground">
            {result.pagination.total} itineraries found
          </p>

          {result.data.length === 0 ? (
            <div className="rounded-xl border bg-card p-12 text-center">
              <MapIcon
                size={42}
                className="mx-auto mb-4 text-muted-foreground"
              />
              <h2 className="text-lg font-semibold">
                No itineraries found
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Try different search criteria or check back later.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {result.data.map((itinerary) => (
                <article
                  key={itinerary._id}
                  className="space-y-4 rounded-xl border bg-card p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground">
                      Public itinerary
                    </span>
                    <FavouriteButton type="itinerary" id={itinerary._id} label={itinerary.title} />
                  </div>

                  <h2 className="text-xl font-semibold">
                    <Link
                      href={`/itineraries/public/${encodeURIComponent(itinerary._id)}`}
                      prefetch={false}
                      className="text-primary hover:underline"
                    >
                      {itinerary.title}
                    </Link>
                  </h2>

                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <User size={16} />
                    {itinerary.author.name}
                  </div>

                  <div className="flex items-start gap-2 text-sm text-muted-foreground">
                    <MapPin size={16} className="mt-0.5 shrink-0" />
                    <span className="min-w-0 break-words">
                      {names(itinerary.countryIds, countryNames) || "Countries unavailable"}
                      <span className="block">
                        {names(itinerary.cityIds, cityNames) || "Cities unavailable"}
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <CalendarDays size={16} />
                    {formatTripDate(itinerary.startDate)} · {itinerary.dayCount} {itinerary.dayCount === 1 ? "day" : "days"}
                  </div>
                </article>
              ))}
            </div>
          )}

          {result.pagination.totalPages > 1 && (
            <nav
              aria-label="Itinerary pagination"
              className="flex items-center justify-center gap-4"
            >
              {page > 1 && (
                <Link
                  href={pageUrl(page - 1)}
                  className="rounded-lg border bg-card px-4 py-2 text-sm"
                >
                  Previous
                </Link>
              )}

              <span className="text-sm text-muted-foreground">
                Page {page} of {result.pagination.totalPages}
              </span>

              {page < result.pagination.totalPages && (
                <Link
                  href={pageUrl(page + 1)}
                  className="rounded-lg border bg-card px-4 py-2 text-sm"
                >
                  Next
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

export default function PublicItinerariesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight">
          Explore Itineraries
        </h1>
        <p className="mt-2 text-muted-foreground">
          Discover journeys planned by other travelers.
        </p>
      </header>

      <Suspense fallback={<LoadingResults />}>
        <ItineraryResults searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
