import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Clock, MapPin } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/flight-bookings/pagination";
import { CardsSkeleton, EmptyState, Notice } from "@/components/flight-bookings/states";
import { ImageGallery } from "@/components/media/image-gallery";
import { FavouriteButton } from "@/components/favourites/favourite-button";
import { ReportButton } from "@/components/reports/report-button";
import { RatingSummary, Stars } from "@/features/hotels/rating";
import { RoomPicker } from "@/features/hotels/room-picker";
import { StayDatesForm } from "@/features/hotels/stay-dates-form";
import {
  getAvailableRooms,
  getHotelForStay,
  getHotelProfile,
  getHotelReviews,
} from "@/lib/hotels/api.server";
import { formatDay, plural, stayMonthLabel } from "@/lib/hotels/format";
import { hotelRoutes } from "@/lib/hotels/routes";
import { isIsoDate, nightsBetween, todayIn, toInt, validateStay } from "@/lib/hotels/rules";
import type { Hotel } from "@/lib/hotels/types";

/*
 * Rendering: the hotel profile used for metadata is cached for 60 seconds
 * (public, same for everyone). The page body is dynamic: rooms depend on the
 * searched dates and live availability, so it renders per request.
 */

export async function generateMetadata(props: PageProps<"/hotels/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const hotel = await getHotelProfile(id);
  if (!hotel) return { title: "Hotel not found", robots: { index: false } };
  const description = hotel.description.slice(0, 160);
  return {
    title: `${hotel.name} · ${hotel.starClass}-star hotel`,
    description,
    alternates: { canonical: hotelRoutes.detail(hotel.id) },
    openGraph: {
      type: "website",
      title: hotel.name,
      description,
      url: hotelRoutes.detail(hotel.id),
      images: hotel.photos.slice(0, 1).map((p) => ({ url: p.url })),
    },
  };
}

export default function HotelPage(props: PageProps<"/hotels/[id]">) {
  return (
    <main className="mx-auto grid w-full max-w-5xl content-start gap-6 px-4 py-8 sm:px-6">
      <Link href={hotelRoutes.search} className="text-sm text-primary hover:underline">
        ← Back to hotel search
      </Link>
      <Suspense fallback={<CardsSkeleton count={3} label="Loading hotel" />}>
        <HotelContent params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function HotelContent({ params, searchParams }: Pick<PageProps<"/hotels/[id]">, "params" | "searchParams">) {
  await connection();
  const { id } = await params;
  const q = await searchParams;
  const checkIn = first(q.checkIn) ?? "";
  const checkOut = first(q.checkOut) ?? "";
  const hasDates = Boolean(checkIn || checkOut);
  const stayErrors = hasDates ? validateStay(checkIn, checkOut, todayIn()) : {};
  const validStay = hasDates && Object.keys(stayErrors).length === 0 && isIsoDate(checkIn) && isIsoDate(checkOut);

  const result = await getHotelForStay(id, validStay ? checkIn : undefined, validStay ? checkOut : undefined);
  if (!result.ok) {
    return (
      <Notice kind="error" title="This hotel could not be loaded">
        The hotel service is not responding. Please try again in a moment.
      </Notice>
    );
  }
  if (!result.data) notFound();
  const hotel = result.data;
  const reviewPage = toInt(first(q.reviewPage), 1, 1);
  const extra: Record<string, string> = {};
  for (const key of ["guests", "roomCount"]) {
    const value = first(q[key]);
    if (value) extra[key] = value;
  }
  const returnQuery = new URLSearchParams({ ...extra, ...(hasDates ? { checkIn, checkOut } : {}) });
  const returnTo = `${hotelRoutes.detail(hotel.id)}${returnQuery.size ? `?${returnQuery}` : ""}`;

  return (
    <>
      <header className="grid gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight">{hotel.name}</h1>
          <FavouriteButton type="hotel" id={hotel.id} label={hotel.name} />
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span aria-label={`${hotel.starClass}-star hotel`}>{"★".repeat(hotel.starClass)} {hotel.starClass}-star</span>
          <span className="inline-flex items-center gap-1"><MapPin className="size-4" aria-hidden="true" />{hotel.address}</span>
        </p>
        <RatingSummary rating={hotel.rating} />
      </header>

      <ImageGallery images={hotel.photos} label={hotel.name} />

      <Card className="gap-4 p-5">
        <h2 className="text-lg font-semibold">About this hotel</h2>
        <p className="whitespace-pre-line break-words text-sm">{hotel.description}</p>
        {hotel.amenities.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-medium">Amenities</h3>
            <ul className="flex flex-wrap gap-2">
              {hotel.amenities.map((a) => (
                <li key={a} className="rounded-full border bg-muted/40 px-3 py-1 text-xs">{a}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-1"><Clock className="size-4" aria-hidden="true" />Check-in from {hotel.checkInTime}</span>
          <span className="inline-flex items-center gap-1"><Clock className="size-4" aria-hidden="true" />Check-out by {hotel.checkOutTime}</span>
          <span className="text-muted-foreground">Times in {hotel.timeZone}</span>
        </p>
      </Card>

      <CancellationPolicy hotel={hotel} />

      <section aria-labelledby="rooms-heading" className="grid gap-4">
        <h2 id="rooms-heading" className="text-2xl font-semibold">Rooms</h2>
        <Card className="p-4">
          <StayDatesForm path={hotelRoutes.detail(hotel.id)} checkIn={validStay ? checkIn : ""} checkOut={validStay ? checkOut : ""} extra={extra} />
        </Card>
        {hasDates && !validStay ? (
          <Notice kind="error" title="Please correct your dates">
            {[stayErrors.checkIn, stayErrors.checkOut].filter(Boolean).join(" ")}
          </Notice>
        ) : validStay ? (
          <Suspense fallback={<CardsSkeleton count={2} label="Loading rooms" />}>
            <Rooms hotel={hotel} checkIn={checkIn} checkOut={checkOut} returnTo={returnTo} />
          </Suspense>
        ) : (
          <EmptyState title="Choose your dates">Pick check-in and check-out dates to see the rooms you can book.</EmptyState>
        )}
      </section>

      <section aria-labelledby="reviews-heading" className="grid gap-4">
        <Suspense fallback={<CardsSkeleton count={2} label="Loading reviews" />}>
          <Reviews hotel={hotel} page={reviewPage} hrefFor={(p) => `${returnTo}${returnTo.includes("?") ? "&" : "?"}reviewPage=${p}#reviews-heading`} />
        </Suspense>
      </section>
    </>
  );
}

function CancellationPolicy({ hotel }: { hotel: Hotel }) {
  const tiers = [...hotel.tiers].sort((a, b) => b.daysBefore - a.daysBefore);
  return (
    <Card className="gap-3 p-5">
      <h2 className="text-lg font-semibold">Cancellation policy</h2>
      {tiers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No refund is given for cancellations.</p>
      ) : (
        <>
          <ul className="grid gap-2">
            {tiers.map((t) => (
              <li key={t.daysBefore} className="flex flex-wrap justify-between gap-2 border-b pb-2 text-sm last:border-0">
                <span>{t.daysBefore === 0 ? "Any time before check-in" : `At least ${plural(t.daysBefore, "day")} before check-in`}</span>
                <span className="font-medium">{t.refundPercent}% refund</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">If no tier applies, the refund is 0%.</p>
        </>
      )}
    </Card>
  );
}

async function Rooms({ hotel, checkIn, checkOut, returnTo }: { hotel: Hotel; checkIn: string; checkOut: string; returnTo: string }) {
  const result = await getAvailableRooms(hotel.id, checkIn, checkOut);
  if (!result.ok) {
    return (
      <Notice kind="error" title="Rooms could not be loaded">
        {result.status === 400 ? result.message : "The hotel service is not responding. Please try again in a moment."}
      </Notice>
    );
  }
  const nights = nightsBetween(checkIn, checkOut);
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {formatDay(checkIn)} to {formatDay(checkOut)} · {plural(nights, "night")} · {plural(result.data.length, "room")} free
      </p>
      <RoomPicker
        hotelId={hotel.id}
        rooms={result.data}
        checkIn={checkIn}
        checkOut={checkOut}
        nights={nights}
        currency={hotel.currency}
        returnTo={returnTo}
      />
    </>
  );
}

async function Reviews({ hotel, page, hrefFor }: { hotel: Hotel; page: number; hrefFor: (page: number) => string }) {
  const result = await getHotelReviews(hotel.id, page);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="reviews-heading" className="text-2xl font-semibold">Guest reviews</h2>
        <RatingSummary rating={hotel.rating} />
      </div>
      {!result.ok ? (
        <Notice kind="error" title="Reviews could not be loaded">Please try again in a moment.</Notice>
      ) : result.data.data.length === 0 ? (
        <EmptyState title="No reviews yet">Guests who complete a stay can leave a review.</EmptyState>
      ) : (
        <>
          <ul className="grid gap-3">
            {result.data.data.map((review) => (
              <li key={review.id}>
                <Card className="gap-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{review.reviewer.displayName ?? "Guest"}</p>
                      <p className="text-xs text-muted-foreground">
                        Stayed {stayMonthLabel(review.stayMonth)}
                        {review.editedAt && " · edited"}
                      </p>
                    </div>
                    <Stars value={review.rating} />
                  </div>
                  {review.comment && <p className="whitespace-pre-line break-words text-sm">{review.comment}</p>}
                  {review.reply && (
                    <div className="rounded-lg border-l-2 border-primary bg-muted/50 px-3 py-2 text-sm">
                      <p className="text-xs font-medium text-muted-foreground">Reply from the hotel</p>
                      <p className="whitespace-pre-line break-words">{review.reply.text}</p>
                    </div>
                  )}
                  <div className="-ml-2">
                    <ReportButton targetType="review" targetId={review.id} authorId={review.reviewer.id} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination page={result.data.page} totalPages={result.data.totalPages} hrefFor={hrefFor} />
        </>
      )}
    </>
  );
}
