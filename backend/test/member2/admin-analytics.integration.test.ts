/** BON-01: GET /api/admin/analytics through the production AppModule, real auth, in-memory MongoDB. */
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { Role } from '../../src/enums/role.enum';
import { FlightBooking, FlightBookingStatus } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { Refund, RefundReason, RefundStatus } from '../../src/refunds/schemas/refund.schema';
import { UsersService } from '../../src/users/users.service';
import { startMongo } from './member2-fixture';

const PASSWORD = 'Passw0rdTest1';

describe('admin analytics (BON-01)', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let app: INestApplication;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let admin: request.Agent;
  let traveler: request.Agent;
  const run = Date.now();
  const email = (n: string) => `${n}.${run}@example.com`;
  const airlineA = new Types.ObjectId();
  const airlineB = new Types.ObjectId();
  const hotelX = new Types.ObjectId();
  const userId = new Types.ObjectId();

  async function login(name: string, role: Role) {
    await app.get(UsersService).create({ name, email: email(name), password: PASSWORD, role });
    const agent = request.agent(server);
    await agent.post('/api/auth/login').send({ email: email(name), password: PASSWORD }).expect(200);
    return agent;
  }

  // Raw inserts: validation of the full booking shape is not what is under test.
  async function flight(airlineId: Types.ObjectId, totalPriceMinor: number, status: FlightBookingStatus, confirmedAt: string, currency = 'USD') {
    const _id = new Types.ObjectId();
    await app.get<Model<FlightBooking>>(getModelToken(FlightBooking.name)).collection.insertOne({
      _id, userId, bookingReference: String(_id), holdId: new Types.ObjectId(), status, currency, confirmedAt: new Date(confirmedAt), totalPriceMinor, legs: [{ airlineId }],
    });
    return _id;
  }
  async function hotel(hotelId: Types.ObjectId, total: number, status: string, confirmedAt?: string, extra: Record<string, unknown> = {}) {
    const _id = new Types.ObjectId();
    await app.get<Model<unknown>>(getModelToken('HotelBooking')).collection.insertOne({
      _id, ownerId: userId, idempotencyKey: String(_id), hotelId, total, currency: 'USD', status, ...(confirmedAt ? { confirmedAt: new Date(confirmedAt) } : {}), ...extra,
    });
    return _id;
  }
  async function refund(bookingType: 'flight' | 'hotel', bookingId: Types.ObjectId, amountMinor: number, status: RefundStatus) {
    await app.get<Model<Refund>>(getModelToken(Refund.name)).create({
      paymentId: new Types.ObjectId(), bookingType, bookingId, userId, amountMinor, currency: 'USD',
      reason: RefundReason.CANCELLATION, status,
    });
  }

  beforeAll(async () => {
    mongo = await startMongo();
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri('admin_analytics'),
      JWT_ACCESS_SECRET: 'integration-test-secret',
      COOKIE_SECURE: 'false',
      STRIPE_SECRET_KEY: 'sk_test_dummy_not_real',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.init();
    server = app.getHttpServer();
    admin = await login('admin', Role.ADMIN);
    traveler = await login('sara', Role.TRAVELER);

    await flight(airlineA, 10000, FlightBookingStatus.CONFIRMED, '2026-11-10T00:00:00Z');
    const cancelled = await flight(airlineA, 20000, FlightBookingStatus.CANCELLED, '2026-11-11T00:00:00Z');
    await flight(airlineA, 99999, FlightBookingStatus.CONFIRMED, '2026-10-01T00:00:00Z'); // before the period
    await flight(airlineA, 99999, FlightBookingStatus.EXPIRED, '2026-11-12T00:00:00Z'); // never paid
    await flight(airlineB, 5000, FlightBookingStatus.CONFIRMED, '2026-11-20T00:00:00Z');
    await flight(airlineA, 700, FlightBookingStatus.CONFIRMED, '2026-11-15T00:00:00Z', 'EUR'); // own row, never added to USD
    await refund('flight', cancelled, 15000, RefundStatus.REFUNDED);
    await refund('flight', cancelled, 777, RefundStatus.PENDING); // not yet money back

    await hotel(hotelX, 30000, 'confirmed', '2026-11-05T00:00:00Z');
    const hc = await hotel(hotelX, 8000, 'cancelled', '2026-11-06T00:00:00Z');
    await hotel(hotelX, 4000, 'completed', '2026-11-07T00:00:00Z');
    // Created before confirmedAt existed: dated by updatedAt
    await hotel(hotelX, 1000, 'confirmed', undefined, { updatedAt: new Date('2026-11-08T00:00:00Z'), createdAt: new Date('2026-10-01T00:00:00Z') });
    await hotel(hotelX, 99999, 'confirmed', undefined, { updatedAt: new Date('2026-10-08T00:00:00Z') }); // legacy, outside the period
    await hotel(hotelX, 99999, 'pending'); // never confirmed
    await hotel(hotelX, 99999, 'confirmed', '2026-12-30T00:00:00Z'); // after the period
    await refund('hotel', hc, 6000, RefundStatus.REFUNDED);
    await refund('flight', hc, 1234, RefundStatus.REFUNDED); // same id, other type: must not count for the hotel
  });

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  const query = '?from=2026-11-01&to=2026-11-30T23:59:59Z';

  it('totals gross, refunded and net per airline and hotel for the period', async () => {
    const res = await admin.get('/api/admin/analytics' + query).expect(200);
    const byId = (rows: { providerId: string; currency: string }[], id: Types.ObjectId) =>
      rows.find((r) => r.providerId === String(id) && r.currency === 'USD');
    expect(res.body.period.from).toBe('2026-11-01T00:00:00.000Z');
    expect(res.body.flights).toHaveLength(3);
    expect(byId(res.body.flights, airlineA)).toEqual({
      providerId: String(airlineA), currency: 'USD', bookings: 2, grossMinor: 30000, refundedMinor: 15000, netMinor: 15000,
    });
    expect(res.body.flights.filter((r: { providerId: string }) => r.providerId === String(airlineA))).toContainEqual({
      providerId: String(airlineA), currency: 'EUR', bookings: 1, grossMinor: 700, refundedMinor: 0, netMinor: 700,
    });
    expect(byId(res.body.flights, airlineB)).toEqual({
      providerId: String(airlineB), currency: 'USD', bookings: 1, grossMinor: 5000, refundedMinor: 0, netMinor: 5000,
    });
    expect(res.body.hotels).toEqual([
      { providerId: String(hotelX), currency: 'USD', bookings: 4, grossMinor: 43000, refundedMinor: 6000, netMinor: 37000 },
    ]);
  });

  it('returns empty arrays when nothing was confirmed in the period', async () => {
    const res = await admin.get('/api/admin/analytics?from=2020-01-01&to=2020-01-31').expect(200);
    expect(res.body.flights).toEqual([]);
    expect(res.body.hotels).toEqual([]);
  });

  it('rejects from after to, and bad dates, with 400', async () => {
    await admin.get('/api/admin/analytics?from=2026-12-01&to=2026-11-01').expect(400);
    await admin.get('/api/admin/analytics?from=nope&to=2026-11-01').expect(400);
    await admin.get('/api/admin/analytics').expect(400);
  });

  it('is admin only: 401 signed out, 403 for a traveler', async () => {
    await request(server).get('/api/admin/analytics' + query).expect(401);
    await traveler.get('/api/admin/analytics' + query).expect(403);
  });
});
