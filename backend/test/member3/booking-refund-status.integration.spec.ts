import { Types } from 'mongoose';
import { createMember3Fixture, seedInventory } from './member3-fixture';
import { HotelBookingsService } from '../../src/hotel-bookings/hotel-bookings.service';

describe('hotel booking details show the refund status (PAY-03)', () => {
  const stub = {
    status: undefined as string | undefined,
    calls: [] as string[][],
    findByBooking: async (type: string, id: string) => {
      stub.calls.push([type, id]);
      return stub.status ? [{ status: stub.status }] : [];
    },
  };
  let f: Awaited<ReturnType<typeof createMember3Fixture>>;
  let service: HotelBookingsService;
  beforeAll(async () => {
    f = await createMember3Fixture({ refunds: stub });
    service = f.module.get(HotelBookingsService);
  });
  afterAll(async () => {
    await f?.close();
  });

  it('adds refundStatus of the latest refund', async () => {
    const seed = await seedInventory(f);
    const b = await service.create(
      seed.actor,
      {
        hotelId: seed.hotelId.toString(),
        checkIn: '2026-12-01',
        checkOut: '2026-12-03',
        rooms: seed.rooms.map((r) => ({ roomId: r.id, adults: 1, childrenAges: [] })),
      },
      'refund-status',
    );
    const id = new Types.ObjectId(b.id);
    expect((await service.get(seed.actor, id)).refundStatus).toBeUndefined();
    stub.status = 'PENDING';
    expect((await service.get(seed.actor, id)).refundStatus).toBe('PENDING');
    expect(stub.calls).toContainEqual(['hotel', b.id]);
  });
});
