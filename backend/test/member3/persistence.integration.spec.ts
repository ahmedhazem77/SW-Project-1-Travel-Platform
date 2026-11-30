import { Types } from 'mongoose';
import { createMongoFixture } from './mongo-fixture';
import { InventoryTransactionService } from '../../src/hotel-bookings/inventory-transaction.service';

describe('hotel transactional persistence', () => {
  let f: Awaited<ReturnType<typeof createMongoFixture>>;
  let tx: InventoryTransactionService;
  const hotelId = new Types.ObjectId(),
    roomId = new Types.ObjectId();
  beforeAll(async () => {
    const original = process.env.MONGODB_URI;
    process.env.MONGODB_URI = 'mongodb+srv://must-not-use.invalid/shared';
    try {
      f = await createMongoFixture();
      tx = f.tx;
    } finally {
      if (original === undefined) delete process.env.MONGODB_URI;
      else process.env.MONGODB_URI = original;
    }
  });
  afterAll(async () => {
    await f?.close();
  });
  beforeEach(async () => {
    for (const m of [
      tx.hotels,
      tx.rooms,
      tx.bookings,
      tx.locks,
      tx.availability,
    ])
      await m.collection.deleteMany({});
    await tx.hotels.create({
      _id: hotelId,
      name: 'Hotel',
      cityId: new Types.ObjectId(),
      countryId: new Types.ObjectId(),
      timeZone: 'Africa/Cairo',
      currency: 'EGP',
    });
    await tx.rooms.create({
      _id: roomId,
      hotelId,
      roomNumber: '101',
      type: 'double',
      beds: 1,
      occupancy: 2,
      nightlyPrice: 100,
    });
  });
  it('enforces unique active nights and hotel-local room numbers', async () => {
    await tx.locks.create({
      roomId,
      localDate: '2026-12-01',
      bookingId: new Types.ObjectId(),
    });
    await expect(
      tx.locks.create({
        roomId,
        localDate: '2026-12-01',
        bookingId: new Types.ObjectId(),
      }),
    ).rejects.toMatchObject({ code: 11000 });
    await expect(
      tx.rooms.create({
        hotelId,
        roomNumber: '101',
        type: 'single',
        beds: 1,
        occupancy: 1,
        nightlyPrice: 10,
      }),
    ).rejects.toMatchObject({ code: 11000 });
    expect(
      (await tx.locks.collection.listIndexes().toArray()).some(
        (i) => i.unique && i.key.roomId === 1 && i.key.localDate === 1,
      ),
    ).toBe(true);
  });
  it('rolls back a partially written multi-room operation', async () => {
    await expect(
      tx.run(hotelId, [roomId], async (session) => {
        await tx.locks.create(
          [
            {
              roomId,
              localDate: '2026-12-01',
              bookingId: new Types.ObjectId(),
            },
          ],
          { session },
        );
        throw new Error('second room unavailable');
      }),
    ).rejects.toThrow('second room unavailable');
    expect(await tx.locks.countDocuments()).toBe(0);
    expect((await tx.hotels.findById(hotelId))?.inventoryRevision).toBe(0);
  });
  it('uniquely identifies idempotent requests and confirmed references', async () => {
    const ownerId = new Types.ObjectId();
    const base = {
      ownerId,
      hotelId,
      roomIds: [roomId],
      checkIn: '2026-12-01',
      checkOut: '2026-12-02',
      guestCount: 1,
      total: 100,
      currency: 'EGP',
      terms: {
        hotelName: 'Hotel',
        address: '',
        timeZone: 'Africa/Cairo',
        checkInTime: '14:00',
        checkOutTime: '12:00',
        tiers: [],
        policyVersion: 1,
        rooms: [],
      },
      status: 'pending' as const,
      holdExpiresAt: new Date(),
      requestHash: 'hash',
    };
    await tx.bookings.create({ ...base, idempotencyKey: 'a' });
    await tx.bookings.create({ ...base, idempotencyKey: 'b' });
    await expect(
      tx.bookings.create({ ...base, idempotencyKey: 'a' }),
    ).rejects.toMatchObject({ code: 11000 });
    await tx.bookings.create({
      ...base,
      idempotencyKey: 'c',
      reference: 'HTL-unique',
    });
    await expect(
      tx.bookings.create({
        ...base,
        idempotencyKey: 'd',
        reference: 'HTL-unique',
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });
  it('serializes competing writers on parent revisions', async () => {
    await Promise.all([
      tx.run(hotelId, [roomId], async () => {}),
      tx.run(hotelId, [roomId], async () => {}),
    ]);
    expect((await tx.hotels.findById(hotelId))?.inventoryRevision).toBe(2);
    expect((await tx.rooms.findById(roomId))?.inventoryRevision).toBe(2);
  });
  it('never connects to an ambient shared Atlas database', () => {
    expect(f.uri).toMatch(/^mongodb:\/\/127\.0\.0\.1:/);
    expect(f.connection.name).toMatch(/^member3_test_/);
  });
  it('refuses startup when a required uniqueness index cannot be created', async () => {
    await tx.rooms.collection.dropIndex('hotelId_1_roomNumber_1');
    await tx.rooms.create({
      hotelId,
      roomNumber: '101',
      type: 'single',
      beds: 1,
      occupancy: 1,
      nightlyPrice: 100,
    });
    await expect(
      (async () => {
        await tx.onModuleInit();
      })(),
    ).rejects.toMatchObject({ code: 11000 });
  });
});
