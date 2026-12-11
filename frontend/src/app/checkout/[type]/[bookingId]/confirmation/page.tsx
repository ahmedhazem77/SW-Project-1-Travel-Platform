import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PaymentConfirmation } from "@/components/payments/payment-confirmation";
import { isBookingType } from "@/components/payments/payments-api";

// PAY-01 / HTL-17 / FLT-23: confirmation page shown after a successful payment.

export const metadata: Metadata = {
  title: "Booking confirmed | Travel Planning & Booking Platform",
  robots: { index: false },
};

export default function ConfirmationPage({
  params,
}: PageProps<"/checkout/[type]/[bookingId]/confirmation">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8">
      <Suspense fallback={<p className="text-muted-foreground">Loading...</p>}>
        <ConfirmationContent params={params} />
      </Suspense>
    </main>
  );
}

async function ConfirmationContent({
  params,
}: {
  params: PageProps<"/checkout/[type]/[bookingId]/confirmation">["params"];
}) {
  const { type, bookingId } = await params;
  if (!isBookingType(type)) notFound();
  return <PaymentConfirmation type={type} bookingId={bookingId} />;
}
