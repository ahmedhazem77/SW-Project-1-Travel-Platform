/** HTL-26: a hotel moderator assigned to the hotel replies once to a review. */
import { Types } from 'mongoose';
import request from 'supertest';
import { AuditModule } from '../../src/admin/audit.module';
import { IdentityAdapter } from '../../src/hotels/adapters/platform.adapters';
import { A, as, B, createTestApp, seedBooking, seedHotel, TestContext } from './helpers';
import { ForbiddenException } from '@nestjs/common';

const MOD = '507f1f77bcf86cd7994390a1';
const OTHER_MOD = '507f1f77bcf86cd7994390a2';
const GOOD = 'Spotless room and very friendly staff.';

describe('Hotel review reply (e2e)', () => {
  let ctx: TestContext;
  let hotel: string;
  let otherHotel: string;
  let reviewId: string;
  const assigned = new Map<string, string>();

  beforeAll(async () => {
    // The moderator assignment service belongs to Member 1; stand in for the port's real lookup.
    // The shared blog harness omits the global AuditModule that ReportsModule needs.
    ctx = await createTestApp({
      imports: [AuditModule],
      overrides: [
        {
          provide: IdentityAdapter,
          useValue: {
            assertHotelAssignment: async (actor: { userId: Types.ObjectId }, hotelId: Types.ObjectId) => {
              if (assigned.get(actor.userId.toString()) !== hotelId.toString())
                throw new ForbiddenException('You can only manage your assigned hotel');
            },
          },
        },
      ],
    });
    hotel = await seedHotel(ctx.db);
    otherHotel = await seedHotel(ctx.db, 'Other Hotel');
    assigned.set(MOD, hotel);
    assigned.set(OTHER_MOD, otherHotel);
    const booking = await seedBooking(ctx.db, A, hotel, 'completed');
    const res = await as(request(ctx.http).post(`/api/hotel-bookings/${booking}/review`), A).send({
      rating: 4,
      comment: GOOD,
    });
    reviewId = res.body.id;
  });
  afterAll(() => ctx.close());

  const reply = (id: string, userId: string, role: string | undefined, body: unknown) =>
    as(request(ctx.http).post(`/api/reviews/${id}/reply`), userId, role).send(body as object);

  it('without auth -> 401', () =>
    request(ctx.http).post(`/api/reviews/${reviewId}/reply`).send({ text: 'Thanks' }).expect(401));

  it('traveler -> 403', () => reply(reviewId, B, undefined, { text: 'Thanks' }).expect(403));

  it('moderator of another hotel -> 403', () =>
    reply(reviewId, OTHER_MOD, 'hotel_moderator', { text: 'Thanks' }).expect(403));

  it.each([
    ['empty', { text: '' }],
    ['blank', { text: '   ' }],
    ['missing', {}],
    ['oversized', { text: 'x'.repeat(1001) }],
  ])('%s text -> 400', (_n, body) => reply(reviewId, MOD, 'hotel_moderator', body).expect(400));

  it('unknown review -> 404', () =>
    reply(new Types.ObjectId().toString(), MOD, 'hotel_moderator', { text: 'Thanks' }).expect(404));

  it('assigned moderator replies -> 201, then it shows in the hotel review list', async () => {
    const res = await reply(reviewId, MOD, 'hotel_moderator', { text: '  Thank you!  ' }).expect(201);
    expect(res.body.reply).toMatchObject({ text: 'Thank you!', moderatorId: MOD });
    const list = await request(ctx.http).get(`/api/hotels/${hotel}/reviews`).expect(200);
    expect(list.body.data[0].reply).toMatchObject({ text: 'Thank you!', moderatorId: MOD });
  });

  it('two simultaneous replies -> one 201, one 409', async () => {
    const booking = await seedBooking(ctx.db, B, hotel, 'completed');
    const { body } = await as(request(ctx.http).post(`/api/hotel-bookings/${booking}/review`), B).send({
      rating: 3,
      comment: GOOD,
    });
    const results = await Promise.all([
      reply(body.id, MOD, 'hotel_moderator', { text: 'One' }),
      reply(body.id, MOD, 'hotel_moderator', { text: 'Two' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('second reply -> 409', () => reply(reviewId, MOD, 'hotel_moderator', { text: 'Again' }).expect(409));
});
