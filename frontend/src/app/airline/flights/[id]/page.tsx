import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CancelFlightButton } from "@/features/airline-dashboard/flight-actions";
import { CabinsManager, FlightTimesForm } from "@/features/airline-dashboard/flight-editor";
import { airportTime, type Flight } from "@/features/airline-dashboard/types";
import { loadForModerator } from "@/features/moderator-dashboard/server";
import { LINK_BUTTON, LoadError } from "@/features/moderator-dashboard/states";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data: flight, error } = await loadForModerator<Flight>(`/flights/${encodeURIComponent(id)}`, `/airline/flights/${encodeURIComponent(id)}`);
  if (!flight) return <LoadError message={error} href="/airline/flights" />;
  const scheduled = flight.status === "scheduled";
  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {flight.flightNumber} <Badge variant="outline" className="ml-1 align-middle capitalize">{flight.status}</Badge>
          </h1>
          <p className="text-sm text-muted-foreground">
            {flight.origin.iataCode} {airportTime(flight.departureLocal)} → {flight.destination.iataCode} {airportTime(flight.arrivalLocal)}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link className={LINK_BUTTON} href={`/airline/flights/${flight.id}/bookings`}>Bookings</Link>
          {scheduled && <CancelFlightButton flightId={flight.id} flightNumber={flight.flightNumber} />}
        </div>
      </header>
      {!scheduled && <p className="rounded-md border p-3 text-sm text-muted-foreground">Only scheduled flights can be edited.</p>}
      {scheduled && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">Times</h2>
          <FlightTimesForm flight={flight} />
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Cabins and prices</h2>
        <CabinsManager flight={flight} editable={scheduled} />
      </section>
    </div>
  );
}

export default function AirlineFlightPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Content params={params} />
    </Suspense>
  );
}
