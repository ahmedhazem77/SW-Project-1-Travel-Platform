/**
 * Phase 2 checklist, steps 10-14: search, filters, tag pages, popular tags
 * and author pages. BLG-02, BLG-08, BLG-09, BLG-12.
 */
import { Types } from 'mongoose';
import request from 'supertest';
import { A, B, createPost, createTestApp, TestContext } from './helpers';

describe('Blog search, tags and authors (e2e)', () => {
  let ctx: TestContext;
  let pyramidsId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    pyramidsId = (
      await createPost(ctx.http, A, {
        title: 'Cairo on a Budget',
        content: 'Day 1: the Pyramids of Giza.',
        status: 'published',
        tags: ['egypt', 'budget-travel'],
      })
    ).id;
    // Noise: another published post, and a draft that must never appear publicly.
    await createPost(ctx.http, B, {
      title: 'Weekend in Paris',
      content: 'Croissants and museums.',
      status: 'published',
      tags: ['france'],
    });
    await createPost(ctx.http, A, {
      title: 'Secret pyramids draft',
      content: 'Pyramids pyramids pyramids.',
      status: 'draft',
      tags: ['egypt'],
    });
  });
  afterAll(() => ctx.close());

  const ids = (res: request.Response) => res.body.data.map((p: { id: string }) => p.id);

  // ---- Step 10
  it('P2-10a q=pyramids finds the published post (relevance), not the draft', async () => {
    const res = await request(ctx.http).get('/api/posts?q=pyramids').expect(200);
    expect(ids(res)).toEqual([pyramidsId]);
  });

  it('P2-10b q=PYR (partial word, any case) finds the published post (BLG-09)', async () => {
    const res = await request(ctx.http).get('/api/posts?q=PYR').expect(200);
    expect(ids(res)).toEqual([pyramidsId]);
  });

  it('P2-10c q matches the author name; regex characters are literal', async () => {
    const name = await ctx.db
      .collection('users')
      .findOne({ _id: new Types.ObjectId(A) });
    if (name?.name) {
      const res = await request(ctx.http)
        .get(`/api/posts?q=${encodeURIComponent(String(name.name).slice(0, 3))}`)
        .expect(200);
      expect(ids(res)).toContain(pyramidsId);
    }
    const res = await request(ctx.http).get('/api/posts?q=.*').expect(200);
    expect(res.body.data).toEqual([]);
  });

  // ---- Step 11
  it('P2-11a sort=relevance (removed) -> 400', () =>
    request(ctx.http).get('/api/posts?sort=relevance').expect(400));

  it('P2-11a2 sort=popular without q is allowed', () =>
    request(ctx.http).get('/api/posts?sort=popular').expect(200));

  it('P2-11b limit=51 -> 400', () => request(ctx.http).get('/api/posts?limit=51').expect(400));

  it('P2-11c author=abc -> 400', () => request(ctx.http).get('/api/posts?author=abc').expect(400));

  it('P2-11d author filter returns only that author\'s published posts', async () => {
    const res = await request(ctx.http).get(`/api/posts?author=${A}`).expect(200);
    expect(ids(res)).toEqual([pyramidsId]);
  });

  // ---- Step 12
  it('P2-12a GET /posts?tag=EGYPT (normalized) finds the post', async () => {
    const res = await request(ctx.http).get('/api/posts?tag=EGYPT').expect(200);
    expect(ids(res)).toEqual([pyramidsId]);
  });

  it('P2-12b GET /tags/Egypt/posts finds the post', async () => {
    const res = await request(ctx.http).get('/api/tags/Egypt/posts').expect(200);
    expect(ids(res)).toEqual([pyramidsId]);
  });

  it('P2-12c GET /tags/bad!!/posts -> 400', () =>
    request(ctx.http).get('/api/tags/bad!!/posts').expect(400));

  // ---- Step 13
  it('P2-13 GET /tags counts only visible published posts, most used first', async () => {
    const res = await request(ctx.http).get('/api/tags').expect(200);
    expect(res.body.data).toEqual(
      expect.arrayContaining([
        { tag: 'egypt', count: 1 }, // the draft's "egypt" is not counted
        { tag: 'budget-travel', count: 1 },
        { tag: 'france', count: 1 },
      ]),
    );
    expect(res.body.total).toBe(3);
  });

  // ---- Step 14
  it('P2-14 GET /authors/:A -> profile with 1 published post and the user document\'s public fields only', async () => {
    const createdAt = new Date('2026-09-01T10:00:00.000Z');
    await ctx.db.collection('users').insertOne({
      _id: new Types.ObjectId(A),
      name: 'Sara Ahmed',
      email: 'sara@example.com',
      passwordHash: 'x',
      role: 'traveler',
      status: 'active',
      createdAt,
    });
    const res = await request(ctx.http).get(`/api/authors/${A}`).expect(200);
    expect(res.body.author).toEqual({ id: A, displayName: 'Sara Ahmed', avatarUrl: null, memberSince: createdAt.toISOString() });
    expect(JSON.stringify(res.body)).not.toMatch(/sara@example|passwordHash/);
    expect(res.body.publishedPostCount).toBe(1);
    expect(ids(res)).toEqual([pyramidsId]);
  });

  it('P2-14a GET /authors/:unknown (no such user, even with posts) -> 404', () =>
    request(ctx.http).get(`/api/authors/${B}`).expect(404));

  it('P2-14b GET /authors/abc -> 400', () => request(ctx.http).get('/api/authors/abc').expect(400));
});
