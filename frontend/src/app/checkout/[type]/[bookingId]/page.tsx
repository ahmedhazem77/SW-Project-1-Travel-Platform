import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CheckoutFlow } from "@/components/payments/checkout-flow";
import { isBookingType } from "@/components/payments/payments-api";

// PAY-01: /checkout/hotel/[bookingId] and /checkout/flight/[bookingId]
// Members 3 and 6 send the user here right after creating the booking.

export const metadata: Metadata = {
  title: "Checkout | Travel Planning & Booking Platform",
  robots: { index: false }, // private page, keep it out of search engines
};

export default function CheckoutPage({
  params,
}: PageProps<"/checkout/[type]/[bookingId]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8">
      <h1 className="text-2xl font-semibold">Checkout</h1>
      {/* Next 16 + Cache Components: params is read inside <Suspense>. */}
      <Suspense
        fallback={<p className="text-muted-foreground">Loading checkout...</p>}
      >
        <CheckoutContent params={params} />
      </Suspense>
    </main>
  );
}

async function CheckoutContent({
  params,
}: {
  params: PageProps<"/checkout/[type]/[bookingId]">["params"];
}) {
  const { type, bookingId } = await params;
  if (!isBookingType(type)) notFound(); // only "hotel" or "flight"
  return <CheckoutFlow type={type} bookingId={bookingId} />;
}
