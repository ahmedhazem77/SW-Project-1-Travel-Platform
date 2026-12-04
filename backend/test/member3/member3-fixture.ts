import { Test } from '@nestjs/testing';
import { MongooseModule } from '@nestjs/mongoose';
import {
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { HotelsModule } from '../../src/hotels/hotels.module';
import { RoomsModule } from '../../src/rooms/rooms.module';
import { HotelBookingsModule } from '../../src/hotel-bookings/hotel-bookings.module';
import { RefundsService } from '../../src/refunds/refunds.service';
import { CLOCK } from '../../src/hotels/hotel.types';
import {
  HOTEL_IDENTITY,
  HOTEL_REFERENCE,
  HOTEL_MEDIA,
  HOTEL_REVIEWS,
  HOTEL_PAYMENTS,
  HOTEL_NOTIFICATIONS,
} from '../../src/hotels/hotel-dependencies';
import type { Actor } from '../../src/hotels/hotel-dependencies';
import { createMongoFixture } from './mongo-fixture';
import { BookingReconcilerService } from '../../src/hotel-bookings/booking-reconciler.service';
import type { BookingAction } from '../../src/hotel-bookings/schemas/hotel-booking.schema';

export async function createMember3Fixture(
  options: {
    deliver?: (action: BookingAction) => Promise<void>;
    realMedia?: boolean;
    refunds?: unknown;
  } = {},
) {
  let now = new Date('2026-11-13T10:00:00Z');
  let actor: Actor | null = { userId: new Types.ObjectId(), role: 'admin' };
  const clock = { now: () => new Date(now) };
  const db = await createMongoFixture(clock);
  const assignments = new Map<string, string>();
  const mediaOwners = new Map<string, string>();
  const summaries = new Map<
    string,
    { average: number | null; count: number }
  >();
  const received = new Map<string, unknown>();
  const builder = Test.createTestingModule({
    imports: [
      MongooseModule.forRoot(db.uri),
      HotelsModule,
      RoomsModule,
      HotelBookingsModule,
      ...(options.refunds
        ? [
            {
              module: class RefundsStubModule {},
              global: true,
              providers: [{ provide: RefundsService, useValue: options.refunds }],
              exports: [RefundsService],
            },
          ]
        : []),
    ],
  });
  builder.overrideProvider(CLOCK).useValue(clock);
  builder.overrideProvider(BookingReconcilerService).useValue({}); // Invoke lifecycle explicitly with a deterministic clock.
  builder.overrideProvider(HOTEL_IDENTITY).useValue({
    authenticate: async () => {
      if (!actor) throw new UnauthorizedException();
      return actor;
    },
    assertHotelAssignment: async (a: Actor, h: Types.ObjectId) => {
      if (assignments.get(a.userId.toString()) !== h.toString())
        throw new ForbiddenException('Not assigned');
    },
    guestNames: async (ids: Types.ObjectId[]) =>
      new Map(ids.map((id) => [id.toString(), 'Guest ' + id.toString()])),
  });
  builder.overrideProvider(HOTEL_REFERENCE).useValue({
    validateDestination: async () => {},
    currency: async (code: string) => ({
      code,
      minorUnitDigits: code === 'JPY' ? 0 : code === 'KWD' ? 3 : 2,
    }),
  });
  if (!options.realMedia)
    builder.overrideProvider(HOTEL_MEDIA).useValue({
      resolvePhotos: async (ids: string[], who: Actor) =>
        ids.map((id) => {
          const owner = mediaOwners.get(id);
          if (owner && who.role !== 'admin' && owner !== who.userId.toString())
            throw new BadRequestException('Photo is not yours');
          return {
            id,
            url: '/media/' + id,
            mime: id.endsWith('.webp')
              ? 'image/webp'
              : id.endsWith('.gif')
                ? 'image/gif'
                : id.endsWith('.png')
                  ? 'image/png'
                  : 'image/jpeg',
            bytes: 100,
          };
        }),
    });
  builder.overrideProvider(HOTEL_REVIEWS).useValue({
    summaries: async (ids: Types.ObjectId[]) =>
      new Map(
        ids.map((id) => [
          id.toString(),
          summaries.get(id.toString()) ?? { average: null, count: 0 },
        ]),
      ),
    list: async () => ({ items: [], total: 0 }),
  });
  for (const token of [HOTEL_PAYMENTS, HOTEL_NOTIFICATIONS])
    builder.overrideProvider(token).useValue({
      deliver: async (action: BookingAction) => {
        received.set(action.id, action);
        await options.deliver?.(action);
      },
    });
  try {
    const module = await builder.compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    return {
      ...db,
      app,
      module,
      assignments,
      mediaOwners,
      summaries,
      received,
      clock,
      setActor: (a: Actor | null) => {
        actor = a;
      },
      setNow: (d: string) => {
        now = new Date(d);
      },
      close: async () => {
        await app.close();
        await db.close();
      },
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}

export async function seedInventory(
  f: Awaited<ReturnType<typeof createMember3Fixture>>,
  capacities = [2, 2],
) {
  const hotelId = new Types.ObjectId();
  await f.tx.hotels.create({
    _id: hotelId,
    name: 'Hotel',
    address: 'Cairo',
    cityId: new Types.ObjectId(),
    countryId: new Types.ObjectId(),
    timeZone: 'Africa/Cairo',
    currency: 'EGP',
    tiers: [
      { daysBefore: 7, refundPercent: 100 },
      { daysBefore: 2, refundPercent: 50 },
    ],
  });
  const rooms = [];
  for (const [i, occupancy] of capacities.entries()) {
    const room = await f.tx.rooms.create({
      hotelId,
      roomNumber: String(101 + i),
      type: 'double',
      beds: 1,
      occupancy,
      nightlyPrice: 100 + i,
    });
    await f.tx.availability.create({
      roomId: room._id,
      kind: 'bookable',
      start: '2026-11-13',
      end: '2027-02-01',
    });
    rooms.push(room);
  }
  return {
    hotelId,
    rooms,
    actor: { userId: new Types.ObjectId(), role: 'traveler' as const },
    moderator: {
      userId: new Types.ObjectId(),
      role: 'hotel_moderator' as const,
    },
  };
}
