/**
 * M1 audit follow-ups: itinerary clone/public view/delete, itinerary reports and
 * moderation, author page itineraries, hidden content visible to its author,
 * and the tag / comment length limits.
 */
import { Types } from 'mongoose';
import request from 'supertest';
import { AdminModerationAdapter } from '../../src/reports/admin-moderation.adapter';
import { A, as, B, createPost, createTestApp, seedBooking, seedHotel, TestContext } from './helpers';

const ADMIN = '507f1f77bcf86cd799439099';
const oid = (s: string) => new Types.ObjectId(s);

describe('Itineraries and community (e2e)', () => {
  let ctx: TestContext;
  let adapter: AdminModerationAdapter;

  beforeAll(async () => {
    ctx = await createTestApp();
    adapter = ctx.app.get(AdminModerationAdapter);
  });
  afterAll(() => ctx.close());

  const bookingId = new Types.ObjectId();

  /** Seeds an itinerary with notes, a booking-linked activity + budget and a transport cost. */
  const seed = async (owner: string, visibility = 'public', title = 'Trip') => {
    await ctx.db
      .collection('users')
      .updateOne({ _id: oid(owner) }, { $set: { name: `User ${owner.slice(-4)}`, email: `${owner}@example.com`, status: 'active' } }, { upsert: true });
    const dayId = new Types.ObjectId();
    const city = new Types.ObjectId();
    const plainActivity = new Types.ObjectId();
    const linkedActivity = new Types.ObjectId();
    const id = (
      await ctx.db.collection('itineraries').insertOne({
        ownerId: oid(owner),
        title,
        countryIds: [new Types.ObjectId()],
        startDate: new Date('2026-12-20'),
        visibility,
        isHidden: false,
        days: [
          {
            _id: dayId,
            order: 1,
            cityId: city,
            notes: 'Bring a hat',
            activities: [
              { _id: plainActivity, title: 'Museum', images: [] },
              { _id: linkedActivity, title: 'Flight', images: [], bookingId },
            ],
            budgets: [
              { _id: new Types.ObjectId(), category: 'food', amountMinor: 500, currency: 'EUR' },
              { _id: new Types.ObjectId(), category: 'activities', amountMinor: 9000, currency: 'EUR', bookingId },
            ],
          },
        ],
        transportCosts: [
          {
            _id: new Types.ObjectId(),
            dayId,
            fromCityId: city,
            toCityId: new Types.ObjectId(),
            mode: 'train',
            amountMinor: 700,
            currency: 'EUR',
          },
        ],
      })
    ).insertedId.toString();
    return { id, dayId: dayId.toString(), linkedActivity: linkedActivity.toString() };
  };

  const itineraryDoc = (id: string) => ctx.db.collection('itineraries').findOne({ _id: oid(id) });

  describe('clone and public view', () => {
    it('clone copies notes, remaps transport dayId, skips booking links and entries', async () => {
      const src = await seed(A);
      const res = await as(request(ctx.http).post(`/api/itineraries/${src.id}/clone`), B).expect(201);
      const clone = await itineraryDoc(res.body._id ?? res.body.id);
      expect(clone).toBeTruthy();
      const day = clone!.days[0];
      expect(day.notes).toBe('Bring a hat');
      expect(day._id.toString()).not.toBe(src.dayId);
      expect(day.activities.map((a: { title: string }) => a.title)).toEqual(['Museum']);
      expect(day.budgets).toHaveLength(1);
      expect(day.budgets[0].category).toBe('food');
      expect(clone!.transportCosts).toHaveLength(1);
      expect(clone!.transportCosts[0].dayId.toString()).toBe(day._id.toString());
    });

    it('public view strips booking-linked activities and budget entries', async () => {
      const src = await seed(A);
      const res = await request(ctx.http).get(`/api/itineraries/public/${src.id}`).expect(200);
      const text = JSON.stringify(res.body);
      expect(text).not.toContain('Flight');
      expect(text).not.toContain(bookingId.toString());
      expect(text).not.toContain('9000');
      expect(text).toContain('Museum');
    });

    it('deleting the linked activity also deletes its paired budget entry', async () => {
      const src = await seed(A, 'private');
      await as(
        request(ctx.http).delete(`/api/itineraries/${src.id}/days/${src.dayId}/activities/${src.linkedActivity}`),
        A,
      ).expect(200);
      const doc = await itineraryDoc(src.id);
      expect(doc!.days[0].activities).toHaveLength(1);
      expect(doc!.days[0].budgets.map((b: { category: string }) => b.category)).toEqual(['food']);
    });
  });

  describe('itinerary reports and moderation', () => {
    const report = (user: string, targetId: string) =>
      as(request(ctx.http).post('/api/reports'), user).send({ targetType: 'itinerary', targetId, reason: 'spam' });
    const reportStatus = (id: string) => ctx.db.collection('reports').findOne({ _id: oid(id) });

    it('report -> admin hide: hidden from public, still visible to owner; reports closed', async () => {
      const src = await seed(A);
      const r = (await report(B, src.id).expect(201)).body.id as string;
      await adapter.hideContent('itinerary', src.id, ADMIN);
      await request(ctx.http).get(`/api/itineraries/public/${src.id}`).expect(404);
      await as(request(ctx.http).get(`/api/itineraries/${src.id}`), A).expect(200);
      expect((await reportStatus(r))!.status).toBe('action_taken');
    });

    it('report -> admin delete removes the itinerary', async () => {
      const src = await seed(A);
      await report(B, src.id).expect(201);
      await adapter.deleteContent('itinerary', src.id, ADMIN);
      expect(await itineraryDoc(src.id)).toBeNull();
    });

    it('reporting a missing itinerary -> 404; twice -> 409', async () => {
      await report(B, new Types.ObjectId().toString()).expect(404);
      const src = await seed(A);
      await report(B, src.id).expect(201);
      await report(B, src.id).expect(409);
    });

    it('owner deleting the itinerary closes its pending reports', async () => {
      const src = await seed(A);
      const r = (await report(B, src.id).expect(201)).body.id as string;
      await as(request(ctx.http).delete(`/api/itineraries/${src.id}`), A).expect(204);
      const doc = await reportStatus(r);
      expect(doc!.status).toBe('closed');
      expect(doc!.closeReason).toBe('content_deleted_by_author');
    });
  });

  describe('author page itineraries (BLG-12)', () => {
    it('lists only the author\'s public, visible itineraries', async () => {
      const author = new Types.ObjectId().toString();
      const pub = await seed(author, 'public', 'Open trip');
      await seed(author, 'private', 'Secret trip');
      const hidden = await seed(author, 'public', 'Hidden trip');
      await ctx.db.collection('itineraries').updateOne({ _id: oid(hidden.id) }, { $set: { isHidden: true } });
      await createPost(ctx.http, author, { status: 'published' });
      const res = await request(ctx.http).get(`/api/authors/${author}`).expect(200);
      expect(res.body.itineraries.map((i: { id: string }) => i.id)).toEqual([pub.id]);
    });
  });

  describe('hidden content stays visible to its author (GEN-10)', () => {
    it('hidden comment: author sees it, others do not', async () => {
      const postId = (await createPost(ctx.http, A, { status: 'published' })).id;
      const c = (
        await as(request(ctx.http).post(`/api/posts/${postId}/comments`), B).send({ content: 'hello' }).expect(201)
      ).body.id as string;
      await adapter.hideContent('comment', c, ADMIN);
      const ids = async (user?: string) => {
        const req = request(ctx.http).get(`/api/posts/${postId}/comments`);
        return (await (user ? as(req, user) : req).expect(200)).body.data.map((x: { id: string }) => x.id);
      };
      expect(await ids(B)).toContain(c);
      expect(await ids(A)).not.toContain(c);
      expect(await ids()).not.toContain(c);
    });

    it('hidden review: author sees it, others do not', async () => {
      const hotel = await seedHotel(ctx.db);
      const booking = await seedBooking(ctx.db, B, hotel);
      const rv = (
        await as(request(ctx.http).post(`/api/hotel-bookings/${booking}/review`), B, 'user')
          .send({ rating: 4 })
          .expect(201)
      ).body.id as string;
      await adapter.hideContent('review', rv, ADMIN);
      const ids = async (user?: string) => {
        const req = request(ctx.http).get(`/api/hotels/${hotel}/reviews`);
        return (await (user ? as(req, user) : req).expect(200)).body.data.map((x: { id: string }) => x.id);
      };
      expect(await ids(B)).toContain(rv);
      expect(await ids(A)).not.toContain(rv);
      expect(await ids()).not.toContain(rv);
    });
  });

  describe('limits', () => {
    it('post with 6 tags -> 400, 5 tags -> 201', async () => {
      const post = (tags: string[]) =>
        as(request(ctx.http).post('/api/posts'), A).send({ title: 'Cairo on a Budget', content: 'Day 1: the Pyramids of Giza.', status: 'draft', tags });
      await post(['tag-a', 'tag-b', 'tag-c', 'tag-d', 'tag-e', 'tag-f']).expect(400);
      await post(['tag-a', 'tag-b', 'tag-c', 'tag-d', 'tag-e']).expect(201);
    });

    it('comment of 501 characters -> 400, 500 -> 201', async () => {
      const postId = (await createPost(ctx.http, A, { status: 'published' })).id;
      const post = (n: number) =>
        as(request(ctx.http).post(`/api/posts/${postId}/comments`), B).send({ content: 'x'.repeat(n) });
      await post(501).expect(400);
      await post(500).expect(201);
    });
  });
});
