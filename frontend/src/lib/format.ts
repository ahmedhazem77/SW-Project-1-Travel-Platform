import type { Role, UserStatus } from "@/lib/types";

export const ROLE_LABELS: Record<Role, string> = {
  traveler: "Traveler",
  hotel_moderator: "Hotel moderator",
  airline_moderator: "Airline moderator",
  admin: "Administrator",
};

export const STATUS_LABELS: Record<UserStatus, string> = {
  active: "Active",
  suspended: "Suspended",
  deactivated: "Deactivated",
};

export function formatDate(iso?: string): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(date);
}

export function formatDateTime(iso?: string): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  user_suspended: "Suspended account",
  user_reactivated: "Reactivated account",
  password_reset: "Reset password",
  moderator_created: "Created moderator",
  provider_deactivated: "Deactivated provider",
  provider_reactivated: "Reactivated provider",
  report_resolved: "Resolved report",
  content_hidden: "Hid content",
  content_deleted: "Deleted content",
};

export function shortId(id: string): string {
  return id.length > 8 ? `...${id.slice(-6)}` : id;
}

export const BOOKING_STATUS_LABELS: Record<string, string> = {
  pending_payment: "Pending payment",
  confirmed: "Confirmed",
  completed: "Completed",
  expired: "Expired",
  cancelled: "Cancelled",
};

// Amounts are in minor units (2 decimals).
export function formatMoney(amountMinor: number, currency: string): string {
  const amount = amountMinor / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

// "action_taken" -> "Action taken"
export function humanize(value: string): string {
  const text = value.replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "-";
}