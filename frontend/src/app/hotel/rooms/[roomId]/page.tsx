import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AvailabilityManager } from "@/features/hotel-dashboard/availability-manager";
import { getAssignedProviderId } from "@/features/moderator-dashboard/server";
import { NoProvider } from "@/features/moderator-dashboard/states";

async function Content({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const hotelId = await getAssignedProviderId("hotel");
  if (!hotelId) return <NoProvider kind="hotel" />;
  return <AvailabilityManager hotelId={hotelId} roomId={encodeURIComponent(roomId)} />;
}

export default function RoomAvailabilityPage({ params }: { params: Promise<{ roomId: string }> }) {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/hotel/rooms" className="text-sm text-muted-foreground hover:underline">← Rooms</Link>
        <h1 className="text-2xl font-semibold">Room availability</h1>
        <p className="text-sm text-muted-foreground">Open ranges make nights bookable. Blocked ranges (maintenance, owner use) take them off sale.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Content params={params} />
      </Suspense>
    </div>
  );
}
