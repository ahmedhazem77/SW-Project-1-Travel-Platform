import { Types } from 'mongoose';
import { createMember3Fixture, seedInventory } from './member3-fixture';
import { HotelBookingsService } from '../../src/hotel-bookings/hotel-bookings.service';
import { RoomsService } from '../../src/rooms/rooms.service';
import { HotelsService } from '../../src/hotels/hotels.service';

describe('atomic hotel reservations', () => {
  let f: Awaited<ReturnType<typeof createMember3Fixture>>,
    service: HotelBookingsService;
  let seed: Awaited<ReturnType<typeof seedInventory>>;
  const input = () => ({
    hotelId: seed.hotelId.toString(),
    checkIn: '2026-12-01',
    checkOut: '2026-12-03',
    rooms: seed.rooms.map((r) => ({
      roomId: r.id,
      adults: 1,
      childrenAges: [],
    })),
  });
  beforeAll(async () => {
    f = await createMember3Fixture();
    service = f.module.get(HotelBookingsService);
  });
  afterAll(async () => {
    await f?.close();
  });
  beforeEach(async () => {
    for (const m of [
      f.tx.hotels,
      f.tx.rooms,
      f.tx.bookings,
      f.tx.locks,
      f.tx.availability,
    ])
      await m.collection.deleteMany({});
    seed = await seedInventory(f);
    f.assignments.set(
      seed.moderator.userId.toString(),
      seed.hotelId.toString(),
    );
  });
  it('allows only one winner for competing overlapping multi-room holds', async () => {
    const results = await Promise.allSettled([
      service.create(seed.actor, input(), 'a'),
      service.create(seed.actor, input(), 'b'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await f.tx.bookings.countDocuments()).toBe(1);
    expect(await f.tx.locks.countDocuments()).toBe(4);
    const booking = await f.tx.bookings.findOne().orFail();
    expect(booking.holdExpiresAt.getTime() - booking.createdAt.getTime()).toBe(
      600000,
    );
    expect(booking.total).toBe(402);
  });
  it('returns one idempotent booking, rejects changed input and preserves snapshots', async () => {
    const [a, b] = await Promise.all([
      service.create(seed.actor, input(), 'same'),
      service.create(seed.actor, input(), 'same'),
    ]);
    expect(a.id).toBe(b.id);
    await expect(
      service.create(
        seed.actor,
        { ...input(), checkOut: '2026-12-04' },
        'same',
      ),
    ).rejects.toMatchObject({ status: 409 });
    await f.tx.rooms.updateMany({}, { nightlyPrice: 999 });
    expect(
      (await service.get(seed.actor, new Types.ObjectId(a.id))).total,
    ).toBe(402);
    await expect(
      service.get(
        { userId: new Types.ObjectId(), role: 'traveler' },
        new Types.ObjectId(a.id),
      ),
    ).rejects.toMatchObject({ status: 404 });
    const adjacent = await service.create(
      seed.actor,
      { ...input(), checkIn: '2026-12-03', checkOut: '2026-12-04' },
      'adjacent',
    );
    expect(adjacent.status).toBe('pending');
  });
  it('rolls back every room on a partial conflict or invalid guest assignment', async () => {
    await service.create(
      seed.actor,
      { ...input(), rooms: input().rooms.slice(0, 1) },
      'first',
    );
    await expect(
      service.create(seed.actor, input(), 'both'),
    ).rejects.toMatchObject({ status: 409 });
    expect(await f.tx.locks.countDocuments({ roomId: seed.rooms[1]._id })).toBe(
      0,
    );
    await expect(
      service.create(
        seed.actor,
        {
          ...input(),
          rooms: [{ roomId: seed.rooms[1].id, adults: 3, childrenAges: [] }],
        },
        'too-many',
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('normalizes valid uppercase ObjectIds before snapshot lookup and idempotency hashing', async () => {
    const upper = {
      ...input(),
      hotelId: input().hotelId.toUpperCase(),
      rooms: input().rooms.map((r) => ({
        ...r,
        roomId: r.roomId.toUpperCase(),
      })),
    };
    const a = await service.create(seed.actor, upper, 'canonical');
    const b = await service.create(seed.actor, input(), 'canonical');
    expect(a.id).toBe(b.id);
  });
  it.each(['block', 'shrink', 'deactivate', 'delete', 'provider'])(
    'serializes a hold racing with %s',
    async (kind) => {
      const rooms = f.module.get(RoomsService);
      const range = await f.tx.availability
        .findOne({ roomId: seed.rooms[0]._id })
        .orFail();
      const operation = () =>
        kind === 'block'
          ? rooms.setRange(seed.moderator, seed.hotelId, seed.rooms[0]._id, {
              kind: 'blocked',
              start: '2026-12-01',
              end: '2026-12-03',
            })
          : kind === 'shrink'
            ? rooms.setRange(seed.moderator, seed.hotelId, seed.rooms[0]._id, {
                rangeId: range.id,
                kind: 'bookable',
                start: '2026-12-04',
                end: '2027-02-01',
              })
            : kind === 'deactivate'
              ? rooms.update(seed.moderator, seed.hotelId, seed.rooms[0]._id, {
                  active: false,
                })
              : kind === 'delete'
                ? rooms.remove(seed.moderator, seed.hotelId, seed.rooms[0]._id)
                : f.module
                    .get(HotelsService)
                    .setProviderState(
                      { userId: new Types.ObjectId(), role: 'admin' },
                      seed.hotelId,
                      false,
                    );
      const results = await Promise.allSettled([
        service.create(seed.actor, input(), 'race'),
        operation(),
      ]);
      if (kind !== 'provider')
        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      else expect(results[1].status).toBe('fulfilled');
      const lockCount = await f.tx.locks.countDocuments();
      expect(lockCount === 0 || lockCount === 4).toBe(true);
    },
  );
});
