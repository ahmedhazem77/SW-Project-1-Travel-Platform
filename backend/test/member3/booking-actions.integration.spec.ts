import { Types } from 'mongoose';
import { createMember3Fixture, seedInventory } from './member3-fixture';
import { HotelBookingsService } from '../../src/hotel-bookings/hotel-bookings.service';
import { BookingLifecycleService } from '../../src/hotel-bookings/booking-lifecycle.service';
import { BookingActionsService } from '../../src/hotel-bookings/booking-actions.service';
import { InventoryTransactionService } from '../../src/hotel-bookings/inventory-transaction.service';
import { HotelDependencies } from '../../src/hotels/hotel-dependencies';
import type { Actor } from '../../src/hotels/hotel-dependencies';
import { BookingCancellationService } from '../../src/hotel-bookings/booking-cancellation.service';
describe('durable booking handoffs', () => {
  let f: Awaited<ReturnType<typeof createMember3Fixture>>,
    bookingId: Types.ObjectId,
    owner: Actor;
  let deliver: () => Promise<void> = async () => {},
    sent: string[] = [];
  beforeAll(async () => {
    f = await createMember3Fixture({
      deliver: async (a) => {
        sent.push(a.id);
        await deliver();
      },
    });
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
    deliver = async () => {};
    sent = [];
    const seed = await seedInventory(f, [2]);
    owner = seed.actor;
    const b = await f.module
      .get(HotelBookingsService)
      .create(
        seed.actor,
        {
          hotelId: seed.hotelId.toString(),
          checkIn: '2026-12-01',
          checkOut: '2026-12-02',
          rooms: [{ roomId: seed.rooms[0].id, adults: 1, childrenAges: [] }],
        },
        'paid',
      );
    bookingId = new Types.ObjectId(b.id);
    const lifecycle = f.module.get(BookingLifecycleService);
    await lifecycle.acceptPolicy(seed.actor.userId, bookingId, 1);
    await lifecycle.confirmPayment({
      bookingId,
      ownerId: seed.actor.userId,
      paymentId: 'payment-record',
      amount: 100,
      currency: 'EGP',
    });
  });
  it('persists before delivery and replays a stable namespaced ID after lost acknowledgement', async () => {
    expect(sent).toHaveLength(0);
    deliver = async () => {
      throw new Error('receiver accepted but acknowledgement was lost: secret');
    };
    await f.module.get(BookingActionsService).dispatchDue(1);
    let b = await f.tx.bookings.findById(bookingId).orFail();
    expect(b.actions[0].state).toBe('pending');
    expect(b.actions[0].lastError).not.toContain('secret');
    expect(sent[0]).toBe(`hotel:${bookingId}:confirmation-notification`);
    expect(sent[0]).not.toBe(`flight:${bookingId}:confirmation-notification`);
    deliver = async () => {};
    f.setNow('2026-11-13T10:00:05Z');
    await f.module.get(BookingActionsService).dispatchDue(1);
    b = await f.tx.bookings.findById(bookingId).orFail();
    expect(b.actions[0].state).toBe('delivered');
    expect(b.actions[0].attempts).toBe(2);
    expect(sent[1]).toBe(sent[0]);
  });
  it('keeps unavailable integration actions pending and readable', async () => {
    const absent = new HotelDependencies(null, null, null, null, null, null);
    await new BookingActionsService(
      f.module.get(InventoryTransactionService),
      absent,
    ).dispatchDue(1);
    expect((await f.tx.bookings.findById(bookingId))?.actions[0].state).toBe(
      'pending',
    );
    expect(await f.tx.locks.countDocuments({ bookingId })).toBe(1);
  });
  it('allows parallel dispatchers to claim only one effect', async () => {
    const first = f.module.get(BookingActionsService),
      second = new BookingActionsService(
        f.module.get(InventoryTransactionService),
        f.module.get(HotelDependencies),
      );
    await Promise.all([first.dispatchDue(1), second.dispatchDue(1)]);
    const b = await f.tx.bookings.findById(bookingId).orFail();
    expect(b.actions[0].state).toBe('delivered');
    expect(b.actions[0].attempts).toBe(1);
    expect(sent).toHaveLength(1);
  });
  it('recovers an expired worker lease without accepting a stale acknowledgement', async () => {
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    deliver = async () => {
      if (++calls === 1) {
        enter();
        await held;
      }
    };
    const first = f.module.get(BookingActionsService).dispatchDue(1);
    await entered;
    f.setNow('2026-11-13T10:01:01Z');
    await new BookingActionsService(
      f.module.get(InventoryTransactionService),
      f.module.get(HotelDependencies),
    ).dispatchDue(1);
    release();
    await first;
    const b = await f.tx.bookings.findById(bookingId).orFail();
    expect(b.actions[0].state).toBe('delivered');
    expect(b.actions[0].attempts).toBe(2);
    expect(sent[0]).toBe(sent[1]);
  });
  it('acknowledges one action without erasing concurrently appended cancellation actions', async () => {
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    deliver = async () => {
      enter();
      await held;
    };
    const worker = f.module.get(BookingActionsService).dispatchDue(1);
    await entered;
    const cancellation = f.module.get(BookingCancellationService),
      quote = await cancellation.quote(owner, bookingId);
    await cancellation.cancel(owner, bookingId, {
      quoteId: quote.id,
      confirm: true,
    });
    release();
    await worker;
    const b = await f.tx.bookings.findById(bookingId).orFail();
    expect(b.actions).toHaveLength(3);
    expect(b.actions.filter((a) => a.state === 'delivered')).toHaveLength(1);
    expect(b.actions.filter((a) => a.state === 'pending')).toHaveLength(2);
    expect(await f.tx.locks.countDocuments({ bookingId })).toBe(0);
  });
});
