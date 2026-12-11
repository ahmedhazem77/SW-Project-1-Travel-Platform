import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AirlineProfileForm } from "@/features/airline-dashboard/profile-form";
import type { Airline } from "@/features/airline-dashboard/types";
import { getAssignedProviderId, loadForModerator } from "@/features/moderator-dashboard/server";
import { LoadError, NoProvider } from "@/features/moderator-dashboard/states";

async function Content() {
  const airlineId = await getAssignedProviderId("airline");
  if (!airlineId) return <NoProvider kind="airline" />;
  const { data, error } = await loadForModerator<Airline>(`/airlines/${airlineId}`, "/airline/dashboard");
  if (!data) return <LoadError message={error} href="/airline/dashboard" />;
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Status: <span className="capitalize">{data.status}</span>
      </p>
      <AirlineProfileForm airline={data} />
    </>
  );
}

export default function AirlineDashboardPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Airline profile</h1>
      <Suspense fallback={<Skeleton className="h-80 w-full max-w-xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}
