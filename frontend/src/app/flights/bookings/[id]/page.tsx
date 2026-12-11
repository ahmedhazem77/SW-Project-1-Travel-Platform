import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Download, Ticket } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BookingSeats } from "@/components/flight-bookings/booking-seats";
import {
  AbandonChangeButton,
  ChangeFlightDialog,
} from "@/components/flight-bookings/change-flight-dialog";
import { CancelBookingDialog } from "@/components/flight-bookings/cancel-booking-dialog";
import { FlightLeg, legLabel } from "@/components/flight-bookings/flight-leg";
import { RefundStatusList } from "@/components/flight-bookings/refund-status-placeholder";
import { CardsSkeleton, Notice } from "@/components/flight-bookings/states";
import { BookingStatusBadge } from "@/components/flight-bookings/status-badge";
import { getMyBooking, redirectIfLoggedOut } from "@/lib/flight-bookings/api.server";
import {
  formatDay,
  formatMoment,
  formatMoney,
  PASSENGER_LABELS,
  plural,
} from "@/lib/flight-bookings/format";
import { checkoutRoute, flightBookingRoutes } from "@/lib/flight-bookings/routes";
import type { FlightBookingDetail } from "@/lib/flight-bookings/types";

/*
 * Rendering: dynamic SSR (project PDF §9). Private booking data whose status
 * changes with payment, cancellation and refunds, so it renders per request.
 * Member 4's checkout confirmation page links back here.
 */

export const metadata: Metadata = {
  title: "Flight booking",
  robots: { index: false, follow: false },
};

export default function BookingDetailPage(props: PageProps<"/flights/bookings/[id]">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <Link href={flightBookingRoutes.list} className="text-sm text-primary hover:underline">
        ← My flight bookings
      </Link>
      <Suspense fallback={<CardsSkeleton count={3} label="Loading your booking" />}>
        <BookingDetail params={props.params} />
      </Suspense>
    </main>
  );
}

async function BookingDetail({ params }: Pick<PageProps<"/flights/bookings/[id]">, "params">) {
  const { id } = await params;
  const result = await getMyBooking(id);
  redirectIfLoggedOut(result, flightBookingRoutes.detail(id));

  if (!result.ok) {
    return (
      <Notice kind="error" title="This booking could not be loaded">
        The booking service is not responding. Please try again in a moment.
      </Notice>
    );
  }
  if (!result.data) notFound();
  return <BookingView booking={result.data} now={result.at} />;
}

function BookingView({ booking, now }: { booking: FlightBookingDetail; now: number }) {
  const deadlinePassed = Date.parse(booking.paymentDeadline) <= now;
  const departed = Date.parse(booking.legs[0].departureUtc) <= now;
  const hasTicket = booking.status === "confirmed" || booking.status === "completed";
  const canCancel = booking.status === "confirmed" && !departed;
  const canChange = canCancel && !booking.pendingChange;
  const seatsEditable =
    !departed &&
    (booking.status === "confirmed" || (booking.status === "pending_payment" && !deadlinePassed));
  const changePending =
    booking.pendingChange && Date.parse(booking.pendingChange.paymentDeadline) > now
      ? booking.pendingChange
      : null;

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-3xl font-bold tracking-tight">Booking {booking.bookingReference}</h1>
          <p className="text-sm text-muted-foreground">
            Booked on {formatDay(booking.createdAt)}
            {booking.confirmedAt && ` · confirmed ${formatMoment(booking.confirmedAt)}`}
          </p>
        </div>
        <BookingStatusBadge status={booking.status} />
      </header>

      {booking.status === "pending_payment" &&
        (deadlinePassed ? (
          <Notice kind="warning" title="The payment time has run out">
            This booking was not paid in time and its seats are being released.
          </Notice>
        ) : (
          <Notice kind="info" title="Waiting for payment">
            Pay before {formatMoment(booking.paymentDeadline)} or the booking expires.
            <div className="mt-3">
              <Link href={checkoutRoute(booking.id)} className={buttonVariants({ size: "sm" })}>
                Continue to payment
              </Link>
            </div>
          </Notice>
        ))}

      {booking.status === "expired" && (
        <Notice kind="warning" title="This booking expired">
          It was not paid before the deadline, so the seats were released.
        </Notice>
      )}

      {booking.cancellation && (
        <Notice
          kind={booking.cancellation.cancelledBy === "airline" ? "warning" : "info"}
          title={
            booking.cancellation.cancelledBy === "airline"
              ? "The airline cancelled this flight"
              : "You cancelled this booking"
          }
        >
          <p>
            Cancelled {formatMoment(booking.cancellation.cancelledAt)}.{" "}
            {booking.cancellation.refundAmountMinor > 0
              ? `Refund: ${formatMoney(booking.cancellation.refundAmountMinor, booking.currency)} (${booking.cancellation.refundPercent}%).`
              : "No refund is due under the cancellation policy."}
          </p>
          {booking.refund?.deliveryStatus === "pending" && booking.refunds.length === 0 && (
            <p className="mt-1">The refund request is being sent to the payment service.</p>
          )}
        </Notice>
      )}

      {changePending && (
        <Notice kind="info" title="Flight change waiting for payment">
          Pay {formatMoney(changePending.quote.differenceMinor, changePending.quote.currency)} before{" "}
          {formatMoment(changePending.paymentDeadline)} to move to flight{" "}
          {changePending.quote.flightNumber}. Until then your current flight stays valid.
          <div className="mt-3 flex gap-2">
            <Link href={checkoutRoute(changePending.id)} className={buttonVariants({ size: "sm" })}>
              Pay the difference
            </Link>
            <AbandonChangeButton bookingId={booking.id} />
          </div>
        </Notice>
      )}

      {booking.changes.length > 0 && (
        <Notice kind="success" title="Flight changed">
          {booking.changes.map((c) => (
            <p key={c.changeId}>
              {formatMoment(c.changedAt)}: moved from {c.fromFlightNumber} (
              {formatMoment(c.fromDepartureUtc)}).{" "}
              {c.differenceMinor > 0
                ? `Paid ${formatMoney(c.differenceMinor, booking.currency)} more.`
                : c.differenceMinor < 0
                  ? `Refunded ${formatMoney(-c.differenceMinor, booking.currency)}.`
                  : "No price difference."}
            </p>
          ))}
        </Notice>
      )}

      <RefundStatusList refunds={booking.refunds} />

      {(hasTicket || canCancel) && (
        <div className="flex flex-wrap gap-3">
          {hasTicket && (
            <>
              <Link href={flightBookingRoutes.ticket(booking.id)} className={buttonVariants()}>
                <Ticket aria-hidden="true" />
                View e-ticket
              </Link>
              <a
                href={flightBookingRoutes.ticketPdf(booking.id)}
                download
                className={buttonVariants({ variant: "outline" })}
              >
                <Download aria-hidden="true" />
                Download PDF
              </a>
            </>
          )}
          {canCancel && (
            <CancelBookingDialog bookingId={booking.id} reference={booking.bookingReference} />
          )}
        </div>
      )}

      <Card className="gap-5 p-5">
        <h2 className="text-lg font-semibold">Flights</h2>
        {booking.legs.map((leg, index) => (
          <div key={`${leg.flightId}-${index}`} className="grid gap-2">
            <FlightLeg
              leg={{
                label: legLabel(index, booking.legs.length),
                airline: leg.airlineName,
                flightNumber: leg.flightNumber,
                cabinClass: leg.cabinClass,
                origin: leg.origin,
                destination: leg.destination,
                departureUtc: leg.departureUtc,
                arrivalUtc: leg.arrivalUtc,
              }}
            />
            {canChange && (
              <div>
                <ChangeFlightDialog
                  bookingId={booking.id}
                  legIndex={index}
                  flightNumber={leg.flightNumber}
                  departureLocalDate={leg.departureLocal.slice(0, 10)}
                />
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Included baggage: {plural(leg.policy.freeBags, "bag")} up to {leg.policy.maxBagKg} kg
              each per passenger (not for infants).
            </p>
          </div>
        ))}
      </Card>

      <Card className="gap-3 p-5">
        <h2 className="text-lg font-semibold">Passengers</h2>
        <ul className="grid gap-3">
          {booking.passengers.map((p, index) => {
            const extras = booking.baggage.filter((b) => b.passengerIndex === index);
            return (
              <li key={p.id} className="grid gap-0.5 border-b border-border pb-3 last:border-0 last:pb-0">
                <p className="font-medium">{p.fullName}</p>
                <p className="text-sm text-muted-foreground">
                  {PASSENGER_LABELS[p.type]} · born {formatDay(p.dateOfBirth)} · document{" "}
                  {p.documentNumber}
                </p>
                {extras.map((b) => (
                  <p key={b.legIndex} className="text-sm">
                    {plural(b.extraBags, "extra bag")} on {booking.legs[b.legIndex]?.flightNumber} ·{" "}
                    {formatMoney(b.priceMinor, booking.currency)}
                  </p>
                ))}
              </li>
            );
          })}
        </ul>
      </Card>

      {(booking.status === "confirmed" || booking.status === "pending_payment") && (
        <BookingSeats booking={booking} editable={seatsEditable} />
      )}

      <Card className="gap-3 p-5">
        <h2 className="text-lg font-semibold">Price</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt>Fare</dt>
          <dd className="text-right tabular-nums">{formatMoney(booking.fareTotalMinor, booking.currency)}</dd>
          <dt>Extra baggage</dt>
          <dd className="text-right tabular-nums">{formatMoney(booking.baggageTotalMinor, booking.currency)}</dd>
          <dt className="font-semibold">Total</dt>
          <dd className="text-right font-semibold tabular-nums">
            {formatMoney(booking.totalPriceMinor, booking.currency)}
          </dd>
        </dl>
      </Card>
    </>
  );
}
