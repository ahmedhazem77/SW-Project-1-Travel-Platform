/**
 * Phase 6: flight e-ticket (FLT-23) and passenger export (FLT-29).
 * Member 2's module doesn't exist yet, so FlightTicketSource and
 * AirlineModeratorCheck are replaced by in-memory fakes that return exactly the
 * shapes agreed in the message to Member 2.
 */
import { ServiceUnavailableException } from '@nestjs/common';
import { Types } from 'mongoose';
import request from 'supertest';
import {
  AirlineModeratorCheck,
  DenyAllAirlineModeratorCheck,
  ETicketData,
  FlightPassengersData,
  FlightTicketSource,
  UnavailableFlightTicketSource,
} from '../../src/tickets/member2.ports';
import { toLocalTime } from '../../src/tickets/local-time';
import { A, as, B, createTestApp, TestContext } from './helpers';

const ADMIN = '507f1f77bcf86cd799439099';
const MOD_EGYPTAIR = '507f1f77bcf86cd799439055';
const MOD_OTHER = '507f1f77bcf86cd799439066';

const EGYPTAIR = '6739a0000000000000000001';
const ids = {
  roundTrip: '6739b0000000000000000001',
  summer: '6739b0000000000000000002',
  pending: '6739b0000000000000000003',
  cancelled: '6739b0000000000000000004',
  flight: '6739c0000000000000000001',
  emptyFlight: '6739c0000000000000000002',
};

const CAI = { iataCode: 'CAI', name: 'Cairo International Airport', city: 'cairo', timezone: 'Africa/Cairo' };
const LHR = { iataCode: 'LHR', name: 'Heathrow Airport', city: 'london', timezone: 'Europe/London' };
const JFK = { iataCode: 'JFK', name: 'John F. Kennedy International Airport', city: 'new_york', timezone: 'America/New_York' };
const MS = { name: 'EgyptAir', iataCode: 'MS' };

function booking(id: string, status: string, segments: ETicketData['segments'], owner = A): ETicketData {
  return {
    bookingId: id,
    reference: `TRV-${id.slice(-4)}`,
    ownerId: owner,
    status,
    confirmedAt: status === 'confirmed' ? new Date('2026-11-10T09:00:00Z') : null,
    passengers: [
      { firstName: 'Sara', lastName: 'Ahmed', type: 'adult' },
      { firstName: 'Omar', lastName: 'Ahmed', type: 'child' },
    ],
    segments,
  };
}

const winterRoundTrip: ETicketData['segments'] = [
  {
    flightNumber: 'MS777',
    airline: MS,
    departure: { ...CAI, time: new Date('2026-12-01T12:30:00Z') }, // Cairo UTC+2 -> 14:30
    arrival: { ...LHR, time: new Date('2026-12-01T17:45:00Z') }, // London UTC+0 -> 17:45
    cabinClass: 'economy',
    baggage: { cabinKg: 7, checkedPieces: 1, checkedKgPerPiece: 23 },
  },
  {
    flightNumber: 'MS778',
    airline: MS,
    departure: { ...LHR, time: new Date('2026-12-10T09:00:00Z') }, // 09:00 London
    arrival: { ...CAI, time: new Date('2026-12-10T15:30:00Z') }, // 17:30 Cairo
    cabinClass: 'economy',
    baggage: { cabinKg: 7, checkedPieces: 1, checkedKgPerPiece: 23, extraPieces: 1 },
  },
];

const summer: ETicketData['segments'] = [
  {
    flightNumber: 'MS985',
    airline: MS,
    departure: { ...LHR, time: new Date('2026-07-01T10:00:00Z') }, // BST UTC+1 -> 11:00
    arrival: { ...JFK, time: new Date('2026-07-01T18:00:00Z') }, // EDT UTC-4 -> 14:00
    cabinClass: 'business',
    baggage: {},
  },
];

const bookings: Record<string, ETicketData> = {
  [ids.roundTrip]: booking(ids.roundTrip, 'confirmed', winterRoundTrip),
  [ids.summer]: booking(ids.summer, 'confirmed', summer),
  [ids.pending]: booking(ids.pending, 'pending', winterRoundTrip),
  [ids.cancelled]: booking(ids.cancelled, 'cancelled', winterRoundTrip),
};

const flights: Record<string, FlightPassengersData> = {
  [ids.flight]: {
    flight: {
      id: ids.flight,
      flightNumber: 'MS777',
      airlineId: EGYPTAIR,
      departureTime: new Date('2026-12-01T12:30:00Z'),
      origin: 'CAI',
      destination: 'LHR',
    },
    passengers: [
      { bookingReference: 'TRV-0001', firstName: 'Sara', lastName: 'Ahmed', type: 'adult', cabinClass: 'economy', baggage: '1 x 23 kg', bookingStatus: 'confirmed' },
      { bookingReference: 'TRV-0002', firstName: 'Sean', lastName: 'O\'Brien, Jr.', type: 'adult', cabinClass: 'economy', baggage: '2 x 23 kg', bookingStatus: 'confirmed' },
      { bookingReference: 'TRV-0003', firstName: '=HYPERLINK("http://evil")', lastName: 'Hacker', type: 'adult', cabinClass: 'business', baggage: '1 x 32 kg', bookingStatus: 'confirmed' },
      { bookingReference: 'TRV-0004', firstName: 'محمد', lastName: 'علي', type: 'infant', cabinClass: 'economy', baggage: 'none "carry-on"', bookingStatus: 'confirmed' },
      { bookingReference: 'TRV-0005', firstName: 'Cancelled', lastName: 'Guest', type: 'adult', cabinClass: 'economy', baggage: '1 x 23 kg', bookingStatus: 'cancelled' },
    ],
  },
  [ids.emptyFlight]: {
    flight: { id: ids.emptyFlight, flightNumber: 'MS100', airlineId: EGYPTAIR, departureTime: new Date('2026-12-05T08:00:00Z'), origin: 'CAI', destination: 'DXB' },
    passengers: [],
  },
};

const fakeSource: FlightTicketSource = {
  getETicketData: async (id: Types.ObjectId) => bookings[id.toString()] ?? null,
  getFlightPassengers: async (id: Types.ObjectId) => flights[id.toString()] ?? null,
};
const fakeModerators: AirlineModeratorCheck = {
  isAirlineModerator: async (userId: Types.ObjectId, airlineId: Types.ObjectId) =>
    userId.toString() === MOD_EGYPTAIR && airlineId.toString() === EGYPTAIR,
};

/** Reads the raw response bytes (PDF / CSV) instead of letting supertest decode them. */
const binary = (res: any, done: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('Flight e-ticket and passenger export (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp({
      overrides: [
        { provide: FlightTicketSource, useValue: fakeSource },
        { provide: AirlineModeratorCheck, useValue: fakeModerators },
      ],
    });
  });
  afterAll(() => ctx.close());

  const ticket = (id: string, userId?: string, role?: string, format?: string) => {
    const url = `/api/flight-bookings/${id}/e-ticket${format ? `?format=${format}` : ''}`;
    const req = request(ctx.http).get(url);
    return userId ? as(req, userId, role) : req;
  };
  const exportCsv = (id: string, userId?: string, role?: string) => {
    const req = request(ctx.http).get(`/api/flights/${id}/passengers/export`).buffer(true).parse(binary);
    return userId ? as(req, userId, role) : req;
  };

  // ---------------------------------------------------------------- local time formatting
  describe('local time', () => {
    it.each([
      ['2026-12-01T12:30:00Z', 'Africa/Cairo', '2026-12-01T14:30', '+02:00'],
      ['2026-12-01T17:45:00Z', 'Europe/London', '2026-12-01T17:45', '+00:00'],
      ['2026-07-01T10:00:00Z', 'Europe/London', '2026-07-01T11:00', '+01:00'], // summer time
      ['2026-07-01T18:00:00Z', 'America/New_York', '2026-07-01T14:00', '-04:00'],
      ['2026-12-01T20:30:00Z', 'Asia/Tokyo', '2026-12-02T05:30', '+09:00'], // next local day
      ['2026-12-01T12:00:00Z', 'Asia/Dubai', '2026-12-01T16:00', '+04:00'],
    ])('T0 %s in %s -> %s (UTC%s)', (iso, tz, local, offset) => {
      const t = toLocalTime(new Date(iso), tz);
      expect(t.local).toBe(local);
      expect(t.utcOffset).toBe(offset);
      expect(t.display).toContain(`(${tz}, UTC${offset})`);
    });
  });

  // ---------------------------------------------------------------- e-ticket (FLT-23)
  describe('e-ticket', () => {
    it('T1 without auth -> 401', () => ticket(ids.roundTrip).expect(401));

    it.each(['airline_moderator', 'hotel_moderator'])('T1 as %s -> 403', (role) =>
      ticket(ids.roundTrip, B, role).expect(403));

    it('T2 owner, JSON: reference, passengers, both legs, local times per airport', async () => {
      const res = await ticket(ids.roundTrip, A, undefined, 'json').expect(200);
      expect(res.body).toMatchObject({
        reference: 'TRV-0001',
        status: 'confirmed',
        issuedAt: '2026-11-10T09:00:00.000Z',
        passengers: [
          { name: 'Sara Ahmed', type: 'adult' },
          { name: 'Omar Ahmed', type: 'child' },
        ],
      });
      const [out, back] = res.body.segments;
      expect(out).toMatchObject({
        number: 1,
        flightNumber: 'MS777',
        airline: { name: 'EgyptAir', iataCode: 'MS' },
        cabinClass: 'economy',
        baggage: 'Cabin 7 kg; checked 1 x 23 kg',
        departure: { iataCode: 'CAI', timezone: 'Africa/Cairo', localTime: '2026-12-01T14:30', utcOffset: '+02:00' },
        arrival: { iataCode: 'LHR', timezone: 'Europe/London', localTime: '2026-12-01T17:45', utcOffset: '+00:00' },
      });
      expect(out.departure.display).toBe('14:30, Tue 1 Dec 2026 (Africa/Cairo, UTC+02:00)');
      expect(back).toMatchObject({
        number: 2,
        flightNumber: 'MS778',
        baggage: 'Cabin 7 kg; checked 1 x 23 kg; +1 extra piece',
        departure: { iataCode: 'LHR', localTime: '2026-12-10T09:00' },
        arrival: { iataCode: 'CAI', localTime: '2026-12-10T17:30' },
      });
    });

    it('T3 summer flight: London UTC+01:00, New York UTC-04:00', async () => {
      const res = await ticket(ids.summer, A, undefined, 'json').expect(200);
      const s = res.body.segments[0];
      expect(s.departure).toMatchObject({ localTime: '2026-07-01T11:00', utcOffset: '+01:00' });
      expect(s.arrival).toMatchObject({ localTime: '2026-07-01T14:00', utcOffset: '-04:00' });
      expect(s.baggage).toBe('No baggage allowance');
    });

    it('T4 owner, default format -> a real PDF download', async () => {
      const res = await ticket(ids.roundTrip, A).buffer(true).parse(binary).expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe('attachment; filename="e-ticket-TRV-0001.pdf"');
      const pdf = res.body as Buffer;
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.subarray(-6).toString()).toContain('%%EOF');
      expect(Number(res.headers['content-length'])).toBe(pdf.length);
    });

    it("T5 admin can get any booking's e-ticket", () =>
      ticket(ids.roundTrip, ADMIN, 'admin', 'json').expect(200));

    it("T6 another user -> 404 (existence not revealed); unknown booking -> 404", async () => {
      await ticket(ids.roundTrip, B, undefined, 'json').expect(404);
      await ticket(ids.roundTrip, B).expect(404); // PDF route too
      await ticket('6739b00000000000000000ff', A).expect(404);
    });

    it('T7 invalid id -> 400; format=docx -> 400', async () => {
      await ticket('abc', A).expect(400);
      await ticket(ids.roundTrip, A, undefined, 'docx').expect(400);
    });

    it.each([
      ['pending', ids.pending],
      ['cancelled', ids.cancelled],
    ])('T8 %s booking -> 409 (only confirmed bookings get an e-ticket)', (_s, id) =>
      ticket(id, A, undefined, 'json').expect(409));
  });

  // ---------------------------------------------------------------- passenger export (FLT-29)
  describe('passenger export', () => {
    it('P1 without auth -> 401', () => exportCsv(ids.flight).expect(401));

    it.each(['user', 'hotel_moderator'])('P1 as %s -> 403', (role) => exportCsv(ids.flight, B, role).expect(403));

    it('P2 admin -> CSV download with only confirmed passengers', async () => {
      const res = await exportCsv(ids.flight, ADMIN, 'admin').expect(200);
      expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(res.headers['content-disposition']).toBe('attachment; filename="passengers-MS777-2026-12-01.csv"');
      const text = (res.body as Buffer).toString('utf8');
      expect(text.startsWith('﻿')).toBe(true); // BOM for Excel
      const lines = text.slice(1).split('\r\n');
      expect(lines[0]).toBe('Booking reference,Passenger name,Passenger type,Cabin,Baggage,Booking status');
      expect(lines[1]).toBe('TRV-0001,Sara Ahmed,adult,economy,1 x 23 kg,confirmed');
      expect(lines).toHaveLength(6); // header + 4 confirmed + trailing empty line
      expect(text).not.toContain('Cancelled Guest');
    });

    it('P3 CSV escaping: commas/quotes are quoted, formulas neutralised, Arabic kept', async () => {
      const text = ((await exportCsv(ids.flight, ADMIN, 'admin').expect(200)).body as Buffer).toString('utf8');
      expect(text).toContain('TRV-0002,"Sean O\'Brien, Jr.",adult');
      expect(text).toContain('TRV-0003,"\'=HYPERLINK(""http://evil"") Hacker",adult');
      expect(text).toContain('TRV-0004,محمد علي,infant,economy,"none ""carry-on""",confirmed');
    });

    it('P4 moderator of the operating airline -> 200; moderator of another airline -> 403', async () => {
      await exportCsv(ids.flight, MOD_EGYPTAIR, 'airline_moderator').expect(200);
      await exportCsv(ids.flight, MOD_OTHER, 'airline_moderator').expect(403);
    });

    it('P5 flight with no confirmed passengers -> header only', async () => {
      const text = ((await exportCsv(ids.emptyFlight, ADMIN, 'admin').expect(200)).body as Buffer).toString('utf8');
      expect(text).toBe('﻿Booking reference,Passenger name,Passenger type,Cabin,Baggage,Booking status\r\n');
    });

    it('P6 unknown flight -> 404; invalid id -> 400', async () => {
      await exportCsv('6739c00000000000000000ff', ADMIN, 'admin').expect(404);
      await exportCsv('abc', ADMIN, 'admin').expect(400);
    });
  });

  // ---------------------------------------------------------------- TEMP defaults until Member 1/2 connect
  describe('temporary defaults (what runs until Member 2 is connected)', () => {
    it('D1 the default moderator check denies everyone (only admins can export)', async () => {
      const check = new DenyAllAirlineModeratorCheck();
      expect(await check.isAirlineModerator(new Types.ObjectId(MOD_EGYPTAIR), new Types.ObjectId(EGYPTAIR))).toBe(false);
    });

    it('D2 the default data source fails closed with 503', async () => {
      const source = new UnavailableFlightTicketSource();
      await expect(source.getETicketData(new Types.ObjectId())).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(source.getFlightPassengers(new Types.ObjectId())).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
