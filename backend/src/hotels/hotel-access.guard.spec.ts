import { Types } from 'mongoose';
import { ForbiddenException } from '@nestjs/common';
import { HotelDependencies } from './hotel-dependencies';
import { requireOwnerOrAdmin } from './hotel-access.guard';

describe('hotel trust boundaries', () => {
  it('fails closed without identity, references, reviews and media', async () => {
    const d = new HotelDependencies(null, null, null, null, null, null);
    await expect(
      d.authenticate({ headers: { 'x-user-role': 'admin' } } as never),
    ).rejects.toMatchObject({ status: 503 });
    await expect(d.currency('EGP')).rejects.toMatchObject({ status: 503 });
    await expect(d.summaries([])).rejects.toMatchObject({ status: 503 });
    await expect(
      d.photos([], { userId: new Types.ObjectId(), role: 'admin' }),
    ).rejects.toMatchObject({ status: 503 });
    expect(Object.values(d.readiness()).every((v) => !v)).toBe(true);
  });
  it('checks hotel assignment rather than trusting the moderator role', async () => {
    const hotelA = new Types.ObjectId(),
      hotelB = new Types.ObjectId();
    const actor = {
      userId: new Types.ObjectId(),
      role: 'hotel_moderator' as const,
    };
    const d = new HotelDependencies(
      {
        authenticate: async () => actor,
        assertHotelAssignment: async (_actor, hotel) => {
          if (!hotel.equals(hotelA)) throw new ForbiddenException();
        },
        guestNames: async () => new Map(),
      },
      null,
      null,
      null,
      null,
      null,
    );
    await expect(d.assertModerator(actor, hotelA)).resolves.toBeUndefined();
    await expect(d.assertModerator(actor, hotelB)).rejects.toMatchObject({
      status: 403,
    });
    expect(() =>
      requireOwnerOrAdmin(
        { userId: new Types.ObjectId(), role: 'traveler' },
        actor.userId,
      ),
    ).toThrow();
  });
  it('propagates disabled-account rejection from the real identity boundary', async () => {
    const d = new HotelDependencies(
      {
        authenticate: async () => {
          throw new ForbiddenException('Account suspended');
        },
        assertHotelAssignment: async () => {},
        guestNames: async () => new Map(),
      },
      null,
      null,
      null,
      null,
      null,
    );
    await expect(d.authenticate({} as never)).rejects.toMatchObject({
      status: 403,
    });
  });
});
