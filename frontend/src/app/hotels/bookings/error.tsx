"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/flight-bookings/states";
import { hotelRoutes } from "@/lib/hotels/routes";

export default function Error({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-4 px-4 py-8">
      <Notice kind="error" title="This page could not be loaded">
        The booking service is not responding. Please try again in a moment.
      </Notice>
      <div className="flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Link href={hotelRoutes.bookings} className={buttonVariants({ variant: "outline" })}>
          My hotel bookings
        </Link>
      </div>
    </main>
  );
}
