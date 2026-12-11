import { STATUS_INFO, TONE_CLASSES } from "@/lib/hotels/format";
import type { HotelBookingStatus } from "@/lib/hotels/types";
import { cn } from "@/lib/utils";

export function HotelStatusBadge({ status }: { status: HotelBookingStatus }) {
  const info = STATUS_INFO[status];
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium", TONE_CLASSES[info.tone])}>
      {info.label}
    </span>
  );
}
