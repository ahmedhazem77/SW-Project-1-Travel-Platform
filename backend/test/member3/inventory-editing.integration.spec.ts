import { platformCurrency } from '../../src/flights/flight-rules';
import { Types } from 'mongoose';
import { createMember3Fixture } from './member3-fixture';
import { HotelsService } from '../../src/hotels/hotels.service';
import { RoomsService } from '../../src/rooms/rooms.service';
import type { Actor } from '../../src/hotels/hotel-dependencies';

describe('hotel and room inventory editing', () => {
  let f: Awaited<ReturnType<typeof createMember3Fixture>>,
    hotels: HotelsService,
    rooms: RoomsService;
  const admin: Actor = { userId: new Types.ObjectId(), role: 'admin' },
    moderator: Actor = {
      userId: new Types.ObjectId(),
      role: 'hotel_moderator',
    };
  let hotelId: Types.ObjectId, roomId: Types.ObjectId;
  beforeAll(async () => {
    f = await createMember3Fixture();
    hotels = f.module.get(HotelsService);
    rooms = f.module.get(RoomsService);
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
    const hotel = await hotels.create(admin, {
      name: 'Hotel',
      address: 'Cairo',
      description: '',
      cityId: new Types.ObjectId().toString(),
      countryId: new Types.ObjectId().toString(),
      photoIds: [],
      starClass: 4,
      amenities: [],
      timeZone: 'Africa/Cairo',
      checkInTime: '14:00',
      checkOutTime: '12:00',
      tiers: [],
    });
    expect(hotel.currency).toBe(platformCurrency());
    hotelId = new Types.ObjectId(hotel.id);
    f.assignments.set(moderator.userId.toString(), hotel.id);
    const room = await rooms.create(moderator, hotelId, {
      roomNumber: '101',
      type: 'double',
      beds: 1,
      occupancy: 2,
      nightlyPrice: 100,
    });
    roomId = new Types.ObjectId(room.id);
  });
  it('validates profiles, rooms, ownership and nonoverlapping ranges', async () => {
    await expect(hotels.create(moderator, {} as never)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      rooms.create(moderator, hotelId, {
        roomNumber: '101',
        type: 'single',
        beds: 1,
        occupancy: 1,
        nightlyPrice: 10,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      rooms.update(moderator, hotelId, roomId, { occupancy: 0 }),
    ).rejects.toMatchObject({ status: 400 });
    await rooms.setRange(moderator, hotelId, roomId, {
      kind: 'bookable',
      start: '2026-12-01',
      end: '2026-12-05',
    });
    await expect(
      rooms.setRange(moderator, hotelId, roomId, {
        kind: 'bookable',
        start: '2026-12-04',
        end: '2026-12-06',
      }),
    ).rejects.toMatchObject({ status: 409 });
    await rooms.setRange(moderator, hotelId, roomId, {
      kind: 'bookable',
      start: '2026-12-05',
      end: '2026-12-06',
    });
    await expect(
      hotels.update(moderator, hotelId, {
        photoIds: ['1', '2', '3', '4', '5', '6'],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: ['c.webp'] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: ['a.jpg', 'b.png'] }),
    ).resolves.toMatchObject({
      photos: [{ id: 'a.jpg' }, { id: 'b.png' }],
    });
    f.mediaOwners.set('theirs.jpg', new Types.ObjectId().toString());
    await expect(
      hotels.update(moderator, hotelId, { photoIds: ['theirs.jpg'] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      hotels.create(admin, {
        name: 'Admin hotel',
        address: 'Cairo',
        description: '',
        cityId: new Types.ObjectId().toString(),
        countryId: new Types.ObjectId().toString(),
        photoIds: ['theirs.jpg'],
        starClass: 4,
        amenities: [],
        timeZone: 'Africa/Cairo',
        checkInTime: '14:00',
        checkOutTime: '12:00',
        tiers: [],
      }),
    ).resolves.toMatchObject({ photos: [{ id: 'theirs.jpg' }] });
    await expect(
      hotels.update(moderator, hotelId, { photoIds: ['d.gif'] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      hotels.update(moderator, hotelId, { timeZone: 'Not/AZone' }),
    ).rejects.toMatchObject({ status: 400 });
    const cityId = new Types.ObjectId().toString(),
      countryId = new Types.ObjectId().toString();
    await expect(
      hotels.update(moderator, hotelId, { cityId, countryId }),
    ).resolves.toMatchObject({ cityId, countryId });
  });
  it('removes an entire unreserved range but protects occupied nights', async () => {
    const long = await rooms.setRange(moderator, hotelId, roomId, {
      kind: 'bookable',
      start: '2028-01-01',
      end: '2030-01-01',
    });
    await rooms.setRange(moderator, hotelId, roomId, {
      rangeId: long.id,
      remove: true,
    });
    await rooms.setRange(moderator, hotelId, roomId, {
      kind: 'bookable',
      start: '2026-12-01',
      end: '2026-12-05',
    });
    const range = await f.tx.availability.findOne({ roomId }).orFail();
    await rooms.setRange(moderator, hotelId, roomId, {
      rangeId: range.id,
      remove: true,
    });
    expect(await f.tx.availability.countDocuments({ roomId })).toBe(0);
    await rooms.setRange(moderator, hotelId, roomId, {
      kind: 'bookable',
      start: '2026-12-01',
      end: '2026-12-05',
    });
    const heldRange = await f.tx.availability.findOne({ roomId }).orFail();
    const booking = await f.tx.bookings.create({
      ownerId: admin.userId,
      hotelId,
      roomIds: [roomId],
      checkIn: '2026-12-01',
      checkOut: '2026-12-02',
      guestCount: 1,
      total: 100,
      currency: 'EGP',
      terms: {
        hotelName: 'Hotel',
        timeZone: 'Africa/Cairo',
        rooms: [],
        tiers: [],
        policyVersion: 1,
      },
      status: 'pending',
      holdExpiresAt: new Date('2026-11-13T10:10:00Z'),
      idempotencyKey: 'held',
      requestHash: 'x',
    });
    await f.tx.locks.create({
      bookingId: booking._id,
      roomId,
      localDate: '2026-12-01',
    });
    for (const op of [
      () =>
        rooms.setRange(moderator, hotelId, roomId, {
          rangeId: heldRange.id,
          remove: true,
        }),
      () =>
        rooms.setRange(moderator, hotelId, roomId, {
          kind: 'blocked',
          start: '2026-12-01',
          end: '2026-12-02',
        }),
      () => rooms.update(moderator, hotelId, roomId, { active: false }),
    ])
      await expect(op()).rejects.toMatchObject({ status: 409 });
    await f.tx.rooms.updateOne({ _id: roomId }, { everReserved: true });
    await f.tx.locks.deleteMany({});
    await expect(
      rooms.remove(moderator, hotelId, roomId),
    ).rejects.toMatchObject({ status: 409 });
  });
});
