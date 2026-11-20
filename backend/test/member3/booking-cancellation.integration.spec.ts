import { Types } from 'mongoose';
import { createMember3Fixture, seedInventory } from './member3-fixture';
import { HotelBookingsService } from '../../src/hotel-bookings/hotel-bookings.service';
import { BookingLifecycleService } from '../../src/hotel-bookings/booking-lifecycle.service';
import { BookingCancellationService } from '../../src/hotel-bookings/booking-cancellation.service';
describe('whole reservation cancellation', () => {
  let f: Awaited<ReturnType<typeof createMember3Fixture>>,
    service: HotelBookingsService,
    lifecycle: BookingLifecycleService,
    cancellation: BookingCancellationService;
  let seed: Awaited<ReturnType<typeof seedInventory>>,
    bookingId: Types.ObjectId;
  const input = () => ({
    hotelId: seed.hotelId.toString(),
    checkIn: '2026-11-20',
    checkOut: '2026-11-21',
    rooms: [{ roomId: seed.rooms[1].id, adults: 1, childrenAges: [] }],
  });
  beforeAll(async () => {
    f = await createMember3Fixture();
    service = f.module.get(HotelBookingsService);
    lifecycle = f.module.get(BookingLifecycleService);
    cancellation = f.module.get(BookingCancellationService);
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
    seed = await seedInventory(f);
    const b = await service.create(seed.actor, input(), 'paid');
    bookingId = new Types.ObjectId(b.id);
    await lifecycle.acceptPolicy(seed.actor.userId, bookingId, 1);
    await lifecycle.confirmPayment({
      bookingId,
      ownerId: seed.actor.userId,
      paymentId: 'payment-record',
      amount: 101,
      currency: 'EGP',
    });
  });
  it('cancels once, preserves purchased policy and never releases replacement locks', async () => {
    f.setNow('2026-11-18T10:00:00Z');
    await f.tx.hotels.updateOne(
      { _id: seed.hotelId },
      { tiers: [], timeZone: 'America/New_York' },
    );
    const q = await cancellation.quote(seed.actor, bookingId);
    expect(q.refundAmount).toBe(50);
    const [a, b] = await Promise.all([
      cancellation.cancel(seed.actor, bookingId, {
        quoteId: q.id,
        confirm: true,
      }),
      cancellation.cancel(seed.actor, bookingId, {
        quoteId: q.id,
        confirm: true,
      }),
    ]);
    expect([a.status, b.status]).toEqual(['cancelled', 'cancelled']);
    expect(
      (await f.tx.bookings.findById(bookingId))?.actions.filter(
        (a) => a.kind === 'refund-request',
      ),
    ).toHaveLength(1);
    const replacement = await service.create(
      seed.actor,
      input(),
      'replacement',
    );
    await cancellation.cancel(seed.actor, bookingId, {
      quoteId: q.id,
      confirm: true,
    });
    expect(await f.tx.locks.countDocuments({ bookingId: replacement.id })).toBe(
      1,
    );
  });
  it('rejects stale quotes, missing confirmation and other owners without releasing inventory', async () => {
    f.setNow('2026-11-17T21:59:00Z');
    const q = await cancellation.quote(seed.actor, bookingId);
    f.setNow('2026-11-17T22:00:00Z');
    await expect(
      cancellation.cancel(seed.actor, bookingId, {
        quoteId: q.id,
        confirm: true,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await f.tx.locks.countDocuments({ bookingId })).toBe(1);
    await expect(
      cancellation.quote(
        { userId: new Types.ObjectId(), role: 'traveler' },
        bookingId,
      ),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      cancellation.cancel(seed.actor, bookingId, {
        quoteId: q.id,
        confirm: false,
      } as never),
    ).rejects.toMatchObject({ status: 400 });
    f.setNow('2026-11-20T10:00:00Z');
    await expect(
      cancellation.quote(seed.actor, bookingId),
    ).rejects.toMatchObject({ status: 409 });
  });
  it('does not request a Stripe refund when no policy tier applies', async () => {
    f.setNow('2026-11-19T10:00:00Z');
    const q = await cancellation.quote(seed.actor, bookingId);
    expect(q.refundAmount).toBe(0);
    await cancellation.cancel(seed.actor, bookingId, {
      quoteId: q.id,
      confirm: true,
    });
    expect(
      (await f.tx.bookings.findById(bookingId))?.actions.some(
        (a) => a.kind === 'refund-request',
      ),
    ).toBe(false);
  });
});
