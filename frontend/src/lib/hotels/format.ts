import type { Tone } from "@/lib/flight-bookings/format";
import type { HotelBookingStatus } from "./types";

export { formatMoney, formatMoment, formatDay, plural, TONE_CLASSES } from "@/lib/flight-bookings/format";

export const STATUS_INFO: Record<HotelBookingStatus, { label: string; tone: Tone }> = {
  pending: { label: "Awaiting payment", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "success" },
  completed: { label: "Completed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "danger" },
  expired: { label: "Expired", tone: "neutral" },
};

/** A stay date (YYYY-MM-DD, hotel local), shown without time zone shifts. */
export function formatStayDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function formatRating(average: number | null | undefined): string {
  return average == null ? "No ratings yet" : average.toFixed(1);
}

export function stayMonthLabel(stayMonth: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(`${stayMonth}-01T00:00:00Z`),
  );
}
