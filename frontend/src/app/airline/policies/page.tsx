import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { BaggagePolicyForm, CancellationPolicyForm } from "@/features/airline-dashboard/policies-forms";
import type { Airline } from "@/features/airline-dashboard/types";
import { getAssignedProviderId, loadForModerator } from "@/features/moderator-dashboard/server";
import { LoadError, NoProvider } from "@/features/moderator-dashboard/states";

async function Content() {
  const airlineId = await getAssignedProviderId("airline");
  if (!airlineId) return <NoProvider kind="airline" />;
  const { data, error } = await loadForModerator<Airline>(`/airlines/${airlineId}`, "/airline/policies");
  if (!data) return <LoadError message={error} href="/airline/policies" />;
  return (
    <>
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Extra baggage</h2>
        <BaggagePolicyForm airline={data} />
      </section>
      <section className="space-y-3 border-t pt-6">
        <h2 className="text-lg font-medium">Cancellation refunds</h2>
        <CancellationPolicyForm airline={data} />
      </section>
    </>
  );
}

export default function AirlinePoliciesPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Policies</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}
