import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { Role } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { toCsv } from './csv';
import { ETicketDto } from './dto/e-ticket.dto';
import { toLocalTime } from './local-time';
import {
  AirlineModeratorCheck,
  AirportPoint,
  BaggageAllowance,
  CONFIRMED_BOOKING_STATUS,
  FlightTicketSource,
} from './member2.ports';

export const PASSENGER_EXPORT_HEADER = [
  'Booking reference',
  'Passenger name',
  'Passenger type',
  'Cabin',
  'Baggage',
  'Booking status',
];

/** "Cabin 7 kg; checked 1 x 23 kg; +1 extra piece" */
export function describeBaggage(b: BaggageAllowance): string {
  const parts: string[] = [];
  if (b.cabinKg) parts.push(`Cabin ${b.cabinKg} kg`);
  if (b.checkedPieces) {
    parts.push(`checked ${b.checkedPieces} x ${b.checkedKgPerPiece ?? '?'} kg`);
  }
  if (b.extraPieces) parts.push(`+${b.extraPieces} extra piece${b.extraPieces > 1 ? 's' : ''}`);
  return parts.length ? parts.join('; ') : 'No baggage allowance';
}

function airport(p: AirportPoint) {
  const t = toLocalTime(p.time, p.timezone);
  return {
    iataCode: p.iataCode,
    name: p.name,
    city: p.city,
    timezone: p.timezone,
    time: p.time.toISOString(),
    localTime: t.local,
    utcOffset: t.utcOffset,
    display: t.display,
  };
}

@Injectable()
export class TicketsService {
  constructor(
    private readonly source: FlightTicketSource,
    private readonly moderators: AirlineModeratorCheck,
  ) {}

  /**
   * FLT-23: e-ticket data for a CONFIRMED booking.
   *  - 404 booking missing, or not the caller's (admins may see any)
   *  - 409 booking not confirmed
   */
  async getETicket(bookingId: Types.ObjectId, user: AuthUser): Promise<ETicketDto> {
    const data = await this.source.getETicketData(bookingId);
    const allowed = !!data && (user.role === Role.ADMIN || data.ownerId === user.id.toString());
    if (!data || !allowed) throw new NotFoundException('Booking not found');
    if (data.status !== CONFIRMED_BOOKING_STATUS) {
      throw new ConflictException('Booking is not confirmed: an e-ticket is issued only after payment is verified');
    }
    return {
      reference: data.reference,
      bookingId: data.bookingId,
      status: data.status,
      issuedAt: (data.confirmedAt ?? new Date()).toISOString(),
      passengers: data.passengers.map((p) => ({ name: `${p.firstName} ${p.lastName}`, type: p.type })),
      segments: data.segments.map((s, i) => ({
        number: i + 1,
        flightNumber: s.flightNumber,
        airline: s.airline,
        departure: airport(s.departure),
        arrival: airport(s.arrival),
        cabinClass: s.cabinClass,
        baggage: describeBaggage(s.baggage),
      })),
    };
  }

  /**
   * FLT-29: CSV of the CONFIRMED passengers of a flight.
   * Admins: any flight. Airline moderators: only flights of their own airline.
   *  - 404 flight missing
   *  - 403 moderator of another airline (or assignment check not connected yet)
   */
  async exportPassengers(
    flightId: Types.ObjectId,
    user: AuthUser,
  ): Promise<{ filename: string; csv: string }> {
    const data = await this.source.getFlightPassengers(flightId);
    if (!data) throw new NotFoundException('Flight not found');
    if (user.role !== Role.ADMIN) {
      const assigned =
        user.role === Role.AIRLINE_MODERATOR &&
        (await this.moderators.isAirlineModerator(user.id, new Types.ObjectId(data.flight.airlineId)));
      if (!assigned) {
        throw new ForbiddenException('Only admins and the moderator of the operating airline can export passengers');
      }
    }

    const rows = data.passengers
      .filter((p) => p.bookingStatus === CONFIRMED_BOOKING_STATUS)
      .map((p) => [
        p.bookingReference,
        `${p.firstName} ${p.lastName}`,
        p.type,
        p.cabinClass,
        p.baggage,
        p.bookingStatus,
      ]);
    const date = data.flight.departureTime.toISOString().slice(0, 10);
    const safeNumber = data.flight.flightNumber.replace(/[^A-Za-z0-9-]/g, '');
    return {
      filename: `passengers-${safeNumber}-${date}.csv`,
      csv: toCsv(PASSENGER_EXPORT_HEADER, rows),
    };
  }
}
