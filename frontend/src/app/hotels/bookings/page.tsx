import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/flight-bookings/pagination";
import { CardsSkeleton, EmptyState, Notice } from "@/components/flight-bookings/states";
import { HotelStatusBadge } from "@/features/hotels/status-badge";
import { getMyHotelBookings, redirectIfLoggedOut } from "@/lib/hotels/api.server";
import { formatMoney, formatMoment, formatStayDate, plural } from "@/lib/hotels/format";
import { hotelCheckoutRoute, hotelRoutes } from "@/lib/hotels/routes";
import { isBookingGroup, toInt } from "@/lib/hotels/rules";
import type { BookingGroup, HotelBooking } from "@/lib/hotels/types";
import { cn } from "@/lib/utils";

/*
 * Rendering: dynamic SSR. Private, per-user data that changes with payments
 * and cancellations, so it renders per request.
 */

export const metadata: Metadata = {
  title: "My hotel bookings",
  robots: { index: false, follow: false },
};

const TABS: { group: BookingGroup | undefined; label: string }[] = [
  { group: undefined, label: "All" },
  { group: "upcoming", label: "Upcoming" },
  { group: "past", label: "Past" },
  { group: "cancelled", label: "Cancelled" },
];

const GROUP_ORDER: BookingGroup[] = ["upcoming", "past", "cancelled"];
const GROUP_LABEL: Record<BookingGroup, string> = { upcoming: "Upcoming", past: "Past", cancelled: "Cancelled" };

function listHref(group: BookingGroup | undefined, page = 1): string {
  const query = new URLSearchParams();
  if (group) query.set("group", group);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `${hotelRoutes.bookings}?${qs}` : hotelRoutes.bookings;
}

export default function MyHotelBookingsPage(props: PageProps<"/hotels/bookings">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">My hotel bookings</h1>
        <Link href={hotelRoutes.search} className={buttonVariants({ variant: "outline" })}>
          Search hotels
        </Link>
      </div>
      <Suspense fallback={<CardsSkeleton label="Loading your bookings" />}>
        <BookingList searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function BookingList({ searchParams }: Pick<PageProps<"/hotels/bookings">, "searchParams">) {
  const query = await searchParams;
  const rawGroup = first(query.group);
  const group = isBookingGroup(rawGroup) ? rawGroup : undefined;
  const page = toInt(first(query.page), 1, 1);

  const result = await getMyHotelBookings(group, page);
  redirectIfLoggedOut(result, listHref(group, page));

  return (
    <>
      <nav aria-label="Filter bookings" className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <Link
            key={tab.label}
            href={listHref(tab.group)}
            aria-current={tab.group === group ? "page" : undefined}
            className={cn(buttonVariants({ variant: tab.group === group ? "default" : "outline", size: "sm" }))}
          >
            {tab.label}
            {result.ok && ` (${tab.group ? result.data.groupCounts[tab.group] : result.data.total})`}
          </Link>
        ))}
      </nav>

      {!result.ok ? (
        <Notice kind="error" title="Your bookings could not be loaded">
          {result.status === 403
            ? "Only traveller accounts have hotel bookings."
            : "The booking service is not responding. Please try again in a moment."}
        </Notice>
      ) : result.data.total === 0 ? (
        <EmptyState title="No hotel bookings yet">
          <Link href={hotelRoutes.search} className="text-primary hover:underline">
            Find a hotel
          </Link>
        </EmptyState>
      ) : (
        <>
          {GROUP_ORDER.filter((g) => !group || g === group).map((g) => {
            const items = result.data.groups[g] ?? [];
            if (items.length === 0 && !group) return null;
            return (
              <section key={g} aria-labelledby={`group-${g}`} className="grid gap-3">
                <h2 id={`group-${g}`} className="text-xl font-semibold">
                  {GROUP_LABEL[g]}
                </h2>
                {items.length === 0 ? (
                  <EmptyState title={`No ${g} bookings`}>Nothing to show here.</EmptyState>
                ) : (
                  <ul className="grid gap-4">
                    {items.map((booking) => (
                      <li key={booking.id}>
                        <BookingCard booking={booking} now={result.at} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          <Pagination
            page={result.data.page}
            totalPages={Math.max(1, Math.ceil((group ? result.data.groupCounts[group] : result.data.total) / result.data.limit))}
            hrefFor={(p) => listHref(group, p)}
          />
          <p className="text-sm text-muted-foreground">{plural(result.data.total, "booking")} in total</p>
        </>
      )}
    </>
  );
}

function BookingCard({ booking, now }: { booking: HotelBooking; now: number }) {
  const awaitingPayment = booking.status === "pending" && Date.parse(booking.holdExpiresAt) > now;
  return (
    <Card className="gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={hotelRoutes.booking(booking.id)} className="text-lg font-semibold hover:underline">
            {booking.terms.hotelName}
          </Link>
          <p className="text-sm text-muted-foreground">
            {booking.reference ? `Ref. ${booking.reference} · ` : ""}
            {booking.terms.address}
          </p>
        </div>
        <HotelStatusBadge status={booking.status} />
      </div>
      <p className="text-sm">
        {formatStayDate(booking.checkIn)} to {formatStayDate(booking.checkOut)} · {plural(booking.roomIds.length, "room")} ·{" "}
        {plural(booking.guestCount, "guest")} ·{" "}
        <span className="font-medium">{formatMoney(booking.total, booking.currency)}</span>
      </p>
      {booking.terms.rooms?.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Rooms: {booking.terms.rooms.map((r) => `${r.roomNumber} (${r.type})`).join(", ")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href={hotelRoutes.booking(booking.id)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          View details
        </Link>
        {awaitingPayment && (
          <Link href={hotelCheckoutRoute(booking.id)} className={buttonVariants({ size: "sm" })}>
            Pay before {formatMoment(booking.holdExpiresAt)}
          </Link>
        )}
      </div>
    </Card>
  );
}
