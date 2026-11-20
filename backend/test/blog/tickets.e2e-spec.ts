/**
 * Phase 6: flight e-ticket PDF (FLT-23). The passenger export (FLT-29) is Member 2's.
 * ETicketSource is bound to Member 2's FlightBookingsService in the app; here it
 * is replaced by a fake that behaves like their getETicket(id, actor): 404 if the
 * booking is missing or not the actor's, 409 if it isn't confirmed.
 */
import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { TicketsController } from '../../src/tickets/tickets.controller';
import { Types } from 'mongoose';
import request from 'supertest';
import { Role } from '../../src/common/auth-placeholders';
import { toETicketView } from '../../src/tickets/e-ticket.view';
import { toLocalTime } from '../../src/tickets/local-time';
import {
  ETicketData,
  ETicketLeg,
  ETicketSource,
  FlightActor,
  toFlightActor,
  UnavailableETicketSource,
} from '../../src/tickets/member2.ports';
import { A, as, B, createTestApp, TestContext } from './helpers';

const ADMIN = '507f1f77bcf86cd799439099';

const ids = {
  roundTrip: '6739b0000000000000000001',
  summer: '6739b0000000000000000002',
  pending: '6739b0000000000000000003',
};

const CAI = { iataCode: 'CAI', name: 'Cairo International Airport', city: 'cairo', timezone: 'Africa/Cairo' };
const LHR = { iataCode: 'LHR', name: 'Heathrow Airport', city: 'london', timezone: 'Europe/London' };
const JFK = { iataCode: 'JFK', name: 'John F. Kennedy International Airport', city: 'new_york', timezone: 'America/New_York' };

const leg = (over: Partial<ETicketLeg>): ETicketLeg => ({
  airlineName: 'EgyptAir',
  airlineCode: 'MS',
  flightNumber: 'MS777',
  cabinClass: 'economy',
  origin: CAI,
  destination: LHR,
  departureUtc: new Date('2026-12-01T12:30:00Z'),
  arrivalUtc: new Date('2026-12-01T17:45:00Z'),
  policy: { freeBags: 1, maxBagKg: 23 },
  ...over,
});

const roundTrip: ETicketData = {
  bookingReference: 'TRV-0001',
  confirmedAt: new Date('2026-11-10T09:00:00Z'),
  passengers: [
    { fullName: 'Sara Ahmed', type: 'adult' },
    { fullName: 'Omar Ahmed', type: 'child' },
  ],
  legs: [
    leg({}), // Cairo UTC+2 -> 14:30; London UTC+0 -> 17:45
    leg({
      flightNumber: 'MS778',
      origin: LHR,
      destination: CAI,
      departureUtc: new Date('2026-12-10T09:00:00Z'), // 09:00 London
      arrivalUtc: new Date('2026-12-10T15:30:00Z'), // 17:30 Cairo
    }),
  ],
  // Extra bags bought on the return leg only (one per passenger).
  baggage: [
    { passengerIndex: 0, legIndex: 1, extraBags: 1 },
    { passengerIndex: 1, legIndex: 1, extraBags: 1 },
  ],
};

const summer: ETicketData = {
  bookingReference: 'TRV-0002',
  confirmedAt: new Date('2026-06-20T09:00:00Z'),
  passengers: [{ fullName: 'Sara Ahmed', type: 'adult' }],
  legs: [
    leg({
      flightNumber: 'MS985',
      cabinClass: 'business',
      origin: LHR,
      destination: JFK,
      departureUtc: new Date('2026-07-01T10:00:00Z'), // BST UTC+1 -> 11:00
      arrivalUtc: new Date('2026-07-01T18:00:00Z'), // EDT UTC-4 -> 14:00
      policy: { freeBags: 0, maxBagKg: 23 },
    }),
  ],
  baggage: [],
};

/** Behaves like Member 2's getETicket: owner only, confirmed only. */
const bookings: Record<string, { owner: string; status: string; data: ETicketData }> = {
  [ids.roundTrip]: { owner: A, status: 'confirmed', data: roundTrip },
  [ids.summer]: { owner: A, status: 'confirmed', data: summer },
  [ids.pending]: { owner: A, status: 'pending_payment', data: roundTrip },
};
const calls: { id: string; actor: FlightActor }[] = [];
const fakeSource: ETicketSource = {
  getETicket: async (id: string, actor: FlightActor) => {
    calls.push({ id, actor });
    const b = bookings[id];
    if (!b || b.owner !== actor.userId.toString()) throw new NotFoundException('Booking not found');
    if (b.status !== 'confirmed') throw new ConflictException('An e-ticket is only available for confirmed bookings');
    return b.data;
  },
};

/** Reads the raw response bytes (PDF) instead of letting supertest decode them. */
const binary = (res: any, done: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('Flight e-ticket PDF (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp({ overrides: [{ provide: ETicketSource, useValue: fakeSource }] });
  });
  afterAll(() => ctx.close());
  beforeEach(() => (calls.length = 0));

  const pdf = (id: string, userId?: string, role?: string) => {
    const req = request(ctx.http).get(`/api/flight-bookings/${id}/e-ticket/pdf`).buffer(true).parse(binary);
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

  // ---------------------------------------------------------------- what the PDF prints
  describe('e-ticket view (from Member 2 data)', () => {
    it('V1 round trip: reference, passengers, both legs in local time, baggage per leg', () => {
      const v = toETicketView(roundTrip);
      expect(v).toMatchObject({
        reference: 'TRV-0001',
        issuedAt: '2026-11-10T09:00:00.000Z',
        passengers: [
          { name: 'Sara Ahmed', type: 'adult' },
          { name: 'Omar Ahmed', type: 'child' },
        ],
      });
      const [out, back] = v.segments;
      expect(out).toMatchObject({
        number: 1,
        flightNumber: 'MS777',
        airline: { name: 'EgyptAir', iataCode: 'MS' },
        cabinClass: 'economy',
        baggage: '1 x 23 kg checked bag per passenger',
        departure: { iataCode: 'CAI', timezone: 'Africa/Cairo', localTime: '2026-12-01T14:30', utcOffset: '+02:00' },
        arrival: { iataCode: 'LHR', timezone: 'Europe/London', localTime: '2026-12-01T17:45', utcOffset: '+00:00' },
      });
      expect(out.departure.display).toBe('14:30, Tue 1 Dec 2026 (Africa/Cairo, UTC+02:00)');
      expect(back).toMatchObject({
        number: 2,
        flightNumber: 'MS778',
        baggage: '1 x 23 kg checked bag per passenger; +2 extra bags',
        departure: { iataCode: 'LHR', localTime: '2026-12-10T09:00' },
        arrival: { iataCode: 'CAI', localTime: '2026-12-10T17:30' },
      });
    });

    it('V2 summer flight: London UTC+01:00, New York UTC-04:00, no free bags', () => {
      const s = toETicketView(summer).segments[0];
      expect(s.departure).toMatchObject({ localTime: '2026-07-01T11:00', utcOffset: '+01:00' });
      expect(s.arrival).toMatchObject({ localTime: '2026-07-01T14:00', utcOffset: '-04:00' });
      expect(s.baggage).toBe('No free checked bags');
    });

    it('V3 dates sent as ISO strings (after JSON) are handled too', () => {
      const asJson = JSON.parse(JSON.stringify(roundTrip)) as ETicketData;
      expect(toETicketView(asJson)).toEqual(toETicketView(roundTrip));
    });
  });

  // ---------------------------------------------------------------- role mapping
  describe('role mapping (ours -> Member 2)', () => {
    const id = new Types.ObjectId(A);
    it.each([
      [Role.USER, 'traveler'],
      [Role.ADMIN, 'admin'],
      [Role.AIRLINE_MODERATOR, 'airline_moderator'],
    ])('R1 %s -> %s', (role, flightRole) => {
      expect(toFlightActor({ id, role })).toEqual({ userId: id, role: flightRole });
    });
    it('R2 hotel_moderator has no flight role -> 403', () => {
      expect(() => toFlightActor({ id, role: Role.HOTEL_MODERATOR })).toThrow(ForbiddenException);
    });
  });

  // ---------------------------------------------------------------- HTTP: GET /flight-bookings/:id/e-ticket/pdf
  describe('PDF endpoint', () => {
    it('T1 without auth -> 401', () => pdf(ids.roundTrip).expect(401));

    it.each(['airline_moderator', 'hotel_moderator'])('T1 as %s -> 403', (role) =>
      pdf(ids.roundTrip, B, role).expect(403));

    it('T2 owner -> a real PDF download; Member 2 is called as a traveler', async () => {
      const res = await pdf(ids.roundTrip, A).expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe('attachment; filename="e-ticket-TRV-0001.pdf"');
      const body = res.body as Buffer;
      expect(body.subarray(0, 5).toString()).toBe('%PDF-');
      expect(body.subarray(-6).toString()).toContain('%%EOF');
      expect(Number(res.headers['content-length'])).toBe(body.length);
      expect(calls).toHaveLength(1);
      expect(calls[0].id).toBe(ids.roundTrip);
      expect(calls[0].actor).toEqual({ userId: new Types.ObjectId(A), role: 'traveler' });
    });

    it('T3 admin is passed to Member 2 as admin (their rules decide)', async () => {
      await pdf(ids.roundTrip, ADMIN, 'admin').expect(404); // the fake, like Member 2 today, is owner-only
      expect(calls[0].actor.role).toBe('admin');
    });

    it("T4 another user's booking or unknown booking -> 404 (from Member 2)", async () => {
      await pdf(ids.roundTrip, B).expect(404);
      await pdf('6739b00000000000000000ff', A).expect(404);
    });

    it('T5 unconfirmed booking -> 409 (from Member 2)', () => pdf(ids.pending, A).expect(409));

    it('T6 invalid id -> 400, Member 2 not called', async () => {
      await pdf('abc', A).expect(400);
      expect(calls).toHaveLength(0);
    });

    // TicketsModule now imports Member 2's FlightBookingsModule, so their JSON
    // route is registered in this app too; check Member 6's controller itself.
    it("T7 the JSON route GET /flight-bookings/:id/e-ticket is not served by Member 6 (it's Member 2's)", () => {
      const proto = TicketsController.prototype as unknown as Record<string, unknown>;
      const paths = Object.getOwnPropertyNames(proto)
        .filter((name) => name !== 'constructor')
        .map((name) => Reflect.getMetadata(PATH_METADATA, proto[name] as object) as string | undefined)
        .filter(Boolean);
      expect(paths).toEqual(['flight-bookings/:id/e-ticket/pdf']);
    });
  });

  // ---------------------------------------------------------------- TEMP default until Member 2 connects
  describe('temporary default (what runs until Member 2 is connected)', () => {
    it('D1 the default source fails closed with 503', async () => {
      const source = new UnavailableETicketSource();
      await expect(source.getETicket(ids.roundTrip, { userId: new Types.ObjectId(A), role: 'traveler' }))
        .rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
