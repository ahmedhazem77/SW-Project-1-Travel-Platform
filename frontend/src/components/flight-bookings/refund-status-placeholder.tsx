"use client";

import { formatMoney, REFUND_INFO, TONE_CLASSES } from "@/lib/flight-bookings/format";
import { cn } from "@/lib/utils";

/*
 * TEMPORARY stand-in for Member 4's RefundStatusList
 * (@/components/payments/refund-status-badge), with the same name, props and
 * behaviour. When theirs is on develop, change the import in
 * app/flights/bookings/[id]/page.tsx to
 *   import { RefundStatusList } from "@/components/payments/refund-status-badge";
 * and delete this file.
 */

export type RefundStatus = "PENDING" | "REFUNDED" | "FAILED";

export type Refund = {
  id: string;
  status: RefundStatus;
  amountMinor: number;
  currency: string;
  reason?: string;
};

/** One badge per refund; renders nothing when the list is empty. */
export function RefundStatusList({
  refunds,
  className,
}: {
  refunds?: Refund[] | null;
  className?: string;
}) {
  if (!refunds || refunds.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {refunds.map((refund) => {
        const info = REFUND_INFO[refund.status] ?? REFUND_INFO.PENDING;
        return (
          <span
            key={refund.id}
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
              TONE_CLASSES[info.tone],
            )}
          >
            {info.label} {formatMoney(refund.amountMinor, refund.currency)}
          </span>
        );
      })}
    </div>
  );
}
