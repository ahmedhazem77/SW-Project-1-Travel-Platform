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
import request from 'supertest';
import { BlogModule } from '../../src/blog/blog.module';
import { CommentsModule } from '../../src/comments/comments.module';
import { MediaModule } from '../../src/media/media.module';
import { NotificationSender } from '../../src/reports/notifications/notification-sender';
import { ReportsModule } from '../../src/reports/reports.module';
import { ReviewsModule } from '../../src/reviews/reviews.module';
import { TicketsModule } from '../../src/tickets/tickets.module';
import { ReferenceModule } from '../../src/reference/reference.module';

/** Notifications captured instead of logged, so tests can assert on them. */
export interface SentNotification {
  userId: string;
  type: string;
  data: Record<string, unknown>;
}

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
 * Mirrors main.ts: global prefix /api. Call close() in afterAll.
 */
export async function createTestApp(
  options: {
    overrides?: { provide: unknown; useValue: unknown }[];
    /** Extra modules, e.g. ReferenceSeedModule to run the real seed in a test. */
    imports?: Type<unknown>[];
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
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      MongooseModule.forRoot(replSet.getUri('blog-e2e')),
      MediaModule,
      BlogModule,
      CommentsModule,
      ReviewsModule,
      ReportsModule,
      TicketsModule,
      ReferenceModule,
      ...(options.imports ?? []),
    ],
  })
    .overrideProvider(NotificationSender)
    .useValue({
      notify: async (userId: { toString(): string }, type: string, data: Record<string, unknown>) => {
        notifications.push({ userId: userId.toString(), type, data });
      },
    });
  for (const o of options.overrides ?? []) {
    builder = builder.overrideProvider(o.provide).useValue(o.useValue);
  }

  let app: INestApplication;
  try {
    const moduleRef = await builder.compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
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

/** Adds the TEMP test-auth headers. */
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

/**
 * Inserts a hotel into Member 3's `hotels` collection (only the fields reviews
 * read). Member 3's models aren't merged yet, so tests seed raw documents with
 * the field names from their branch.
 */
export async function seedHotel(db: Connection, name = 'Nile View Hotel'): Promise<string> {
  const _id = new Types.ObjectId();
  await db.collection('hotels').insertOne({ _id, name, timeZone: 'Africa/Cairo', active: true });
  return _id.toString();
}

/** Inserts a booking into Member 3's `hotelBookings` collection. */
export async function seedBooking(
  db: Connection,
  ownerId: string,
  hotelId: string,
  status: 'pending' | 'confirmed' | 'expired' | 'cancelled' | 'completed' = 'completed',
  checkOut = '2026-10-12',
): Promise<string> {
  const _id = new Types.ObjectId();
  await db.collection('hotelBookings').insertOne({
    _id,
    ownerId: new Types.ObjectId(ownerId),
    hotelId: new Types.ObjectId(hotelId),
    status,
    checkIn: '2026-10-09',
    checkOut,
    terms: { timeZone: 'Africa/Cairo' },
  });
  return _id.toString();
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
