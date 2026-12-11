import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarView } from "@/features/hotel-dashboard/calendar-view";
import type { Room } from "@/features/hotel-dashboard/types";
import { getAssignedProviderId, loadForModerator } from "@/features/moderator-dashboard/server";
import { EmptyState, LoadError, NoProvider } from "@/features/moderator-dashboard/states";

async function Content() {
  const hotelId = await getAssignedProviderId("hotel");
  if (!hotelId) return <NoProvider kind="hotel" />;
  const { data, error } = await loadForModerator<Room[]>(`/hotels/${hotelId}/rooms`, "/hotel/calendar");
  if (!data) return <LoadError message={error} href="/hotel/calendar" />;
  if (data.length === 0) return <EmptyState>Add rooms first to see their calendar.</EmptyState>;
  return <CalendarView hotelId={hotelId} rooms={data} />;
}

export default function HotelCalendarPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Room status calendar</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Content />
      </Suspense>
    </div>
  );
}
