import {
  describe,
  beforeAll,
  afterAll,
  it,
  expect,
} from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import { AppModule } from '../../src/app.module';
import { Role } from '../../src/enums/role.enum';
import { ProviderType } from '../../src/enums/provider-type.enum';
import { UsersService } from '../../src/users/users.service';
import { ModeratorAssignmentsService } from '../../src/admin/moderator-assignments.service';

import {
  HotelDependencies,
  HOTEL_RUNTIME_BINDINGS,
} from '../../src/hotels/hotel-dependencies';

import type {
  HotelRuntimeBindings,
} from '../../src/hotels/hotel-dependencies';

import { BookingReconcilerService } from '../../src/hotel-bookings/booking-reconciler.service';
import { BookingPaymentsReceiver } from '../../src/payments/receivers/booking-payments.receiver';
import { BookingNotificationsReceiver } from '../../src/notifications/receivers/booking-notifications.receiver';

import {
  Payment,
  PaymentStatus,
} from '../../src/payments/schemas/payment.schema';

import { Refund } from '../../src/refunds/schemas/refund.schema';
import { RefundReadService } from '../../src/refunds/refund-read.service';
import { Notification } from '../../src/notifications/schemas/notification.schema';
import { StripeService } from '../../src/payments/stripe/stripe.service';
import { startMongo } from '../member2/member2-fixture';

describe('Hotel runtime bindings through AppModule', () => {
  let mongo: Awaited<ReturnType<typeof startMongo>>;
  let app: INestApplication;
  let deps: HotelDependencies;
  let users: UsersService;
  let assignments: ModeratorAssignmentsService;

  let cityId: string;
  let countryId: string;
  let otherCountryId: string;

  const password = 'HotelTest@2026';

  const stripeCalls: {
    paymentIntentId: string;
    amountMinor: number;
  }[] = [];

  const stripeStub = {
    createRefund: async (p: {
      paymentIntentId: string;
      amountMinor: number;
    }) => {
      stripeCalls.push(p);

      return {
        id: 're_hotel_runtime_test',
        status: 'succeeded',
      };
    },
  };

  const envKeys = [
    'MONGODB_URI',
    'JWT_ACCESS_SECRET',
    'STRIPE_SECRET_KEY',
    'COOKIE_SECURE',
    'PLATFORM_CURRENCY',
    'PAYMENTS_RECONCILE_MS',
  ] as const;

  const previousEnv = new Map(
    envKeys.map((key) => [key, process.env[key]]),
  );

  beforeAll(async () => {
    mongo = await startMongo();

    Object.assign(process.env, {
      MONGODB_URI: mongo.getUri('hotel_runtime_wiring'),
      JWT_ACCESS_SECRET: 'hotel-integration-test-secret',
      STRIPE_SECRET_KEY: 'sk_test_dummy_not_real',
      COOKIE_SECURE: 'false',
      PLATFORM_CURRENCY: 'USD',
      PAYMENTS_RECONCILE_MS: '0',
    });

    const testing = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StripeService)
      .useValue(stripeStub)
      .overrideProvider(BookingReconcilerService)
      .useValue({})
      .compile();

    app = testing.createNestApplication();

    app.use(cookieParser());
    app.setGlobalPrefix('api');

    await app.init();

    deps = app.get(HotelDependencies);
    users = app.get(UsersService);
    assignments = app.get(ModeratorAssignmentsService);

    const countries = app.get<
      Model<{
        code: string;
        name: string;
        currency: string;
      }>
    >(getModelToken('Country'));

    const cities = app.get<
      Model<{
        code: string;
        name: string;
        country: Types.ObjectId;
        countryCode: string;
      }>
    >(getModelToken('City'));

    const country = await countries.create({
      code: 'US',
      name: 'United States',
      currency: 'USD',
    });

    const other = await countries.create({
      code: 'EG',
      name: 'Egypt',
      currency: 'EGP',
    });

    const city = await cities.create({
      code: 'NYC',
      name: 'New York',
      country: country._id,
      countryCode: 'US',
    });

    cityId = String(city._id);
    countryId = String(country._id);
    otherCountryId = String(other._id);

    await users.create({
      name: 'Test Admin',
      email: 'hotel-admin@example.com',
      password,
      role: Role.ADMIN,
    });
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await mongo?.stop();

      for (const [key, value] of previousEnv) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    }
  });

  const hotelBody = () => ({
    name: 'Runtime Hotel',
    description: 'Integration test hotel in New York',
    address: 'New York',
    cityId,
    countryId,
    timeZone: 'America/New_York',
    starClass: 5,
    amenities: ['wifi'],
    photoIds: [],
    checkInTime: '14:00',
    checkOutTime: '12:00',
    tiers: [
      {
        daysBefore: 7,
        refundPercent: 100,
      },
    ],
  });

  async function login(email: string) {
    const agent = request.agent(app.getHttpServer());

    await agent
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200);

    return agent;
  }

  // TEST 1: Production dependency wiring

  it('resolves all six ports and reuses the existing payment and notification receivers', () => {
    expect(deps.readiness()).toEqual({
      identity: true,
      reference: true,
      media: true,
      reviews: true,
      payments: true,
      notifications: true,
    });

    const runtime = app.get<HotelRuntimeBindings>(
      HOTEL_RUNTIME_BINDINGS,
    );

    expect(runtime.payments).toBe(
      app.get(BookingPaymentsReceiver),
    );

    expect(runtime.notifications).toBe(
      app.get(BookingNotificationsReceiver),
    );
  });

  // TEST 2: Real authentication and destination validation

  it('uses real cookie authentication, administrator access and destination validation', async () => {
    await request(app.getHttpServer())
      .post('/api/hotels')
      .send(hotelBody())
      .expect(401);

    const admin = await login('hotel-admin@example.com');

    await admin
      .post('/api/hotels')
      .send({
        ...hotelBody(),
        countryId: otherCountryId,
      })
      .expect(400);

    const created = await admin
      .post('/api/hotels')
      .send(hotelBody())
      .expect((res) => {
        if (res.status !== 201)
          throw new Error(JSON.stringify(res.body));
      })
      .expect(201);

    const hotelId = created.body.id as string;

    expect(hotelId).toMatch(/^[a-f\d]{24}$/i);
    expect(created.body.currency).toBe('USD');
  });

  // TEST 3: Role restrictions and moderator assignments

  it('denies traveler and airline moderator creation; enforces hotel assignment and guest identity', async () => {
    for (const role of [
      Role.TRAVELER,
      Role.AIRLINE_MODERATOR,
    ]) {
      const email = `${role}@example.com`;

      await users.create({
        name: role,
        email,
        password,
        role,
      });

      const agent = await login(email);

      await agent
        .post('/api/hotels')
        .send(hotelBody())
        .expect((res) => {
        if (res.status !== 403)
          throw new Error(JSON.stringify(res.body));
      })
      .expect(403);
    }

    const admin = await login('hotel-admin@example.com');

    const created = await admin
      .post('/api/hotels')
      .send({
        ...hotelBody(),
        name: 'Assigned Runtime Hotel',
      })
      .expect((res) => {
        if (res.status !== 201)
          throw new Error(JSON.stringify(res.body));
      })
      .expect(201);

    const hotelId = created.body.id as string;

    const moderator = await users.create({
      name: 'Hotel Moderator',
      email: 'hotel-moderator@example.com',
      password,
      role: Role.HOTEL_MODERATOR,
    });

    const actor = {
      userId: new Types.ObjectId(String(moderator._id)),
      role: 'hotel_moderator' as const,
    };

    await assignments.create(
      String(moderator._id),
      ProviderType.HOTEL,
      hotelId,
    );

    await expect(
      deps.assertModerator(
        actor,
        new Types.ObjectId(hotelId),
      ),
    ).resolves.toBeUndefined();

    await expect(
      deps.assertModerator(
        actor,
        new Types.ObjectId(),
      ),
    ).rejects.toThrow('assigned hotel');

    const names = await deps.guestNames([
      actor.userId,
    ]);

    expect(
      names.get(String(moderator._id)),
    ).toBe('Hotel Moderator');

    await expect(
      deps.guestNames([new Types.ObjectId()]),
    ).rejects.toThrow('Guest identity is unavailable');
  });

  // TEST 4: Real notification delivery and deduplication

  it('persists a real hotel notification only once on redelivery', async () => {
    const bookingId = new Types.ObjectId().toString();
    const ownerId = new Types.ObjectId().toString();

    const action = {
      id: `hotel:${bookingId}:confirmation-notification`,
      kind: 'confirmation-notification' as const,
      bookingId,
      ownerId,
      currency: 'USD',
      reference: 'HTL-TEST',
    };

    await deps.deliver(action);
    await deps.deliver(action);

    const rows = await app
      .get<Model<Notification>>(
        getModelToken(Notification.name),
      )
      .find({
        sourceKey: action.id,
      });

    expect(rows).toHaveLength(1);
    expect(String(rows[0].userId)).toBe(ownerId);

    expect(rows[0].data).toMatchObject({
      bookingType: 'hotel',
      bookingId,
    });
  });

  // TEST 5: Refund integrity and idempotency

  it('rejects mismatched hotel refund ownership/currency/booking and deduplicates a valid refund', async () => {
    const bookingId = new Types.ObjectId().toString();
    const ownerId = new Types.ObjectId().toString();

    const payments = app.get<Model<Payment>>(
      getModelToken(Payment.name),
    );

    const refunds = app.get<Model<Refund>>(
      getModelToken(Refund.name),
    );

    const payment = await payments.create({
      bookingType: 'hotel',
      bookingId,
      userId: ownerId,
      amountMinor: 20000,
      currency: 'USD',
      stripePaymentIntentId: 'pi_hotel_runtime_test',
      status: PaymentStatus.SUCCEEDED,
    });

    const action = {
      id: `hotel:${bookingId}:refund-request`,
      kind: 'refund-request' as const,
      bookingId,
      ownerId,
      currency: 'USD',
      paymentId: String(payment._id),
      amount: 10000,
    };

    for (const wrong of [
      {
        ownerId: new Types.ObjectId().toString(),
      },
      {
        bookingId: new Types.ObjectId().toString(),
      },
      {
        currency: 'EUR',
      },
    ]) {
      await expect(
        deps.deliver({
          ...action,
          ...wrong,
        }),
      ).rejects.toThrow(
        'Refund request does not match the payment',
      );
    }

    expect(stripeCalls).toHaveLength(0);

    expect(
      await refunds.countDocuments({
        paymentId: payment._id,
      }),
    ).toBe(0);

    await deps.deliver(action);
    await deps.deliver(action);

    expect(stripeCalls).toHaveLength(1);

    expect(stripeCalls[0]).toMatchObject({
      paymentIntentId: 'pi_hotel_runtime_test',
      amountMinor: 10000,
    });

    const rows = await refunds.find({
      paymentId: payment._id,
    });

    expect(rows).toHaveLength(1);

    expect(rows[0]).toMatchObject({
      bookingType: 'hotel',
      amountMinor: 10000,
      currency: 'USD',
    });

    // PAY-03: the booking reader must see the persisted receiver result.
    const reader = app.get(RefundReadService);
    expect(await reader.listForBooking('hotel', bookingId, ownerId)).toEqual([{
      id: String(rows[0]._id),
      status: rows[0].status,
      reason: rows[0].reason,
      amountMinor: 10000,
      currency: 'USD',
    }]);
  });
});