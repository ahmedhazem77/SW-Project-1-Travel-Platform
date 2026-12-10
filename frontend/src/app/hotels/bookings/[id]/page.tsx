import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RefundStatusList } from "@/components/payments/refund-status-badge";
import { CardsSkeleton, Notice } from "@/components/flight-bookings/states";
import { CancelHotelBookingDialog } from "@/features/hotels/cancel-dialog";
import { ReviewForm } from "@/features/hotels/review-form";
import { HotelStatusBadge } from "@/features/hotels/status-badge";
import { findMyReview, getMyHotelBooking, getViewer, redirectIfLoggedOut } from "@/lib/hotels/api.server";
import { formatDay, formatMoment, formatMoney, formatStayDate, plural } from "@/lib/hotels/format";
import { hotelCheckoutRoute, hotelRoutes } from "@/lib/hotels/routes";
import { nightsBetween, todayIn } from "@/lib/hotels/rules";
import type { HotelBookingDetail } from "@/lib/hotels/types";

/*
 * Rendering: dynamic SSR. Private booking data whose status changes with
 * payment, cancellation and refunds, so it renders per request.
 */

export const metadata: Metadata = {
  title: "Hotel booking",
  robots: { index: false, follow: false },
};

export default function HotelBookingDetailPage(props: PageProps<"/hotels/bookings/[id]">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <Link href={hotelRoutes.bookings} className="text-sm text-primary hover:underline">
        ← My hotel bookings
      </Link>
      <Suspense fallback={<CardsSkeleton count={3} label="Loading your booking" />}>
        <BookingDetail params={props.params} />
      </Suspense>
    </main>
  );
}

async function BookingDetail({ params }: Pick<PageProps<"/hotels/bookings/[id]">, "params">) {
  const { id } = await params;
  const result = await getMyHotelBooking(id);
  redirectIfLoggedOut(result, hotelRoutes.booking(id));
  if (!result.ok) {
    return (
      <Notice kind="error" title="This booking could not be loaded">
        The booking service is not responding. Please try again in a moment.
      </Notice>
    );
  }
  if (!result.data) notFound();
  const booking = result.data;

  let review = null;
  if (booking.status === "completed") {
    const viewer = await getViewer();
    if (viewer.ok) review = await findMyReview(booking.hotelId, viewer.data.id, booking.checkOut.slice(0, 7));
  }
  return <BookingView booking={booking} now={result.at} review={review} />;
}

function BookingView({
  booking,
  now,
  review,
}: {
  booking: HotelBookingDetail;
  now: number;
  review: Awaited<ReturnType<typeof findMyReview>>;
}) {
  const { terms } = booking;
  const awaitingPayment = booking.status === "pending" && Date.parse(booking.holdExpiresAt) > now;
  const canCancel = booking.status === "confirmed" && booking.checkIn > todayIn(terms.timeZone);
  const ref = booking.reference ?? booking.id.slice(-8).toUpperCase();

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-3xl font-bold tracking-tight">{terms.hotelName}</h1>
          <p className="text-sm text-muted-foreground">
            Booking {ref} · booked on {formatDay(booking.createdAt)}
          </p>
          <p className="text-sm text-muted-foreground">{terms.address}</p>
        </div>
        <HotelStatusBadge status={booking.status} />
      </header>

      {awaitingPayment && (
        <Notice kind="info" title="Payment required">
          Pay before {formatMoment(booking.holdExpiresAt)} to keep your rooms.{" "}
          <Link href={hotelCheckoutRoute(booking.id)} className={buttonVariants({ size: "sm" })}>
            Pay now
          </Link>
        </Notice>
      )}
      {booking.status === "expired" && (
        <Notice kind="error" title="This booking expired">
          The payment deadline passed and the rooms were released. Search again to make a new booking.
        </Notice>
      )}

      <Card className="gap-3 p-5">
        <h2 className="text-lg font-semibold">Stay</h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Check-in</dt>
            <dd className="font-medium">{formatStayDate(booking.checkIn)} from {terms.checkInTime}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Check-out</dt>
            <dd className="font-medium">{formatStayDate(booking.checkOut)} by {terms.checkOutTime}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Length</dt>
            <dd className="font-medium">{plural(nightsBetween(booking.checkIn, booking.checkOut), "night")}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Guests</dt>
            <dd className="font-medium">{plural(booking.guestCount, "guest")}</dd>
          </div>
        </dl>
      </Card>

      <Card className="gap-3 p-5">
        <h2 className="text-lg font-semibold">Rooms</h2>
        <ul className="grid gap-3">
          {terms.rooms.map((room) => (
            <li key={room.roomId} className="flex flex-wrap justify-between gap-2 border-b pb-3 text-sm last:border-0 last:pb-0">
              <div>
                <p className="font-medium">Room {room.roomNumber} · {room.type}</p>
                <p className="text-muted-foreground">
                  {plural(room.adults, "adult")}
                  {room.childrenAges.length > 0 && `, ${plural(room.childrenAges.length, "child")}`}
                </p>
              </div>
              <p>{formatMoney(room.nightlyPrice, booking.currency)} / night</p>
            </li>
          ))}
        </ul>
        <p className="flex justify-between border-t pt-3 font-semibold">
          <span>Total</span>
          <span>{formatMoney(booking.total, booking.currency)}</span>
        </p>
        {booking.refunds.length > 0 && <RefundStatusList refunds={booking.refunds} />}
      </Card>

      <Card className="gap-3 p-5">
        <h2 className="text-lg font-semibold">Cancellation policy</h2>
        {terms.tiers.length === 0 ? (
          <p className="text-sm text-muted-foreground">No refund is given for cancellations.</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {[...terms.tiers].sort((a, b) => b.daysBefore - a.daysBefore).map((t) => (
              <li key={t.daysBefore} className="flex justify-between gap-2">
                <span>{t.daysBefore === 0 ? "Any time before check-in" : `At least ${plural(t.daysBefore, "day")} before check-in`}</span>
                <span className="font-medium">{t.refundPercent}% refund</span>
              </li>
            ))}
          </ul>
        )}
        {booking.cancellation && (
          <p className="text-sm">
            Cancelled: refund {formatMoney(booking.cancellation.refundAmount, booking.cancellation.currency)} ({booking.cancellation.refundPercent}%).
          </p>
        )}
        {canCancel && (
          <div>
            <CancelHotelBookingDialog bookingId={booking.id} reference={ref} />
          </div>
        )}
      </Card>

      {booking.status === "completed" && (
        <Card className="gap-3 p-5">
          <h2 className="text-lg font-semibold">Your review</h2>
          <ReviewForm bookingId={booking.id} review={review} />
        </Card>
      )}
    </>
  );
}
