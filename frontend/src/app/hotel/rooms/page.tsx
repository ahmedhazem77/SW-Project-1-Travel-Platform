import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { RoomsManager } from "@/features/hotel-dashboard/rooms-manager";
import type { Hotel, Room } from "@/features/hotel-dashboard/types";
import { getAssignedProviderId, loadForModerator } from "@/features/moderator-dashboard/server";
import { LoadError, NoProvider } from "@/features/moderator-dashboard/states";

async function Content() {
  const hotelId = await getAssignedProviderId("hotel");
  if (!hotelId) return <NoProvider kind="hotel" />;
  const [hotel, rooms] = await Promise.all([
    loadForModerator<Hotel>(`/hotels/${hotelId}`, "/hotel/rooms"),
    loadForModerator<Room[]>(`/hotels/${hotelId}/rooms`, "/hotel/rooms"),
  ]);
  if (!hotel.data || !rooms.data) return <LoadError message={hotel.error ?? rooms.error ?? "Could not load rooms."} href="/hotel/rooms" />;
  return <RoomsManager hotelId={hotelId} currency={hotel.data.currency} rooms={rooms.data} />;
}

export default function HotelRoomsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Rooms</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content />
      </Suspense>
    </div>
  );
}
