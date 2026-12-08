"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { flightBookingRoutes } from "@/lib/flight-bookings/routes";
import { Notice } from "./states";

/** Shared body of the error.tsx files of the flight booking pages. */
export function BookingPageError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-4 px-4 py-8">
      <Notice kind="error" title="This page could not be loaded">
        The booking service is not responding. Please try again in a moment.
      </Notice>
      <div className="flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Link href={flightBookingRoutes.list} className={buttonVariants({ variant: "outline" })}>
          My flight bookings
        </Link>
      </div>
    </main>
  );
}
