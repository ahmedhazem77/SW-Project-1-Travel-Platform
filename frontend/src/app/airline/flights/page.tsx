import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pagination } from "@/components/ui/admin/Pagination";
import { CancelFlightButton } from "@/features/airline-dashboard/flight-actions";
import { airportTime, duration, type Flight } from "@/features/airline-dashboard/types";
import { getAssignedProviderId, intParam, loadForModerator } from "@/features/moderator-dashboard/server";
import { EmptyState, LINK_BUTTON, LoadError, NoProvider, PRIMARY_LINK } from "@/features/moderator-dashboard/states";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Actions({ flight }: { flight: Flight }) {
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Link className={LINK_BUTTON} href={`/airline/flights/${flight.id}`}>
        {flight.status === "scheduled" ? "Edit" : "View"}
      </Link>
      <Link className={LINK_BUTTON} href={`/airline/flights/${flight.id}/bookings`}>Bookings</Link>
      {flight.status === "scheduled" && <CancelFlightButton flightId={flight.id} flightNumber={flight.flightNumber} />}
    </div>
  );
}

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const page = intParam((await searchParams).page);
  const airlineId = await getAssignedProviderId("airline");
  if (!airlineId) return <NoProvider kind="airline" />;
  const { data, error } = await loadForModerator<{ items: Flight[]; meta: { total: number; totalPages: number } }>(
    `/flights/airline/${airlineId}?page=${page}&limit=10`,
    "/airline/flights",
  );
  if (!data) return <LoadError message={error} href="/airline/flights" />;
  if (data.items.length === 0) {
    return <EmptyState>{page > 1 ? "No flights on this page." : "No flights yet. Create your first flight."}</EmptyState>;
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{data.meta.total} flight{data.meta.total === 1 ? "" : "s"}. Times are local to each airport.</p>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Flight</TableHead>
              <TableHead>Route</TableHead>
              <TableHead>Departs</TableHead>
              <TableHead>Arrives</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="font-medium">{f.flightNumber}</TableCell>
                <TableCell>{f.origin.iataCode} → {f.destination.iataCode}<br /><span className="text-xs text-muted-foreground">{duration(f.durationMinutes)}</span></TableCell>
                <TableCell>{airportTime(f.departureLocal)}<br /><span className="text-xs text-muted-foreground">{f.origin.timezone}</span></TableCell>
                <TableCell>{airportTime(f.arrivalLocal)}<br /><span className="text-xs text-muted-foreground">{f.destination.timezone}</span></TableCell>
                <TableCell><Badge variant="outline" className="capitalize">{f.status}</Badge></TableCell>
                <TableCell><Actions flight={f} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="space-y-3 md:hidden">
        {data.items.map((f) => (
          <li key={f.id} className="space-y-2 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{f.flightNumber} · {f.origin.iataCode} → {f.destination.iataCode}</p>
              <Badge variant="outline" className="capitalize">{f.status}</Badge>
            </div>
            <p className="text-sm">Departs {airportTime(f.departureLocal)}</p>
            <p className="text-sm">Arrives {airportTime(f.arrivalLocal)}</p>
            <Actions flight={f} />
          </li>
        ))}
      </ul>
      <Pagination page={page} totalPages={data.meta.totalPages} basePath="/airline/flights" params={{}} />
    </div>
  );
}

export default function AirlineFlightsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Flights</h1>
        <Link href="/airline/flights/new" className={PRIMARY_LINK}>New flight</Link>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
