import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ReviewReplies } from "@/features/hotel-dashboard/review-replies";
import { getAssignedProviderId, intParam, loadForModerator } from "@/features/moderator-dashboard/server";
import { LoadError, NoProvider } from "@/features/moderator-dashboard/states";
import type { Paginated, Review } from "@/lib/hotels/types";

async function Content({ page }: { page: number }) {
  const hotelId = await getAssignedProviderId("hotel");
  if (!hotelId) return <NoProvider kind="hotel" />;
  const { data, error } = await loadForModerator<Paginated<Review>>(
    `/hotels/${hotelId}/reviews?page=${page}&limit=10`,
    "/hotel/reviews",
  );
  if (!data) return <LoadError message={error} href="/hotel/reviews" />;
  return <ReviewReplies reviews={data.data} page={data.page} totalPages={data.totalPages} />;
}

export default async function HotelReviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const page = intParam((await searchParams).page);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Guest reviews</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-2xl" />}>
        <Content page={page} />
      </Suspense>
    </div>
  );
}
