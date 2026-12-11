"use client";

import { CircleAlert, CircleCheck, Clock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// PAY-03: show the status of a refund on a booking's details page.
// Members 3 (hotels) and 6 (flights) pass the `refunds` list they get from
// GET /hotel-bookings/:id or GET /flight-bookings/:id.

export type RefundStatus = "PENDING" | "REFUNDED" | "FAILED";

export type Refund = {
  id: string;
  status: RefundStatus;
  amountMinor: number; // money in cents: 30000 = 300.00
  currency: string;
  reason?: string;
};

// Green / amber / red are used only for status (team design rule).
const STATUS_STYLE: Record<
  RefundStatus,
  { label: string; className: string; Icon: typeof Clock }
> = {
  PENDING: {
    label: "Refund pending",
    className: "bg-amber-100 text-amber-800",
    Icon: Clock,
  },
  REFUNDED: {
    label: "Refunded",
    className: "bg-green-100 text-green-800",
    Icon: CircleCheck,
  },
  FAILED: {
    label: "Refund failed",
    className: "bg-red-100 text-red-800",
    Icon: CircleAlert,
  },
};

// 30000 + "USD" -> "$300.00"
export function formatMoney(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountMinor / 100);
}

type RefundStatusBadgeProps = {
  refund: Refund;
  className?: string;
};

// One refund -> one coloured badge, e.g. "Refunded $300.00"
export function RefundStatusBadge({ refund, className }: RefundStatusBadgeProps) {
  const style = STATUS_STYLE[refund.status] ?? STATUS_STYLE.PENDING;
  const { Icon } = style;

  return (
    <Badge className={cn(style.className, className)}>
      <Icon data-icon="inline-start" aria-hidden="true" />
      {style.label} {formatMoney(refund.amountMinor, refund.currency)}
    </Badge>
  );
}

type RefundStatusListProps = {
  refunds?: Refund[] | null;
  className?: string;
};

// A booking can have more than one refund; show one badge for each.
// Shows nothing when there are no refunds.
export function RefundStatusList({ refunds, className }: RefundStatusListProps) {
  if (!refunds || refunds.length === 0) return null;

  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {refunds.map((refund) => (
        <RefundStatusBadge key={refund.id} refund={refund} />
      ))}
    </div>
  );
}
