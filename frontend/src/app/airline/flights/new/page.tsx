import { Suspense } from "react";
import { serverApiFetch } from "@/lib/api.server";
import type { Airport, AirportPage } from "@/features/itineraries/provider-search-api";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateFlightForm } from "@/features/airline-dashboard/flight-form";
import { getAssignedProviderId } from "@/features/moderator-dashboard/server";
import { NoProvider } from "@/features/moderator-dashboard/states";

async function Content() {
  const airlineId = await getAssignedProviderId("airline");
  if (!airlineId) return <NoProvider kind="airline" />;
  const airports: Airport[] = [];
  let airportError = "";
  try {
    for (let p = 1; ; p++) {
      const data = await serverApiFetch<AirportPage>(`/airports?page=${p}&limit=10`);
      airports.push(...data.items);
      if (p >= data.meta.totalPages) break;
    }
  } catch {
    airportError = "Unable to load airports. Refresh to retry.";
  }
  return <CreateFlightForm airlineId={airlineId} airports={airports} airportError={airportError} />;
}

export default function NewFlightPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">New flight</h1>
      <p className="text-sm text-muted-foreground">Times are entered in each airport&apos;s local time zone. Add cabins after creating the flight.</p>
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}
