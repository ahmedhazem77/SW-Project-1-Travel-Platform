"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleCheck, LoaderCircle } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError } from "@/lib/api";
import { formatMoney } from "@/components/payments/refund-status-badge";
import {
  getCheckoutBooking,
  type BookingType,
  type CheckoutBooking,
} from "@/components/payments/payments-api";

// The owners' booking details pages (agreed with Members 6 and 3).
// TODO: confirm the hotel path with Member 3.
const BOOKING_DETAILS_PATH: Record<BookingType, (id: string) => string> = {
  flight: (id) => `/flights/bookings/${id}`,
  hotel: (id) => `/hotels/bookings/${id}`,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The booking becomes "confirmed" a moment after Stripe verifies the payment,
// so we check a few times before showing the result.
async function loadConfirmed(type: BookingType, id: string) {
  let booking = await getCheckoutBooking(type, id);
  for (let i = 0; i < 10 && booking.status === "pending"; i++) {
    await sleep(2000);
    booking = await getCheckoutBooking(type, id);
  }
  return booking;
}

type PaymentConfirmationProps = {
  type: BookingType;
  bookingId: string;
};

export function PaymentConfirmation({ type, bookingId }: PaymentConfirmationProps) {
  const [booking, setBooking] = useState<CheckoutBooking | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadConfirmed(type, bookingId)
      .then((b) => {
        if (active) setBooking(b);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof ApiError ? err.message : "Could not load the booking.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [type, bookingId]);

  if (error) {
    return (
      <Card>
        <CardContent className="py-6 text-sm text-red-700">{error}</CardContent>
      </Card>
    );
  }

  if (!booking) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground">
        <LoaderCircle className="size-4" aria-hidden="true" />
        Confirming your booking...
      </p>
    );
  }

  const confirmed =
    booking.status === "confirmed" || booking.status === "completed";

  return (
    <Card>
      <CardContent className="flex flex-col items-start gap-4 py-6">
        {confirmed ? (
          <>
            <CircleCheck className="size-10 text-green-600" aria-hidden="true" />
            <h1 className="text-2xl font-semibold">Booking confirmed</h1>
            <p className="text-sm text-muted-foreground">
              Your payment was successful. A notification with the details has
              been sent to you.
            </p>
          </>
        ) : (
          <>
            <LoaderCircle
              className="size-10 text-amber-600"
              aria-hidden="true"
            />
            <h1 className="text-2xl font-semibold">Payment being verified</h1>
            <p className="text-sm text-muted-foreground">
              Your booking is currently {booking.status}. Please check your
              booking again in a moment.
            </p>
          </>
        )}

        <dl className="grid w-full grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg border border-border p-4 text-sm">
          <dt className="text-muted-foreground">Booking</dt>
          <dd className="font-medium">{booking.title}</dd>
          {booking.reference && (
            <>
              <dt className="text-muted-foreground">Reference</dt>
              <dd className="font-mono font-medium">{booking.reference}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Amount paid</dt>
          <dd className="font-medium">
            {formatMoney(booking.amountMinor, booking.currency)}
          </dd>
        </dl>

        <div className="flex flex-wrap gap-2">
          <Link
            href={BOOKING_DETAILS_PATH[type](booking.detailsId ?? booking.id)}
            className={buttonVariants()}
          >
            View booking
          </Link>
          {type === "flight" && (
            <Link
              href={`/flights/bookings/${booking.detailsId ?? booking.id}/ticket`}
              className={buttonVariants({ variant: "outline" })}
            >
              View e-ticket
            </Link>
          )}
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            Back to home
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
