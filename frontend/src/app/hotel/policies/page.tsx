import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { HotelPoliciesForm } from "@/features/hotel-dashboard/policies-form";
import type { Hotel } from "@/features/hotel-dashboard/types";
import { getAssignedProviderId, loadForModerator } from "@/features/moderator-dashboard/server";
import { LoadError, NoProvider } from "@/features/moderator-dashboard/states";

async function Content() {
  const hotelId = await getAssignedProviderId("hotel");
  if (!hotelId) return <NoProvider kind="hotel" />;
  const { data, error } = await loadForModerator<Hotel>(`/hotels/${hotelId}`, "/hotel/policies");
  if (!data) return <LoadError message={error} href="/hotel/policies" />;
  return <HotelPoliciesForm hotel={data} />;
}

export default function HotelPoliciesPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Check-in, check-out and cancellation</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}
