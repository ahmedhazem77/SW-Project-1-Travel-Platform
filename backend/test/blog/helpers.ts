import { INestApplication, Type } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Connection } from 'mongoose';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AuditModule } from '../../src/admin/audit.module';
import { AuthModule } from '../../src/auth/auth.module';
import { JwtAuthGuard } from '../../src/auth/guards/jwt-auth.guard';
import { BookingReconcilerService } from '../../src/hotel-bookings/booking-reconciler.service';
import { BlogModule } from '../../src/blog/blog.module';
import { CommentsModule } from '../../src/comments/comments.module';
import { MediaModule } from '../../src/media/media.module';
import { NotificationSender } from '../../src/reports/notifications/notification-sender';
import { ReportsModule } from '../../src/reports/reports.module';
import { ReviewsModule } from '../../src/reviews/reviews.module';
import { TicketsModule } from '../../src/tickets/tickets.module';
import { ReferenceModule } from '../../src/reference/reference.module';
import { OptionalJwtAuthGuard } from '../../src/common/auth-placeholders';
import { TestHeaderJwtAuthGuard, TestHeaderOptionalAuthGuard } from './test-auth.guards';

/** Notifications captured instead of logged, so tests can assert on them. */
export interface SentNotification {
  userId: string;
  type: string;
  data: Record<string, unknown>;
}

/** JWT secret used only by the real-auth suite's in-memory app. */
export const TEST_JWT_SECRET = 'blog-e2e-test-secret';

/** Test-header users from the Swagger checklists. */
export const A = '507f1f77bcf86cd799439011';
export const B = '507f1f77bcf86cd799439022';

export interface TestContext {
  app: INestApplication;
  http: ReturnType<INestApplication['getHttpServer']>;
  db: Connection;
  uploadsDir: string;
  notifications: SentNotification[];
  close: () => Promise<void>;
}

/**
 * Starts the blog/comments/media modules against a NEW, empty in-memory MongoDB
 * replica set (transactions need a replica set) and a NEW temporary uploads folder.
 * Mirrors main.ts: global prefix /api and cookie-parser. Call close() in afterAll.
 *
 * Auth: by default Member 1's JwtAuthGuard and the OptionalJwtAuthGuard are
 * replaced (overrideGuard) by the test-header guards in ./test-auth.guards, so
 * suites act as any user with as(). Member 1's RolesGuard stays real.
 * With `realAuth: true` the real AuthModule is imported instead and nothing is
 * overridden: log in through POST /api/auth/login (see real-auth.e2e-spec.ts).
 */
export async function createTestApp(
  options: {
    overrides?: { provide: unknown; useValue: unknown }[];
    /** Extra modules, e.g. ReferenceSeedModule to run the real seed in a test. */
    imports?: Type<unknown>[];
    /** Use Member 1's real AuthModule and cookie login instead of the test headers. */
    realAuth?: boolean;
    /** Keep the real NotificationSender (Member 4's NotificationsService) instead of the recorder. */
    realNotifications?: boolean;
  } = {},
): Promise<TestContext> {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uploadsDir = mkdtempSync(join(tmpdir(), 'blog-e2e-uploads-'));
  process.env.UPLOADS_DIR = uploadsDir;

  const notifications: SentNotification[] = [];
  let builder = Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => ({ JWT_ACCESS_SECRET: TEST_JWT_SECRET, COOKIE_SECURE: 'false' })],
      }),
      MongooseModule.forRoot(replSet.getUri('blog-e2e')),
      // Global in AppModule; ReportsModule's AdminAuditLogger needs AuditService.
      AuditModule,
      MediaModule,
      BlogModule,
      CommentsModule,
      ReviewsModule,
      ReportsModule,
      TicketsModule,
      ReferenceModule,
      ...(options.realAuth ? [AuthModule] : []),
      ...(options.imports ?? []),
    ],
  })
    // Member 3's 30 s reconciler timer is off in tests, as in their own fixture
    // (test/member3/member3-fixture.ts). Reviews call reviewEligibility directly.
    .overrideProvider(BookingReconcilerService)
    .useValue({})
    ;
  if (!options.realNotifications) {
    builder = builder.overrideProvider(NotificationSender).useValue({
      notify: async (userId: { toString(): string }, type: string, data: Record<string, unknown>) => {
        notifications.push({ userId: userId.toString(), type, data });
      },
    });
  }
  if (!options.realAuth) {
    builder = builder
      .overrideGuard(JwtAuthGuard)
      .useValue(new TestHeaderJwtAuthGuard())
      .overrideGuard(OptionalJwtAuthGuard)
      .useValue(new TestHeaderOptionalAuthGuard());
  }
  for (const o of options.overrides ?? []) {
    builder = builder.overrideProvider(o.provide).useValue(o.useValue);
  }

  let app: INestApplication;
  try {
    const moduleRef = await builder.compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    await app.init();
  } catch (err) {
    // Startup failed (e.g. the production check): close the half-created
    // Mongoose connection and the database so Jest can exit.
    const leftover = mongoose.connections.filter((c) => c.readyState !== 0);
    await Promise.all(leftover.map((c) => c.close(true)));
    await replSet.stop();
    rmSync(uploadsDir, { recursive: true, force: true });
    delete process.env.UPLOADS_DIR;
    throw err;
  }

  const db = app.get<Connection>(getConnectionToken());
  // Build all indexes now (unique like index, text index) instead of in the background.
  await db.syncIndexes();

  return {
    app,
    http: app.getHttpServer(),
    db,
    uploadsDir,
    notifications,
    close: async () => {
      await app.close();
      await replSet.stop();
      rmSync(uploadsDir, { recursive: true, force: true });
      delete process.env.UPLOADS_DIR;
    },
  };
}

/** Adds the test-header auth (read by ./test-auth.guards; 'user' means traveler). */
export function as<T extends request.Test>(req: T, userId: string, role?: string): T {
  req.set('x-user-id', userId);
  if (role) req.set('x-user-role', role);
  return req;
}

/** Smallest byte sequences that pass the magic-byte checks. */
export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]);
export const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(60, 2),
]);

/** "YYYY-MM-DD", `days` from today (UTC). */
function dayFromToday(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Creates a complete hotel through Member 3's own Hotel model (registered by
 * HotelBookingsModule), so their schema validation runs.
 */
export async function seedHotel(db: Connection, name = 'Nile View Hotel'): Promise<string> {
  const hotel = await db.model('Hotel').create({
    name,
    address: '1 Corniche St',
    cityId: new Types.ObjectId(),
    countryId: new Types.ObjectId(),
    timeZone: 'Africa/Cairo',
    currency: 'USD',
    tiers: [{ daysBefore: 7, refundPercent: 100 }],
  });
  return hotel._id.toString();
}

type SeedStatus = 'pending' | 'confirmed' | 'expired' | 'cancelled' | 'completed';

/**
 * Creates a complete booking (and its room) through Member 3's own models.
 * Default dates match the status, so Member 3's reviewEligibility leaves it as is:
 * pending/confirmed stays are upcoming (checkout in 30 days, hold not expired),
 * the others ended on 2026-10-12. Pass `checkOut` to choose the date (e.g. a
 * confirmed stay in the past, which their service completes).
 */
export async function seedBooking(
  db: Connection,
  ownerId: string,
  hotelId: string,
  status: SeedStatus = 'completed',
  checkOut = status === 'pending' || status === 'confirmed' ? dayFromToday(30) : '2026-10-12',
): Promise<string> {
  const hotel = new Types.ObjectId(hotelId);
  const roomNumber = new Types.ObjectId().toString().slice(-6);
  const room = await db.model('Room').create({
    hotelId: hotel,
    roomNumber,
    type: 'double',
    beds: 1,
    occupancy: 2,
    nightlyPrice: 10000,
  });
  const checkIn = new Date(Date.parse(checkOut) - 3 * 86_400_000).toISOString().slice(0, 10);
  const booking = await db.model('HotelBooking').create({
    ownerId: new Types.ObjectId(ownerId),
    hotelId: hotel,
    roomIds: [room._id],
    checkIn,
    checkOut,
    guestCount: 2,
    total: 30000,
    currency: 'USD',
    terms: {
      hotelName: 'Seeded hotel',
      address: '1 Corniche St',
      timeZone: 'Africa/Cairo',
      checkInTime: '14:00',
      checkOutTime: '12:00',
      tiers: [{ daysBefore: 7, refundPercent: 100 }],
      policyVersion: 1,
      rooms: [
        { roomId: room._id.toString(), roomNumber, type: 'double', beds: 1, occupancy: 2, nightlyPrice: 10000, adults: 2, childrenAges: [] },
      ],
    },
    status,
    holdExpiresAt: status === 'pending' ? new Date(Date.now() + 15 * 60_000) : new Date(Date.parse(checkIn) - 86_400_000),
    idempotencyKey: new Types.ObjectId().toString(),
    requestHash: 'seed',
    // Paid statuses carry Member 3's payment id and reference.
    ...(status === 'pending' || status === 'expired' ? {} : { paymentId: 'pay_seed', reference: `HTL-${new Types.ObjectId().toString().toUpperCase()}` }),
  });
  return booking._id.toString();
}

/** Creates a post as `userId` and returns its body. */
export async function createPost(
  http: TestContext['http'],
  userId: string,
  body: Record<string, unknown> = {},
) {
  const res = await as(request(http).post('/api/posts'), userId)
    .send({ title: 'Cairo on a Budget', content: 'Day 1: the Pyramids of Giza.', ...body })
    .expect(201);
  return res.body as { id: string; [k: string]: any };
}
