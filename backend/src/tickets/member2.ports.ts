import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Types } from 'mongoose';

/**
 * What e-tickets (FLT-23) and the passenger export (FLT-29) need from Member 2
 * (flights / flight bookings), as agreed in the message sent to Member 2.
 * Member 6 never reads Member 2's collections: Member 2 returns these shapes,
 * so their schema can change freely.
 */

export type PassengerType = 'adult' | 'child' | 'infant';

export interface AirportPoint {
  iataCode: string;
  name: string;
  city: string | null;
  /** IANA time zone of the airport, e.g. "Africa/Cairo". */
  timezone: string;
  /** Departure/arrival instant (UTC). */
  time: Date;
}

export interface BaggageAllowance {
  cabinKg?: number;
  checkedPieces?: number;
  checkedKgPerPiece?: number;
  extraPieces?: number;
}

export interface ETicketData {
  bookingId: string;
  reference: string;
  ownerId: string;
  /** Member 2's status value; only CONFIRMED_BOOKING_STATUS gets an e-ticket. */
  status: string;
  /** When payment was verified. */
  confirmedAt: Date | null;
  passengers: { firstName: string; lastName: string; type: PassengerType }[];
  /** Outbound first, then the return leg (and any connections). */
  segments: {
    flightNumber: string;
    airline: { name: string; iataCode: string };
    departure: AirportPoint;
    arrival: AirportPoint;
    cabinClass: string;
    baggage: BaggageAllowance;
  }[];
}

export interface FlightPassengersData {
  flight: {
    id: string;
    flightNumber: string;
    airlineId: string;
    departureTime: Date;
    origin: string;
    destination: string;
  };
  passengers: {
    bookingReference: string;
    firstName: string;
    lastName: string;
    type: PassengerType;
    cabinClass: string;
    /** Human-readable, e.g. "1 x 23 kg + 1 extra". */
    baggage: string;
    bookingStatus: string;
  }[];
}

/**
 * Member 2's status value meaning "confirmed (payment verified)".
 * TODO: confirm the exact value with Member 2.
 */
export const CONFIRMED_BOOKING_STATUS = 'confirmed';

export abstract class FlightTicketSource {
  /** null when the booking doesn't exist. */
  abstract getETicketData(bookingId: Types.ObjectId): Promise<ETicketData | null>;
  /** null when the flight doesn't exist. */
  abstract getFlightPassengers(flightId: Types.ObjectId): Promise<FlightPassengersData | null>;
}

export abstract class AirlineModeratorCheck {
  /** Is this user the assigned moderator of this airline? */
  abstract isAirlineModerator(userId: Types.ObjectId, airlineId: Types.ObjectId): Promise<boolean>;
}

/**
 * TEMP until Member 2 exports getETicketData/getFlightPassengers: fails closed
 * with 503 instead of inventing data.
 * TODO: bind FlightTicketSource to an adapter around Member 2's service.
 */
@Injectable()
export class UnavailableFlightTicketSource extends FlightTicketSource {
  async getETicketData(_bookingId: Types.ObjectId): Promise<ETicketData | null> {
    throw UnavailableFlightTicketSource.error();
  }
  async getFlightPassengers(_flightId: Types.ObjectId): Promise<FlightPassengersData | null> {
    throw UnavailableFlightTicketSource.error();
  }
  private static error() {
    return new ServiceUnavailableException(
      'Flight booking data is not available yet (waiting for the flight bookings module)',
    );
  }
}

/**
 * TEMP until Member 1/Member 2 provide moderator assignments: nobody is an
 * airline moderator, so ONLY ADMINS can export passengers. Airline moderators
 * get 403 until this is connected (safe default: never too permissive).
 * TODO: bind AirlineModeratorCheck to the real assignment check.
 */
@Injectable()
export class DenyAllAirlineModeratorCheck extends AirlineModeratorCheck {
  isAirlineModerator(_userId: Types.ObjectId, _airlineId: Types.ObjectId): Promise<boolean> {
    return Promise.resolve(false);
  }
}
