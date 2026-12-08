import { formatMoney, REFUND_INFO, TONE_CLASSES } from "@/lib/flight-bookings/format";
import type { BookingRefund } from "@/lib/flight-bookings/types";
import { cn } from "@/lib/utils";

/**
 * TEMPORARY stand-in for Member 4's <RefundStatusBadge />. When theirs is on
 * develop, replace the one usage in app/flights/bookings/[id]/page.tsx with
 * it (same `refunds` list from GET /flight-bookings/:id) and delete this file.
 */
export function RefundStatusPlaceholder({ refunds }: { refunds: BookingRefund[] }) {
  if (refunds.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {refunds.map((refund) => {
        const info = REFUND_INFO[refund.status];
        return (
          <li
            key={refund.id}
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
              TONE_CLASSES[info.tone],
            )}
          >
            {info.label} · {formatMoney(refund.amountMinor, refund.currency)}
          </li>
        );
      })}
    </ul>
  );
}
