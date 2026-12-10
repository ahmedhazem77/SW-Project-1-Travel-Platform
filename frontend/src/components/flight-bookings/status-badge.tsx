import { STATUS_INFO, TONE_CLASSES } from "@/lib/flight-bookings/format";
import type { FlightBookingStatus } from "@/lib/flight-bookings/types";
import { cn } from "@/lib/utils";

export function BookingStatusBadge({ status }: { status: FlightBookingStatus }) {
  const info = STATUS_INFO[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
        TONE_CLASSES[info.tone],
      )}
    >
      {info.label}
    </span>
  );
}
