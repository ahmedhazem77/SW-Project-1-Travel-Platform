import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { HotelProfileForm } from "@/features/hotel-dashboard/profile-form";
import type { Hotel } from "@/features/hotel-dashboard/types";
import { getAssignedProviderId, loadForModerator } from "@/features/moderator-dashboard/server";
import { LoadError, NoProvider } from "@/features/moderator-dashboard/states";

async function Content() {
  const hotelId = await getAssignedProviderId("hotel");
  if (!hotelId) return <NoProvider kind="hotel" />;
  const { data, error } = await loadForModerator<Hotel>(`/hotels/${hotelId}`, "/hotel/dashboard");
  if (!data) return <LoadError message={error} href="/hotel/dashboard" />;
  return <HotelProfileForm hotel={data} />;
}

export default function HotelDashboardPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Hotel profile</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-xl" />}>
        <Content />
      </Suspense>
    </div>
  );
}
