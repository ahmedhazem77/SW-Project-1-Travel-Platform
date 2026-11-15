import { ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Types } from 'mongoose';
import { Role } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';

/**
 * The e-ticket PDF (FLT-23) is built from Member 2's
 * FlightBookingsService.getETicket(id, actor). Their branch isn't merged into
 * this one yet, so the types below copy the parts of their ETicketResponseDto
 * and FlightActor that the PDF uses (same names, same types). Their service
 * already matches ETicketSource structurally, so connecting it is one line in
 * tickets.module.ts:
 *   { provide: ETicketSource, useExisting: FlightBookingsService }
 *
 * Member 2's getETicket does the access rules itself: 404 if the booking is
 * missing or not the actor's, 409 if it isn't confirmed.
 */

/** Member 2's role names (src/flights/flight-dependencies.ts). */
export type FlightRole = 'traveler' | 'airline_moderator' | 'admin';

export interface FlightActor {
  userId: Types.ObjectId;
  role: FlightRole;
}

export interface ETicketAirport {
  iataCode: string;
  name: string;
  city?: string;
  /** IANA time zone, e.g. "Africa/Cairo". */
  timezone: string;
}

export interface ETicketLeg {
  airlineName: string;
  airlineCode: string;
  flightNumber: string;
  cabinClass: string;
  origin: ETicketAirport;
  destination: ETicketAirport;
  departureUtc: Date;
  arrivalUtc: Date;
  policy: { freeBags: number; maxBagKg: number };
}

export interface ETicketPassenger {
  type: 'adult' | 'child' | 'infant';
  fullName: string;
}

export interface ETicketExtraBaggage {
  passengerIndex: number;
  legIndex: number;
  extraBags: number;
}

/** Subset of Member 2's ETicketResponseDto. */
export interface ETicketData {
  bookingReference: string;
  passengers: ETicketPassenger[];
  /** Outbound first, then the return leg. */
  legs: ETicketLeg[];
  baggage: ETicketExtraBaggage[];
  confirmedAt: Date;
}

export abstract class ETicketSource {
  abstract getETicket(id: string, actor: FlightActor): Promise<ETicketData>;
}

/**
 * TEMP until Member 2's branch is merged: fails closed with 503 instead of
 * inventing data.
 * TODO: { provide: ETicketSource, useExisting: FlightBookingsService }.
 */
@Injectable()
export class UnavailableETicketSource extends ETicketSource {
  async getETicket(_id: string, _actor: FlightActor): Promise<ETicketData> {
    throw new ServiceUnavailableException(
      'Flight booking data is not available yet (waiting for the flight bookings module)',
    );
  }
}

/**
 * Our role names -> Member 2's. TODO (Member 1): one shared role list for the
 * whole team ('user' here vs 'traveler' in flights).
 */
const FLIGHT_ROLES: Partial<Record<Role, FlightRole>> = {
  [Role.USER]: 'traveler',
  [Role.ADMIN]: 'admin',
  [Role.AIRLINE_MODERATOR]: 'airline_moderator',
};

export function toFlightActor(user: AuthUser): FlightActor {
  const role = FLIGHT_ROLES[user.role];
  if (!role) throw new ForbiddenException('This role has no access to flight bookings');
  return { userId: user.id, role };
}
