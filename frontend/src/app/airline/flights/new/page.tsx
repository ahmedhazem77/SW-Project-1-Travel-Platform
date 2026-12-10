import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateFlightForm } from "@/features/airline-dashboard/flight-form";
import { getAssignedProviderId } from "@/features/moderator-dashboard/server";
import { NoProvider } from "@/features/moderator-dashboard/states";

async function Content() {
  const airlineId = await getAssignedProviderId("airline");
  if (!airlineId) return <NoProvider kind="airline" />;
  return <CreateFlightForm airlineId={airlineId} />;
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
