import { describe, beforeAll, afterAll, it, expect } from '@jest/globals';
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { Role } from '../../src/enums/role.enum';
import { UsersService } from '../../src/users/users.service';
import { BookingReconcilerService } from '../../src/hotel-bookings/booking-reconciler.service';
import { StripeService } from '../../src/payments/stripe/stripe.service';
import { startMongo } from '../member2/member2-fixture';

// Read-only listing fixtures in a dedicated local MongoDB replica set.
// These synthetic records are not evidence of booking or payment creation.
describe('Admin booking listing through AppModule', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let app: INestApplication;
  const password = 'AdminBookingTest@2026';
  const database = 'admin_booking_integration';
  const envKeys = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'STRIPE_SECRET_KEY', 'COOKIE_SECURE', 'PLATFORM_CURRENCY', 'PAYMENTS_RECONCILE_MS'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));

  beforeAll(async () => {
    mongo = await startMongo();
    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri(database),
      JWT_ACCESS_SECRET: 'admin-bookings-integration-test-secret',
      STRIPE_SECRET_KEY: 'sk_test_dummy_not_real',
      COOKIE_SECURE: 'false',
      PLATFORM_CURRENCY: 'USD',
      PAYMENTS_RECONCILE_MS: '0',
    });
    const testing = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StripeService).useValue({})
      .overrideProvider(BookingReconcilerService).useValue({})
      .compile();
    app = testing.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.init();
    const connection = app.get<Connection>(getConnectionToken());
    if (connection.name !== database || !['127.0.0.1', 'localhost', '::1'].includes(connection.host)) {
      throw new Error('Refusing to seed outside the local integration database');
    }
    const users = app.get(UsersService);
    await users.create({ name: 'Admin', email: 'booking-admin@example.com', password, role: Role.ADMIN });
    const traveler = await users.create({ name: 'Traveler', email: 'booking-traveler@example.com', password, role: Role.TRAVELER });
    const userId = new Types.ObjectId(String(traveler._id));
    const flights = Array.from({ length: 6 }, (_, i) => {
      const n = i * 2 + 1;
      return {
        _id: new Types.ObjectId(), userId, holdId: new Types.ObjectId(), bookingReference: `FLT-${n}`,
        status: n === 1 ? 'pending_payment' : 'confirmed', totalPriceMinor: n * 100, currency: 'USD',
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, n)),
        paymentDeadline: new Date(Date.now() + 600000),
        legs: [{ airlineId: new Types.ObjectId(), airlineName: 'Example Airline', departureUtc: new Date('2099-12-01T10:00:00Z'), arrivalUtc: new Date('2099-12-01T12:00:00Z') }],
        passengers: [{ documentNumber: 'SYNTHETIC-PRIVATE' }], actions: [],
      };
    });
    const hotels = Array.from({ length: 6 }, (_, i) => {
      const n = i * 2 + 2;
      return {
        _id: new Types.ObjectId(), ownerId: userId, hotelId: new Types.ObjectId(), idempotencyKey: `key-${n}`,
        reference: `HTL-${n}`, status: n === 2 ? 'pending' : 'confirmed', total: n * 100, currency: 'USD',
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, n)),
        holdExpiresAt: new Date(Date.now() + 600000), checkIn: '2099-12-01', checkOut: '2099-12-02',
        terms: { hotelName: 'Example Hotel' }, actions: [],
      };
    });
    await connection.collection('flightBookings').insertMany(flights);
    await connection.collection('hotelBookings').insertMany(hotels);
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await mongo?.stop();
      for (const [key, value] of previousEnv) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  async function login(email: string) {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/login').send({ email, password }).expect(200);
    return agent;
  }

  it('restricts listing to authenticated administrators', async () => {
    await request(app.getHttpServer()).get('/api/admin/bookings').expect(401);
    const traveler = await login('booking-traveler@example.com');
    await traveler.get('/api/admin/bookings').expect(403);
  });

  it('returns one globally paginated summary without passenger documents or internal actions', async () => {
    const admin = await login('booking-admin@example.com');
    const first = await admin.get('/api/admin/bookings').expect(200);
    expect(first.body).toMatchObject({ total: 12, page: 1, limit: 10, totalPages: 2 });
    expect(first.body.items.map((r: { amountMinor: number }) => r.amountMinor)).toEqual([1200, 1100, 1000, 900, 800, 700, 600, 500, 400, 300]);
    for (const item of first.body.items) {
      expect(item).not.toHaveProperty('passengers');
      expect(item).not.toHaveProperty('actions');
      expect(item.userId).toMatch(/^[a-f\d]{24}$/i);
      expect(item).not.toHaveProperty('legs');
      expect(item).not.toHaveProperty('terms');
      expect(item.providers).toEqual([{
        id: expect.stringMatching(/^[a-f\d]{24}$/i),
        name: item.type === 'flight' ? 'Example Airline' : 'Example Hotel',
      }]);
      expect(item.travelStart).toBe(item.type === 'flight' ? '2099-12-01T10:00:00.000Z' : '2099-12-01');
      expect(item.travelEnd).toBe(item.type === 'flight' ? '2099-12-01T12:00:00.000Z' : '2099-12-02');
    }
    const second = await admin.get('/api/admin/bookings').query({ page: 2 }).expect(200);
    expect(second.body.items.map((r: { amountMinor: number }) => r.amountMinor)).toEqual([200, 100]);
  });

  it('filters by type, dates and native pending statuses and rejects invalid queries', async () => {
    const admin = await login('booking-admin@example.com');
    const hotels = await admin.get('/api/admin/bookings').query({ type: 'hotel', from: '2026-12-01', to: '2026-12-01' }).expect(200);
    expect(hotels.body.total).toBe(6);
    expect(hotels.body.items.every((r: { type: string }) => r.type === 'hotel')).toBe(true);
    const travel = await admin.get('/api/admin/bookings').query({ dateBasis: 'travel_start', from: '2099-12-01', to: '2099-12-01' }).expect(200);
    expect(travel.body.total).toBe(12);
    expect(travel.body.items).toHaveLength(10);
    const hotelTravel = await admin.get('/api/admin/bookings').query({ type: 'hotel', dateBasis: 'travel_start', from: '2099-12-01', to: '2099-12-01' }).expect(200);
    expect(hotelTravel.body.total).toBe(6);
    const empty = await admin.get('/api/admin/bookings').query({ dateBasis: 'travel_start', from: '2026-12-01', to: '2026-12-01' }).expect(200);
    expect(empty.body.total).toBe(0);
    await admin.get('/api/admin/bookings').query({ dateBasis: 'invalid' }).expect(400);
    await admin.get('/api/admin/bookings').query({ dateBasis: 'travel_start', from: '2099-12-01T00:00:00Z' }).expect(400);
    const pending = await admin.get('/api/admin/bookings').query({ status: 'pending' }).expect(200);
    expect(pending.body.items.map((r: { status: string }) => r.status)).toEqual(['pending', 'pending_payment']);
    await admin.get('/api/admin/bookings').query({ status: 'paid' }).expect(400);
    await admin.get('/api/admin/bookings').query({ from: '2026-12-02', to: '2026-12-01' }).expect(400);
  });
});
