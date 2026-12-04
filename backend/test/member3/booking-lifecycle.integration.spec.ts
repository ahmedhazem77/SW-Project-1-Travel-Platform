import { Types } from 'mongoose';
import { createMember3Fixture, seedInventory } from './member3-fixture';
import { HotelBookingsService } from '../../src/hotel-bookings/hotel-bookings.service';
import { BookingLifecycleService } from '../../src/hotel-bookings/booking-lifecycle.service';
import { InventoryTransactionService } from '../../src/hotel-bookings/inventory-transaction.service';
import { jest } from '@jest/globals';

describe('hotel booking lifecycle', () => {
  let f: Awaited<ReturnType<typeof createMember3Fixture>>,
    service: HotelBookingsService,
    lifecycle: BookingLifecycleService;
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
  const outcome = (id: string) => ({
    bookingId: new Types.ObjectId(id),
    ownerId: seed.actor.userId,
    paymentId: 'payment-record-1',
    amount: 402,
    currency: 'EGP',
  });
  beforeAll(async () => {
    f = await createMember3Fixture();
    service = f.module.get(HotelBookingsService);
    lifecycle = f.module.get(BookingLifecycleService);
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
  });
  it('reports upcoming confirmed stays for the owner only (ACC-12)', async () => {
    const b = await service.create(seed.actor, input(), 'upcoming');
    expect(await service.hasUpcomingConfirmedBookings(seed.actor.userId)).toBe(false);
    await lifecycle.acceptPolicy(seed.actor.userId, new Types.ObjectId(b.id), 1);
    await lifecycle.confirmPayment(outcome(b.id));
    expect(await service.hasUpcomingConfirmedBookings(seed.actor.userId)).toBe(true);
    expect(await service.hasUpcomingConfirmedBookings(new Types.ObjectId())).toBe(false);
    f.setNow('2026-12-02T10:00:00Z'); // in progress still blocks deactivation
    expect(await service.hasUpcomingConfirmedBookings(seed.actor.userId)).toBe(true);
    f.setNow('2026-12-03T10:00:00Z');
    expect(await service.hasUpcomingConfirmedBookings(seed.actor.userId)).toBe(false);
  });
  it('requires accepted purchased terms and confirms once before expiry', async () => {
    const b = await service.create(seed.actor, input(), 'hold');
    await expect(lifecycle.confirmPayment(outcome(b.id))).rejects.toMatchObject(
      { status: 409 },
    );
    await lifecycle.acceptPolicy(
      seed.actor.userId,
      new Types.ObjectId(b.id),
      1,
    );
    await expect(
      lifecycle.acceptPolicy(seed.actor.userId, new Types.ObjectId(b.id), 999),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      lifecycle.confirmPayment({
        ...outcome(b.id),
        ownerId: new Types.ObjectId(),
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      lifecycle.confirmPayment({ ...outcome(b.id), currency: 'USD' }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      lifecycle.confirmPayment({ ...outcome(b.id), amount: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    f.setNow('2026-11-13T10:09:59.999Z');
    const confirmed = await lifecycle.confirmPayment(outcome(b.id));
    expect(confirmed.booking.status).toBe('confirmed');
    expect((await f.tx.bookings.findById(b.id))?.confirmedAt).toEqual(new Date('2026-11-13T10:09:59.999Z')); // BON-01 uses it
    expect(confirmed.booking.reference).toMatch(/^HTL-/);
    const replay = await lifecycle.confirmPayment(outcome(b.id));
    expect(replay.booking.reference).toBe(confirmed.booking.reference);
    expect(replay.disposition).toBe('already-confirmed');
    expect((await f.tx.bookings.findById(b.id))?.actions).toHaveLength(1);
    await expect(
      lifecycle.confirmPayment({
        ...outcome(b.id),
        paymentId: 'another-record',
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it('uses a fresh deadline after a transient transaction retry', async () => {
    const b = await service.create(seed.actor, input(), 'retry');
    await lifecycle.acceptPolicy(
      seed.actor.userId,
      new Types.ObjectId(b.id),
      1,
    );
    const tx = f.module.get(InventoryTransactionService),
      original = tx.hotels.updateOne.bind(tx.hotels);
    const spy = jest.spyOn(tx.hotels, 'updateOne');
    spy.mockImplementationOnce(((...args: Parameters<typeof original>) =>
      original(...args).then(() => {
        f.setNow('2026-11-13T10:10:00Z');
        throw Object.assign(new Error('Injected transient write conflict'), {
          hasErrorLabel: (label: string) =>
            label === 'TransientTransactionError',
        });
      })) as never);
    try {
      expect(
        (await lifecycle.confirmPayment(outcome(b.id))).booking.status,
      ).toBe('expired');
    } finally {
      spy.mockRestore();
    }
    expect(await f.tx.locks.countDocuments()).toBe(0);
  });
  it('resolves simultaneous payment and expiry at the deadline to exactly one outcome', async () => {
    const prepare = async (key: string) => {
      const b = await service.create(seed.actor, input(), key);
      await lifecycle.acceptPolicy(
        seed.actor.userId,
        new Types.ObjectId(b.id),
        1,
      );
      return b;
    };
    const expired = await prepare('race-at-deadline');
    f.setNow('2026-11-13T10:10:00Z');
    const [pay, expire] = await Promise.allSettled([
      lifecycle.confirmPayment(outcome(expired.id)),
      lifecycle.expire(new Types.ObjectId(expired.id)),
    ]);
    expect(pay.status === 'fulfilled' ? pay.value.disposition : null).toBe(
      'late-payment-requires-compensation',
    );
    expect(expire.status).toBe('fulfilled');
    const row = await f.tx.bookings.findById(expired.id).orFail();
    expect(row.status).toBe('expired');
    expect(row.paymentId).toBeUndefined();
    expect(
      row.actions.filter((a) => a.kind === 'expiry-intent-cancellation'),
    ).toHaveLength(1);
    expect(await f.tx.locks.countDocuments()).toBe(0);
    await f.tx.bookings.collection.deleteMany({});
    // Ordering check, not a race: before the deadline expire is a no-op.
    f.setNow('2026-11-13T11:00:00Z');
    const live = await prepare('race-before-deadline');
    f.setNow('2026-11-13T11:09:59Z');
    const [payLive, expireLive] = await Promise.all([
      lifecycle.confirmPayment(outcome(live.id)),
      lifecycle.expire(new Types.ObjectId(live.id)),
    ]);
    expect(payLive.disposition).toBe('confirmed');
    expect(expireLive).toBe(false);
    expect((await f.tx.bookings.findById(live.id))?.status).toBe('confirmed');
    expect(await f.tx.locks.countDocuments()).toBe(
      seed.rooms.length * 2,
    );
  });
  it('rejects missing allocations and makes parallel reconcilers idempotent', async () => {
    const b = await service.create(seed.actor, input(), 'missing');
    await lifecycle.acceptPolicy(
      seed.actor.userId,
      new Types.ObjectId(b.id),
      1,
    );
    await f.tx.locks.deleteOne({ bookingId: b.id });
    await expect(lifecycle.confirmPayment(outcome(b.id))).rejects.toMatchObject(
      { status: 409 },
    );
    f.setNow('2026-11-13T10:10:00Z');
    const second = new BookingLifecycleService(
      f.module.get(InventoryTransactionService),
    );
    await Promise.all([lifecycle.reconcileDue(), second.reconcileDue()]);
    expect((await f.tx.bookings.findById(b.id))?.actions).toHaveLength(1);
    expect(await f.tx.locks.countDocuments()).toBe(0);
  });
  it('expires at equality, reclaims all nights and never revives replaced inventory', async () => {
    const b = await service.create(seed.actor, input(), 'old');
    await lifecycle.acceptPolicy(
      seed.actor.userId,
      new Types.ObjectId(b.id),
      1,
    );
    f.setNow('2026-11-13T10:10:00Z');
    expect((await lifecycle.confirmPayment(outcome(b.id))).disposition).toBe(
      'late-payment-requires-compensation',
    );
    expect(await f.tx.locks.countDocuments()).toBe(0);
    const replacement = await service.create(seed.actor, input(), 'new');
    await lifecycle.expire(new Types.ObjectId(b.id));
    expect(await f.tx.locks.countDocuments({ bookingId: replacement.id })).toBe(
      4,
    );
    expect((await service.create(seed.actor, input(), 'old')).status).toBe(
      'expired',
    );
    expect((await lifecycle.confirmPayment(outcome(b.id))).booking.status).toBe(
      'expired',
    );
  });
  it('reconciles overdue holds on restart and completed stays by local dates', async () => {
    const old = await service.create(seed.actor, input(), 'expired');
    f.setNow('2026-11-13T10:10:00Z');
    const replacement = await service.create(
      seed.actor,
      input(),
      'replacement',
    );
    expect((await f.tx.bookings.findById(old.id))?.status).toBe('expired');
    await lifecycle.acceptPolicy(
      seed.actor.userId,
      new Types.ObjectId(replacement.id),
      1,
    );
    await lifecycle.confirmPayment(outcome(replacement.id));
    f.setNow('2026-12-03T20:00:00Z');
    expect(
      await lifecycle.reviewEligibility(
        seed.actor.userId,
        new Types.ObjectId(replacement.id),
      ),
    ).toMatchObject({ checkOut: '2026-12-03', eligible: false });
    f.setNow('2026-12-03T22:00:00Z'); // Cairo local December 4
    expect(
      await lifecycle.reviewEligibility(
        seed.actor.userId,
        new Types.ObjectId(replacement.id),
      ),
    ).toMatchObject({ checkOut: '2026-12-03', eligible: true });
    expect(await f.tx.locks.countDocuments()).toBe(0);
    await expect(
      lifecycle.reviewEligibility(
        new Types.ObjectId(),
        new Types.ObjectId(replacement.id),
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(
      (await lifecycle.confirmPayment(outcome(replacement.id))).booking.status,
    ).toBe('completed');
  });
});
