import { toLocalTime } from './local-time';
import type { ETicketAirport, ETicketData, ETicketLeg } from './member2.ports';

/** What the e-ticket PDF prints, built from Member 2's e-ticket data. */
export interface TicketAirportView {
  iataCode: string;
  name: string;
  timezone: string;
  /** Local wall-clock time at this airport, "YYYY-MM-DDTHH:mm". */
  localTime: string;
  utcOffset: string;
  /** e.g. "14:30, Tue 1 Dec 2026 (Africa/Cairo, UTC+02:00)" */
  display: string;
}

export interface TicketSegmentView {
  number: number;
  flightNumber: string;
  airline: { name: string; iataCode: string };
  departure: TicketAirportView;
  arrival: TicketAirportView;
  cabinClass: string;
  baggage: string;
}

export interface ETicketView {
  reference: string;
  /** Payment confirmation time, UTC ISO string. */
  issuedAt: string;
  passengers: { name: string; type: string }[];
  segments: TicketSegmentView[];
}

function airportView(a: ETicketAirport, instant: Date): TicketAirportView {
  const t = toLocalTime(new Date(instant), a.timezone);
  return {
    iataCode: a.iataCode,
    name: a.name,
    timezone: a.timezone,
    localTime: t.local,
    utcOffset: t.utcOffset,
    display: t.display,
  };
}

/** "1 x 23 kg checked bag per passenger; +1 extra bag" */
export function describeBaggage(leg: ETicketLeg, extraBags: number): string {
  const { freeBags, maxBagKg } = leg.policy;
  const parts = [
    freeBags > 0
      ? `${freeBags} x ${maxBagKg} kg checked bag${freeBags > 1 ? 's' : ''} per passenger`
      : 'No free checked bags',
  ];
  if (extraBags > 0) parts.push(`+${extraBags} extra bag${extraBags > 1 ? 's' : ''}`);
  return parts.join('; ');
}

export function toETicketView(data: ETicketData): ETicketView {
  return {
    reference: data.bookingReference,
    issuedAt: new Date(data.confirmedAt).toISOString(),
    passengers: data.passengers.map((p) => ({ name: p.fullName, type: p.type })),
    segments: data.legs.map((leg, i) => ({
      number: i + 1,
      flightNumber: leg.flightNumber,
      airline: { name: leg.airlineName, iataCode: leg.airlineCode },
      departure: airportView(leg.origin, leg.departureUtc),
      arrival: airportView(leg.destination, leg.arrivalUtc),
      cabinClass: leg.cabinClass,
      baggage: describeBaggage(
        leg,
        data.baggage.filter((b) => b.legIndex === i).reduce((sum, b) => sum + b.extraBags, 0),
      ),
    })),
  };
}
