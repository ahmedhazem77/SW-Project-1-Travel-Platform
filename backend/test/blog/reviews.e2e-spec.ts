/**
 * Phase 5: hotel reviews (HTL-23, HTL-24), hotel rating totals, Member 3's read
 * port, and reporting/moderating reviews (GEN-09, GEN-10).
 * Eligibility comes from Member 3's real BookingLifecycleService.reviewEligibility;
 * hotels, rooms and bookings are seeded as complete documents through their models.
 */
import { Types } from 'mongoose';
import request from 'supertest';
import { ModerationAction } from '../../src/reports/reports.constants';
import { ModerationService } from '../../src/reports/moderation.service';
import { ReviewReadService } from '../../src/reviews/review-read.service';
import { A, as, B, createTestApp, seedBooking, seedHotel, TestContext } from './helpers';

const C = '507f1f77bcf86cd799439033';
const ADMIN = '507f1f77bcf86cd799439099';
const GOOD = 'Spotless room and very friendly staff.';

describe('Hotel reviews (e2e)', () => {
  let ctx: TestContext;
  let read: ReviewReadService;
  let mod: ModerationService;

  beforeAll(async () => {
    ctx = await createTestApp();
    read = ctx.app.get(ReviewReadService);
    mod = ctx.app.get(ModerationService);
  });
  afterAll(() => ctx.close());

  const post = (bookingId: string, userId: string, body: Record<string, unknown>, role?: string) =>
    as(request(ctx.http).post(`/api/hotel-bookings/${bookingId}/review`), userId, role).send(body);
  const review = async (bookingId: string, userId: string, rating: number, comment = GOOD) =>
    (await post(bookingId, userId, { rating, comment }).expect(201)).body as { id: string; [k: string]: any };
  const rating = async (hotelId: string) => read.rating(new Types.ObjectId(hotelId));
  const list = (hotelId: string, qs = '') => request(ctx.http).get(`/api/hotels/${hotelId}/reviews${qs}`);

  // ---------------------------------------------------------------- create (HTL-23)
  describe('create', () => {
    let hotel: string;
    let booking: string;

    beforeAll(async () => {
      hotel = await seedHotel(ctx.db);
      booking = await seedBooking(ctx.db, A, hotel, 'completed', '2026-10-12');
    });

    it('V1a without auth -> 401', () =>
      request(ctx.http).post(`/api/hotel-bookings/${booking}/review`).send({ rating: 5, comment: GOOD }).expect(401));

    it('V1b as admin -> 403', () => post(booking, A, { rating: 5, comment: GOOD }, 'admin').expect(403));

    it('V2 owner of a completed stay reviews it -> 201, public fields only', async () => {
      const res = await post(booking, A, { rating: 5, comment: `  ${GOOD}  ` }).expect(201);
      expect(res.body).toMatchObject({ hotelId: hotel, rating: 5, comment: GOOD, stayMonth: '2026-10', editedAt: null });
      expect(res.body.reviewer.id).toBe(A);
      expect(res.body).not.toHaveProperty('booking');
      expect(res.body).not.toHaveProperty('bookingId');
      expect(await rating(hotel)).toEqual({ average: 5, count: 1 });
    });

    it('V3 a second review for the same booking -> 409', () =>
      post(booking, A, { rating: 3, comment: GOOD }).expect(409));

    it("V4 another user reviewing A's booking -> 404 (not revealed)", () =>
      post(booking, B, { rating: 1, comment: GOOD }).expect(404));

    it.each(['pending', 'confirmed', 'expired', 'cancelled'] as const)(
      'V5 a %s booking is not eligible -> 403',
      async (status) => {
        const b = await seedBooking(ctx.db, A, hotel, status);
        await post(b, A, { rating: 4, comment: GOOD }).expect(403);
      },
    );

    it("V5b a confirmed stay whose checkout has passed is completed by Member 3's reviewEligibility -> eligible, 201", async () => {
      const h = await seedHotel(ctx.db, 'Checked-out Hotel');
      const b = await seedBooking(ctx.db, A, h, 'confirmed', '2026-10-12');
      const before = await ctx.db.collection('hotelBookings').findOne({ _id: new Types.ObjectId(b) });
      expect(before!.status).toBe('confirmed');

      const res = await post(b, A, { rating: 4, comment: GOOD }).expect(201);
      expect(res.body).toMatchObject({ hotelId: h, rating: 4, stayMonth: '2026-10' });
      const after = await ctx.db.collection('hotelBookings').findOne({ _id: new Types.ObjectId(b) });
      expect(after!.status).toBe('completed');
      expect(await rating(h)).toEqual({ average: 4, count: 1 });
    });

    it('V6a non-existent booking -> 404; invalid id -> 400', async () => {
      await post('6738b1c2d3e4f5a6b7c8d9e0', A, { rating: 4, comment: GOOD }).expect(404);
      await post('abc', A, { rating: 4, comment: GOOD }).expect(400);
    });

    it.each([
      ['rating 0', { rating: 0, comment: GOOD }],
      ['rating 6', { rating: 6, comment: GOOD }],
      ['rating 4.5 (not a whole number)', { rating: 4.5, comment: GOOD }],
      ['rating as a string', { rating: '5', comment: GOOD }],
      ['comment of 9 characters', { rating: 4, comment: '123456789' }],
      ['comment of 1001 characters', { rating: 4, comment: 'x'.repeat(1001) }],
      ['unknown field', { rating: 4, comment: GOOD, hotel: '6738a1b2c3d4e5f6a7b8c9d0' }],
    ])('V7 %s -> 400', async (_n, body) => {
      const b = await seedBooking(ctx.db, B, hotel);
      await post(b, B, body).expect(400);
    });

    it('V7b HTL-23 rating-only review (no comment) -> 201', async () => {
      const other = await seedHotel(ctx.db);
      const b = await seedBooking(ctx.db, B, other);
      await post(b, B, { rating: 4 }).expect(201);
      expect(await rating(other)).toEqual({ average: 4, count: 1 });
    });

    it('V8 rejected attempts did not change the rating', async () => {
      expect(await rating(hotel)).toEqual({ average: 5, count: 1 });
    });

    it('V9 5 simultaneous reviews of one booking -> exactly one 201, rating counted once', async () => {
      const h = await seedHotel(ctx.db, 'Race Hotel');
      const b = await seedBooking(ctx.db, B, h);
      const results = await Promise.all(Array.from({ length: 5 }, () => post(b, B, { rating: 4, comment: GOOD })));
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
      expect(await rating(h)).toEqual({ average: 4, count: 1 });
    });
  });

  // ---------------------------------------------------------------- list (HTL-24) + rating
  describe('list and rating', () => {
    let hotel: string;
    const ids: Record<number, string> = {};

    beforeAll(async () => {
      hotel = await seedHotel(ctx.db, 'Sorted Hotel');
      // Created in this order: 4, 5, 4 -> newest first is the second "4".
      ids[1] = (await review(await seedBooking(ctx.db, A, hotel), A, 4)).id;
      ids[2] = (await review(await seedBooking(ctx.db, B, hotel), B, 5)).id;
      ids[3] = (await review(await seedBooking(ctx.db, C, hotel), C, 4)).id;
    });

    it('L1 average of 4, 5, 4 is 4.3 (1 decimal), count 3', async () => {
      expect(await rating(hotel)).toEqual({ average: 4.3, count: 3 });
    });

    it('L2 public list, newest first by default', async () => {
      const res = await list(hotel).expect(200);
      expect(res.body.data.map((r: any) => r.id)).toEqual([ids[3], ids[2], ids[1]]);
      expect(res.body).toMatchObject({ page: 1, limit: 10, total: 3, totalPages: 1 });
    });

    it('L3 sort=highest and sort=lowest', async () => {
      const high = await list(hotel, '?sort=highest').expect(200);
      expect(high.body.data.map((r: any) => r.rating)).toEqual([5, 4, 4]);
      const low = await list(hotel, '?sort=lowest').expect(200);
      expect(low.body.data.map((r: any) => r.rating)).toEqual([4, 4, 5]);
    });

    it('L4 pagination: limit=2&page=2 -> one item', async () => {
      const res = await list(hotel, '?limit=2&page=2').expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
    });

    it('L5 unknown hotel -> 404; invalid id -> 400; bad sort -> 400', async () => {
      await list('6738a1b2c3d4e5f6a7b8c9ff').expect(404);
      await list('abc').expect(400);
      await list(hotel, '?sort=best').expect(400);
    });

    it('L6 a hotel with no reviews -> empty list', async () => {
      const empty = await seedHotel(ctx.db, 'Empty Hotel');
      const res = await list(empty).expect(200);
      expect(res.body).toMatchObject({ data: [], total: 0 });
    });

    it("L7 Member 3's summaries: an entry for EVERY requested hotel, {null, 0} when unrated", async () => {
      const unrated = await seedHotel(ctx.db, 'Unrated Hotel');
      const map = await read.summaries([new Types.ObjectId(hotel), new Types.ObjectId(unrated)]);
      expect(map.get(hotel)).toEqual({ average: 4.3, count: 3 });
      expect(map.get(unrated)).toEqual({ average: null, count: 0 });
      expect(map.size).toBe(2);
    });

    it("L8 Member 3's list(): newest first, items + total", async () => {
      const res = await read.list(new Types.ObjectId(hotel), 1, 2);
      expect(res.total).toBe(3);
      expect(res.items.map((r) => r.id)).toEqual([ids[3], ids[2]]);
      expect(res.items[0]).not.toHaveProperty('booking');
    });
  });

  // ---------------------------------------------------------------- edit / delete (HTL-23)
  describe('edit and delete', () => {
    let hotel: string;
    let booking: string;
    let id: string;

    beforeAll(async () => {
      hotel = await seedHotel(ctx.db, 'Edit Hotel');
      booking = await seedBooking(ctx.db, A, hotel);
      id = (await review(booking, A, 2)).id;
      await review(await seedBooking(ctx.db, B, hotel), B, 4);
    });

    it('E1 author edits rating 2 -> 5: 200, editedAt set, average (2+4 -> 5+4) 3 -> 4.5', async () => {
      expect(await rating(hotel)).toEqual({ average: 3, count: 2 });
      const res = await as(request(ctx.http).patch(`/api/reviews/${id}`), A).send({ rating: 5 }).expect(200);
      expect(res.body.rating).toBe(5);
      expect(res.body.editedAt).not.toBeNull();
      expect(await rating(hotel)).toEqual({ average: 4.5, count: 2 });
    });

    it('E2 editing only the comment leaves the rating unchanged', async () => {
      await as(request(ctx.http).patch(`/api/reviews/${id}`), A).send({ comment: 'Changed my mind, loved it.' }).expect(200);
      expect(await rating(hotel)).toEqual({ average: 4.5, count: 2 });
    });

    it("E3 B edits A's review -> 403; empty body -> 400; bad rating -> 400; invalid id -> 400", async () => {
      await as(request(ctx.http).patch(`/api/reviews/${id}`), B).send({ rating: 1 }).expect(403);
      await as(request(ctx.http).patch(`/api/reviews/${id}`), A).send({}).expect(400);
      await as(request(ctx.http).patch(`/api/reviews/${id}`), A).send({ rating: 7 }).expect(400);
      await as(request(ctx.http).patch('/api/reviews/abc'), A).send({ rating: 3 }).expect(400);
    });

    it("E4 B deletes A's review -> 403", () => as(request(ctx.http).delete(`/api/reviews/${id}`), B).expect(403));

    it('E5 A deletes own review -> 204; rating back to B\'s 4; repeat -> 404', async () => {
      await as(request(ctx.http).delete(`/api/reviews/${id}`), A).expect(204);
      expect(await rating(hotel)).toEqual({ average: 4, count: 1 });
      await as(request(ctx.http).delete(`/api/reviews/${id}`), A).expect(404);
    });

    it('E6 after deleting, A may review the same booking again -> 201 (agreed policy)', async () => {
      await review(booking, A, 3);
      expect(await rating(hotel)).toEqual({ average: 3.5, count: 2 });
    });

    it('E7 deleting the last review -> {null, 0}', async () => {
      const h = await seedHotel(ctx.db, 'Lonely Hotel');
      const r = await review(await seedBooking(ctx.db, C, h), C, 5);
      await as(request(ctx.http).delete(`/api/reviews/${r.id}`), C).expect(204);
      expect(await rating(h)).toEqual({ average: null, count: 0 });
    });
  });

  // ---------------------------------------------------------------- reporting + moderation (GEN-09, GEN-10)
  describe('reporting and moderation', () => {
    let hotel: string;

    beforeEach(async () => {
      hotel = await seedHotel(ctx.db, `Moderated ${Date.now()}`);
      ctx.notifications.length = 0;
    });

    const reportReview = (userId: string, reviewId: string) =>
      as(request(ctx.http).post('/api/reports'), userId).send({ targetType: 'review', targetId: reviewId, reason: 'harassment' });
    const getReport = (id: string) => ctx.db.collection('reports').findOne({ _id: new Types.ObjectId(id) });

    it('X1 B reports A\'s review -> 201 with snapshot; A reporting own review -> 403', async () => {
      const r = await review(await seedBooking(ctx.db, A, hotel), A, 1, 'Terrible, the manager is a liar.');
      const res = await reportReview(B, r.id).expect(201);
      expect(res.body.snapshot).toEqual({ authorId: A, title: null, excerpt: 'Terrible, the manager is a liar.' });
      await reportReview(A, r.id).expect(403);
    });

    it('X2 hiding a review removes it from the list AND the rating; unhide restores both', async () => {
      const r1 = await review(await seedBooking(ctx.db, A, hotel), A, 1);
      await review(await seedBooking(ctx.db, B, hotel), B, 5);
      const rep = (await reportReview(B, r1.id).expect(201)).body.id;
      expect(await rating(hotel)).toEqual({ average: 3, count: 2 });

      const res = await mod.resolveReport(rep, ModerationAction.HIDE, ADMIN);
      expect(res.status).toBe('action_taken');
      expect(await rating(hotel)).toEqual({ average: 5, count: 1 });
      expect((await list(hotel).expect(200)).body.data.map((x: any) => x.id)).not.toContain(r1.id);
      expect(ctx.notifications.map((n) => n.type).sort()).toEqual(['content_hidden', 'report_resolved']);

      expect((await mod.hideContent('review', r1.id, ADMIN)).changed).toBe(false); // no double count
      expect(await rating(hotel)).toEqual({ average: 5, count: 1 });

      await as(request(ctx.http).patch(`/api/reviews/${r1.id}`), A).send({ rating: 5 }).expect(403);
      await reportReview(C, r1.id).expect(404);

      expect((await mod.unhideContent('review', r1.id, ADMIN)).changed).toBe(true);
      expect(await rating(hotel)).toEqual({ average: 3, count: 2 });
    });

    it('X3 author deleting a HIDDEN review does not change the rating again', async () => {
      const r1 = await review(await seedBooking(ctx.db, A, hotel), A, 1);
      await review(await seedBooking(ctx.db, B, hotel), B, 5);
      await mod.hideContent('review', r1.id, ADMIN);
      expect(await rating(hotel)).toEqual({ average: 5, count: 1 });
      await as(request(ctx.http).delete(`/api/reviews/${r1.id}`), A).expect(204);
      expect(await rating(hotel)).toEqual({ average: 5, count: 1 });
    });

    it('X4 admin deleteContent(review): removed, rating updated, report action_taken, audited', async () => {
      const r = await review(await seedBooking(ctx.db, A, hotel), A, 2);
      const rep = (await reportReview(B, r.id).expect(201)).body.id;
      const res = await mod.deleteContent('review', r.id, ADMIN);
      expect(res).toEqual({ targetType: 'review', targetId: r.id, action: 'delete', changed: true, reportsClosed: 1 });
      expect(await rating(hotel)).toEqual({ average: null, count: 0 });
      expect(await getReport(rep)).toMatchObject({ status: 'action_taken', action: 'delete' });
      const audit = await ctx.db.collection('auditlogs').findOne({ targetId: r.id });
      expect(audit).toMatchObject({ action: 'content_deleted', targetType: 'review' });
    });

    it('X5 author deleting a reported review closes the report (content_deleted_by_author)', async () => {
      const r = await review(await seedBooking(ctx.db, A, hotel), A, 2);
      const rep = (await reportReview(B, r.id).expect(201)).body.id;
      await as(request(ctx.http).delete(`/api/reviews/${r.id}`), A).expect(204);
      expect(await getReport(rep)).toMatchObject({ status: 'closed', closeReason: 'content_deleted_by_author' });
    });
  });
});
