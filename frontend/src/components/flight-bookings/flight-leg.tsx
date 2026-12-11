import { Plane } from "lucide-react";
import {
  CABIN_LABELS,
  durationBetween,
  formatAirportTime,
  formatDuration,
} from "@/lib/flight-bookings/format";
import type { CabinClass } from "@/lib/flight-bookings/types";

type Place = { iataCode: string; name: string; city?: string; timezone: string };

export type LegView = {
  label: string;
  airline: string;
  flightNumber: string;
  cabinClass: CabinClass;
  origin: Place;
  destination: Place;
  departureUtc: string;
  arrivalUtc: string;
};

function Stop({ place, utc, align }: { place: Place; utc: string; align: "start" | "end" }) {
  return (
    <div className={align === "end" ? "text-right" : undefined}>
      <p className="text-2xl font-semibold tracking-tight">{place.iataCode}</p>
      <p className="text-sm text-muted-foreground">{place.city ?? place.name}</p>
      <p className="text-sm">
        <time dateTime={utc}>{formatAirportTime(utc, place.timezone)}</time>
      </p>
    </div>
  );
}

/**
 * One flight of a trip. Times are shown in each airport's own time zone, as
 * on the e-ticket.
 */
export function FlightLeg({ leg }: { leg: LegView }) {
  return (
    <section aria-label={`${leg.label} flight`} className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <p className="font-medium">
          {leg.label} · {leg.airline} {leg.flightNumber}
        </p>
        <p className="text-muted-foreground">{CABIN_LABELS[leg.cabinClass]}</p>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Stop place={leg.origin} utc={leg.departureUtc} align="start" />
        <div className="grid justify-items-center text-xs text-muted-foreground">
          <Plane className="size-4" aria-hidden="true" />
          <span>{formatDuration(durationBetween(leg.departureUtc, leg.arrivalUtc))}</span>
        </div>
        <Stop place={leg.destination} utc={leg.arrivalUtc} align="end" />
      </div>
    </section>
  );
}

export function legLabel(index: number, total: number): string {
  if (total === 1) return "Flight";
  return index === 0 ? "Outbound" : "Return";
}
