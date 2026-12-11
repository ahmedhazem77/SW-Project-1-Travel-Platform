import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CardsSkeleton, EmptyState, Notice } from "@/components/flight-bookings/states";
import { Pagination } from "@/components/flight-bookings/pagination";
import { HotelCard } from "@/features/hotels/hotel-card";
import { HotelSearchForm, searchHref, type SearchCriteria } from "@/features/hotels/search-form";
import { searchHotels } from "@/lib/hotels/api.server";
import { plural } from "@/lib/hotels/format";
import {
  isObjectId,
  isSearchSort,
  nightsBetween,
  SEARCH_PAGE_SIZE,
  todayIn,
  toInt,
  validateStay,
} from "@/lib/hotels/rules";

/*
 * Rendering: dynamic SSR. Results depend on the searched dates and live
 * availability, so they render per request inside Suspense.
 */

export const metadata: Metadata = {
  title: "Find hotels",
  description: "Search hotels by city or country, dates, guests and rooms. Compare prices and ratings, then book in minutes.",
  alternates: { canonical: "/hotels" },
};

type Query = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function HotelsPage(props: PageProps<"/hotels">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
      <header className="rounded-2xl bg-primary px-6 py-8 text-primary-foreground sm:px-9">
        <p className="text-xs font-medium uppercase tracking-widest opacity-80">Travel planning</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Find hotels</h1>
        <p className="mt-2 text-sm opacity-90">Compare rooms, prices and guest ratings for your stay.</p>
      </header>
      <Suspense fallback={<CardsSkeleton label="Loading hotel search" />}>
        <SearchContent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

function criteriaFrom(q: Query): SearchCriteria {
  const cityId = first(q.cityId);
  const countryId = first(q.countryId);
  const placeName = first(q.place) ?? "";
  const place = isObjectId(cityId)
    ? { kind: "city" as const, id: cityId, name: placeName, detail: "City" }
    : isObjectId(countryId)
      ? { kind: "country" as const, id: countryId, name: placeName, detail: "Country" }
      : null;
  return {
    place,
    checkIn: first(q.checkIn) ?? "",
    checkOut: first(q.checkOut) ?? "",
    guests: first(q.guests) ?? "2",
    roomCount: first(q.roomCount) ?? "1",
    minPrice: first(q.minPrice) ?? "",
    maxPrice: first(q.maxPrice) ?? "",
    minRating: first(q.minRating) ?? "",
    sort: isSearchSort(first(q.sort)) ? first(q.sort)! : "id",
  };
}

const minor = (major: string) => (major === "" || !Number.isFinite(Number(major)) ? undefined : Math.round(Number(major) * 100));

async function SearchContent({ searchParams }: Pick<PageProps<"/hotels">, "searchParams">) {
  await connection();
  const q = await searchParams;
  const criteria = criteriaFrom(q);
  const searched = Boolean(criteria.checkIn || criteria.checkOut || criteria.place);
  const page = toInt(first(q.page), 1, 1);

  let body: React.ReactNode = (
    <EmptyState title="Where to next?">Choose a destination and dates to see available hotels.</EmptyState>
  );

  if (searched) {
    const stayErrors = validateStay(criteria.checkIn, criteria.checkOut, todayIn());
    const guests = toInt(criteria.guests, 0, 1);
    const roomCount = toInt(criteria.roomCount, 0, 1);
    if (!criteria.place || Object.keys(stayErrors).length || !guests || !roomCount) {
      body = (
        <Notice kind="error" title="Please correct your search">
          {[!criteria.place && "Choose a destination.", stayErrors.checkIn, stayErrors.checkOut, !guests && "Enter at least 1 guest.", !roomCount && "Enter at least 1 room."]
            .filter(Boolean)
            .join(" ")}
        </Notice>
      );
    } else {
      const result = await searchHotels({
        [criteria.place.kind === "city" ? "cityId" : "countryId"]: criteria.place.id,
        checkIn: criteria.checkIn,
        checkOut: criteria.checkOut,
        guests,
        roomCount,
        minPrice: minor(criteria.minPrice),
        maxPrice: minor(criteria.maxPrice),
        minRating: criteria.minRating || undefined,
        sort: criteria.sort,
        page,
        limit: SEARCH_PAGE_SIZE,
      });
      const nights = nightsBetween(criteria.checkIn, criteria.checkOut);
      const stayQuery = new URLSearchParams({ checkIn: criteria.checkIn, checkOut: criteria.checkOut, guests: String(guests), roomCount: String(roomCount) }).toString();
      const hrefFor = (p: number) => `${searchHref(criteria)}${p > 1 ? `&page=${p}` : ""}`;
      if (!result.ok) {
        body = (
          <Notice kind="error" title="The search could not be completed">
            {result.status === 400 ? result.message : "The hotel service is not responding. Please try again in a moment."}
          </Notice>
        );
      } else if (result.data.items.length === 0) {
        body = (
          <EmptyState title="No hotels match your search">Try other dates, fewer rooms or wider price and rating filters.</EmptyState>
        );
      } else {
        const { items, total, limit } = result.data;
        body = (
          <>
            <p className="text-sm text-muted-foreground">
              {plural(total, "hotel")} for {plural(nights, "night")}
            </p>
            <ul className="grid gap-4">
              {items.map((item) => (
                <li key={item.hotel.id}>
                  <HotelCard item={item} stayQuery={stayQuery} nights={nights} />
                </li>
              ))}
            </ul>
            <Pagination page={page} totalPages={Math.max(1, Math.ceil(total / limit))} hrefFor={hrefFor} />
          </>
        );
      }
    }
  }

  return (
    <>
      <HotelSearchForm key={JSON.stringify(criteria)} initial={criteria} searched={searched} />
      {body}
    </>
  );
}
