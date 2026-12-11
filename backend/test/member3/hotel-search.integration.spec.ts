import { Types } from 'mongoose';
import { createMember3Fixture, seedInventory } from './member3-fixture';
import { HotelSearchService } from '../../src/hotels/hotel-search.service';
import { HotelBookingsService } from '../../src/hotel-bookings/hotel-bookings.service';
import { RoomsService } from '../../src/rooms/rooms.service';
import { HotelsService } from '../../src/hotels/hotels.service';
import { HotelDependencies } from '../../src/hotels/hotel-dependencies';
import { InventoryTransactionService } from '../../src/hotel-bookings/inventory-transaction.service';
import { BookingLifecycleService } from '../../src/hotel-bookings/booking-lifecycle.service';
describe('reusable hotel search', () => {
  let f: Awaited<ReturnType<typeof createMember3Fixture>>,
    search: HotelSearchService,
    seed: Awaited<ReturnType<typeof seedInventory>>,
    countryId: Types.ObjectId;
  const query = () => ({
    countryId,
    checkIn: '2026-12-01',
    checkOut: '2026-12-03',
    guests: 6,
    roomCount: 2,
    page: 1,
    limit: 10,
    sort: 'id' as const,
  });
  beforeAll(async () => {
    f = await createMember3Fixture();
    search = f.module.get(HotelSearchService);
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
    f.setNow('2026-11-13T10:00:00Z');
    seed = await seedInventory(f, [1, 2, 4]);
    countryId = (await f.tx.hotels.findById(seed.hotelId).orFail()).countryId;
    for (const [i, price] of [1, 20, 30].entries())
      await f.tx.rooms.updateOne(
        { _id: seed.rooms[i]._id },
        { nightlyPrice: price },
      );
  });
  it('filters feasibility before price and pagination in the platform currency and preserves rating semantics', async () => {
    const result = await search.search({
      ...query(),
      minPrice: 20,
      maxPrice: 20,
      sort: 'priceAsc',
    });
    expect(result.total).toBe(1);
    expect(result.limit).toBe(10);
    await expect(search.search({ ...query(), limit: 11 })).rejects.toMatchObject({
      status: 400,
    });
    expect(result.items[0].matchingNightlyPrice).toBe(20);
    expect(result.items[0].rooms[1].stayTotal).toBe(40);
    expect((await search.search({ ...query(), guests: 7 })).total).toBe(0);
    expect((await search.search({ ...query(), minRating: 4 })).total).toBe(0);
    f.summaries.set(seed.hotelId.toString(), { average: 4.5, count: 2 });
    expect((await search.search({ ...query(), minRating: 4 })).total).toBe(1);
    await expect(
      search.search({ ...query(), minPrice: 30, maxPrice: 20 }),
    ).rejects.toMatchObject({ status: 400 });
    const another = await seedInventory(f, [6]);
    await f.tx.hotels.updateOne({ _id: another.hotelId }, { countryId });
    const byPrice = await search.search({
      ...query(),
      guests: 1,
      roomCount: 1,
      sort: 'priceAsc',
    });
    expect(byPrice.total).toBe(2);
    const prices = byPrice.items.map((i) => i.matchingNightlyPrice);
    expect(prices).toEqual(prices.toSorted((a, b) => a - b));
    const all = await search.search({
      ...query(),
      guests: 1,
      roomCount: 1,
      sort: 'ratingAsc',
      limit: 1,
    });
    expect(all.total).toBe(2);
    expect(all.items[0].hotel.id).toBe(seed.hotelId.toString());
    const second = await search.search({
      ...query(),
      guests: 1,
      roomCount: 1,
      sort: 'ratingAsc',
      limit: 1,
      page: 2,
    });
    expect(second.items[0].rating.average).toBeNull();
  });
  it('rejects past dates even when no active hotel matches', async () => {
    const dates = { checkIn: '2026-11-12', checkOut: '2026-11-14' };
    await expect(search.search({ ...query(), ...dates })).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      search.search({ ...query(), ...dates, countryId: new Types.ObjectId() }),
    ).rejects.toMatchObject({ status: 400 });
    await f.tx.hotels.updateOne({ _id: seed.hotelId }, { active: false });
    await expect(search.search({ ...query(), ...dates })).rejects.toMatchObject({
      status: 400,
    });
    expect((await search.search(query())).total).toBe(0);
  });
  it('preserves hotel-local date validation across UTC midnight', async () => {
    f.setNow('2026-12-02T01:00:00Z');
    await f.tx.hotels.updateOne(
      { _id: seed.hotelId },
      { timeZone: 'America/New_York' },
    );
    expect((await search.search(query())).total).toBe(1);
  });
  it('requires whole-stay availability and reclaims overdue holds consistently', async () => {
    const bookings = f.module.get(HotelBookingsService);
    await bookings.create(
      seed.actor,
      {
        hotelId: seed.hotelId.toString(),
        checkIn: query().checkIn,
        checkOut: query().checkOut,
        rooms: [{ roomId: seed.rooms[2].id, adults: 1, childrenAges: [] }],
      },
      'hold',
    );
    expect((await search.search(query())).total).toBe(0);
    f.setNow('2026-11-13T10:10:00Z');
    expect((await search.search(query())).total).toBe(1);
    await f.tx.availability.create({
      roomId: seed.rooms[2]._id,
      kind: 'blocked',
      start: '2026-12-02',
      end: '2026-12-03',
    });
    expect((await search.search(query())).total).toBe(0);
    const free = await f.module
      .get(RoomsService)
      .available(seed.hotelId, {
        start: query().checkIn,
        end: query().checkOut,
      });
    expect(free.map((r) => r.id)).not.toContain(seed.rooms[2].id);
    await f.module
      .get(HotelsService)
      .setProviderState(
        { userId: new Types.ObjectId(), role: 'admin' },
        seed.hotelId,
        false,
      );
    expect((await search.search(query())).total).toBe(0);
  });
  it('shows held and booked calendar cells without exposing them as available', async () => {
    f.assignments.set(
      seed.moderator.userId.toString(),
      seed.hotelId.toString(),
    );
    await f.module
      .get(HotelBookingsService)
      .create(
        seed.actor,
        {
          hotelId: seed.hotelId.toString(),
          checkIn: query().checkIn,
          checkOut: query().checkOut,
          rooms: [{ roomId: seed.rooms[0].id, adults: 1, childrenAges: [] }],
        },
        'calendar',
      );
    const calendar = await f.module
      .get(RoomsService)
      .calendar(seed.moderator, seed.hotelId, {
        start: query().checkIn,
        end: query().checkOut,
      });
    expect(
      calendar.filter((c) => c.roomId === seed.rooms[0].id).map((c) => c.state),
    ).toEqual(['held', 'held']);
    const detail = await f.module
      .get(HotelsService)
      .detail(seed.hotelId, { start: query().checkIn, end: query().checkOut });
    expect(detail.rooms?.map((r) => r.id)).not.toContain(seed.rooms[0].id);
    await expect(
      f.module
        .get(HotelsService)
        .detail(seed.hotelId, { start: query().checkIn }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('keeps completed history out of availability and gives active calendar allocations priority', async () => {
    const bookings = f.module.get(HotelBookingsService),
      lifecycle = f.module.get(BookingLifecycleService),
      rooms = f.module.get(RoomsService);
    f.assignments.set(
      seed.moderator.userId.toString(),
      seed.hotelId.toString(),
    );
    await f.tx.hotels.updateOne(
      { _id: seed.hotelId },
      { timeZone: 'Pacific/Kiritimati' },
    );
    const input = {
      hotelId: seed.hotelId.toString(),
      checkIn: '2026-12-02',
      checkOut: '2026-12-03',
      rooms: [{ roomId: seed.rooms[0].id, adults: 1, childrenAges: [] }],
    };
    const old = await bookings.create(seed.actor, input, 'history');
    await lifecycle.acceptPolicy(
      seed.actor.userId,
      new Types.ObjectId(old.id),
      1,
    );
    await lifecycle.confirmPayment({
      bookingId: new Types.ObjectId(old.id),
      ownerId: seed.actor.userId,
      paymentId: 'historical-payment',
      amount: 1,
      currency: 'EGP',
    });
    f.setNow('2026-12-03T10:00:00Z');
    await lifecycle.reconcileHotel(seed.hotelId);
    expect((await f.tx.bookings.findById(old.id))?.status).toBe('completed');
    await f.tx.hotels.updateOne(
      { _id: seed.hotelId },
      { timeZone: 'Etc/GMT+12' },
    );
    const range = { start: input.checkIn, end: input.checkOut };
    expect(
      (await rooms.available(seed.hotelId, range)).map((r) => r.id),
    ).toContain(seed.rooms[0].id);
    const active = await bookings.create(seed.actor, input, 'current');
    const cell = (
      await rooms.calendar(seed.moderator, seed.hotelId, range)
    ).find((c) => c.roomId === seed.rooms[0].id);
    expect(cell).toMatchObject({ state: 'held', bookingId: active.id });
  });
  it('treats a missing peer review result as unavailable rather than a missing hotel', async () => {
    const absentReview = new HotelDependencies(
      null,
      null,
      null,
      {
        summaries: async () => new Map(),
        list: async () => ({ items: [], total: 0 }),
      },
      null,
      null,
    );
    const h = new HotelsService(
      f.module.get(InventoryTransactionService),
      absentReview,
      f.module.get(RoomsService),
    );
    await expect(h.detail(seed.hotelId)).rejects.toMatchObject({ status: 503 });
  });
  it('reports hotel existence for reviews, including inactive hotels', async () => {
    const hotels = f.module.get(HotelsService);
    expect(await hotels.exists(seed.hotelId)).toBe(true);
    await hotels.setProviderState(
      { userId: new Types.ObjectId(), role: 'admin' },
      seed.hotelId,
      false,
    );
    expect(await hotels.exists(seed.hotelId)).toBe(true);
    expect(await hotels.exists(new Types.ObjectId())).toBe(false);
  });
});
