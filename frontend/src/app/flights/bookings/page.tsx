import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/flight-bookings/pagination";
import { CardsSkeleton, EmptyState, Notice } from "@/components/flight-bookings/states";
import { BookingStatusBadge } from "@/components/flight-bookings/status-badge";
import { getMyBookings, redirectIfLoggedOut } from "@/lib/flight-bookings/api.server";
import { formatAirportTime, formatMoment, formatMoney, plural } from "@/lib/flight-bookings/format";
import { checkoutRoute, flightBookingRoutes, flightSearchRoute } from "@/lib/flight-bookings/routes";
import { isBookingGroup } from "@/lib/flight-bookings/rules";
import type { BookingGroup, FlightBooking } from "@/lib/flight-bookings/types";
import { cn } from "@/lib/utils";

/*
 * Rendering: dynamic SSR (project PDF §9). Private, per-user data that
 * changes with payments and cancellations, so it renders per request.
 */

export const metadata: Metadata = {
  title: "My flight bookings",
  robots: { index: false, follow: false },
};

const TABS: { group: BookingGroup | undefined; label: string }[] = [
  { group: undefined, label: "All" },
  { group: "upcoming", label: "Upcoming" },
  { group: "past", label: "Past" },
  { group: "cancelled", label: "Cancelled" },
];

function listHref(group: BookingGroup | undefined, page = 1): string {
  const query = new URLSearchParams();
  if (group) query.set("group", group);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `${flightBookingRoutes.list}?${qs}` : flightBookingRoutes.list;
}

export default function MyBookingsPage(props: PageProps<"/flights/bookings">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">My flight bookings</h1>
        <Link href={flightSearchRoute} className={buttonVariants({ variant: "outline" })}>
          Search flights
        </Link>
      </div>
      <Suspense fallback={<CardsSkeleton label="Loading your bookings" />}>
        <BookingList searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function BookingList({ searchParams }: Pick<PageProps<"/flights/bookings">, "searchParams">) {
  const query = await searchParams;
  const rawGroup = first(query.group);
  const group = isBookingGroup(rawGroup) ? rawGroup : undefined;
  const page = Math.max(1, Number.parseInt(first(query.page) ?? "1", 10) || 1);

  const result = await getMyBookings(group, page);
  redirectIfLoggedOut(result, listHref(group, page));

  return (
    <>
      <nav aria-label="Filter bookings" className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <Link
            key={tab.label}
            href={listHref(tab.group)}
            aria-current={tab.group === group ? "page" : undefined}
            className={cn(
              buttonVariants({ variant: tab.group === group ? "default" : "outline", size: "sm" }),
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {!result.ok ? (
        <Notice kind="error" title="Your bookings could not be loaded">
          {result.status === 403
            ? "Only traveller accounts have flight bookings."
            : "The booking service is not responding. Please try again in a moment."}
        </Notice>
      ) : result.data.items.length === 0 ? (
        <EmptyState title={group ? `No ${group} bookings` : "No flight bookings yet"}>
          <Link href={flightSearchRoute} className="text-primary hover:underline">
            Find a flight
          </Link>
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{plural(result.data.meta.total, "booking")}</p>
          <ul className="grid gap-4">
            {result.data.items.map((booking) => (
              <li key={booking.id}>
                <BookingCard booking={booking} now={result.at} />
              </li>
            ))}
          </ul>
          <Pagination
            page={result.data.meta.page}
            totalPages={result.data.meta.totalPages}
            hrefFor={(p) => listHref(group, p)}
          />
        </>
      )}
    </>
  );
}

function BookingCard({ booking, now }: { booking: FlightBooking; now: number }) {
  const out = booking.legs[0];
  const arrow = booking.tripType === "round_trip" ? "⇄" : "→";
  const awaitingPayment =
    booking.status === "pending_payment" && Date.parse(booking.paymentDeadline) > now;

  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link
            href={flightBookingRoutes.detail(booking.id)}
            className="text-lg font-semibold hover:underline"
          >
            {out.origin.city ?? out.origin.iataCode} {arrow} {out.destination.city ?? out.destination.iataCode}
          </Link>
          <p className="text-sm text-muted-foreground">
            Ref. {booking.bookingReference} · {out.airlineName} {out.flightNumber}
          </p>
        </div>
        <BookingStatusBadge status={booking.status} />
      </div>
      <ul className="grid gap-1 text-sm">
        {booking.legs.map((leg, i) => (
          <li key={i}>
            <span className="font-medium">{leg.origin.iataCode} → {leg.destination.iataCode}</span>
            {" · "}
            {leg.airlineName} {leg.flightNumber}
            {" · "}
            <span className="capitalize">{leg.cabinClass.replace("_", " ")}</span>
            {" · departs "}
            <time dateTime={leg.departureUtc}>{formatAirportTime(leg.departureUtc, leg.origin.timezone)}</time>
          </li>
        ))}
      </ul>
      <p className="text-sm">
        {plural(booking.passengers.length, "passenger")}: {booking.passengers.map((p) => p.fullName).join(", ")}
        {" · "}
        <span className="font-medium">{formatMoney(booking.totalPriceMinor, booking.currency)}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Link
          href={flightBookingRoutes.detail(booking.id)}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          View details
        </Link>
        {awaitingPayment && (
          <Link href={checkoutRoute(booking.id)} className={buttonVariants({ size: "sm" })}>
            Pay before {formatMoment(booking.paymentDeadline)}
          </Link>
        )}
      </div>
    </Card>
  );
}
