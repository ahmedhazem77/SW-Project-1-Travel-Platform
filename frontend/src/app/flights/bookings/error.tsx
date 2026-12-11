"use client";

import { BookingPageError } from "@/components/flight-bookings/page-error";

export default function Error({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <BookingPageError retry={retry} />;
}
