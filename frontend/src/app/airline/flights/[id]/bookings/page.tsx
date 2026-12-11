import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/admin/Pagination";
import { BookingsView } from "@/features/airline-dashboard/bookings-view";
import { airportTime, type Flight, type Manifest } from "@/features/airline-dashboard/types";
import { intParam, loadForModerator } from "@/features/moderator-dashboard/server";
import { LINK_BUTTON, LoadError } from "@/features/moderator-dashboard/states";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function Content({ params, searchParams }: Props) {
  const { id } = await params;
  const page = intParam((await searchParams).page);
  const base = `/airline/flights/${encodeURIComponent(id)}/bookings`;
  const [flight, manifest] = await Promise.all([
    loadForModerator<Flight>(`/flights/${encodeURIComponent(id)}`, base),
    loadForModerator<Manifest>(`/flights/${encodeURIComponent(id)}/bookings?page=${page}&limit=10`, base),
  ]);
  if (!flight.data || !manifest.data) return <LoadError message={flight.error ?? manifest.error ?? "Could not load bookings."} href={base} />;
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Bookings · {flight.data.flightNumber}</h1>
          <p className="text-sm text-muted-foreground">
            {flight.data.origin.iataCode} departs {airportTime(flight.data.departureLocal)} ({flight.data.origin.timezone}) ·{" "}
            {flight.data.destination.iataCode} arrives {airportTime(flight.data.arrivalLocal)} ({flight.data.destination.timezone})
          </p>
        </div>
        <div className="flex gap-2">
          <Link className={LINK_BUTTON} href={`/airline/flights/${id}`}>Flight details</Link>
          <a className={LINK_BUTTON} href={`/api/flights/${encodeURIComponent(id)}/passengers/export`} download>
            Export passengers (CSV)
          </a>
        </div>
      </header>
      <BookingsView manifest={manifest.data} />
      <Pagination page={page} totalPages={manifest.data.meta.totalPages} basePath={base} params={{}} />
    </div>
  );
}

export default function AirlineFlightBookingsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content {...props} />
    </Suspense>
  );
}
