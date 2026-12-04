/**
 * Phase 3 checklist, steps 1-7: likes, likedByMe and likeCount. BLG-06.
 */
import { Types } from 'mongoose';
import request from 'supertest';
import { A, as, B, createPost, createTestApp, TestContext } from './helpers';

describe('Blog likes (e2e)', () => {
  let ctx: TestContext;
  let P: string;
  let other: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    // `other` is published first so P is "newest"; most_liked must still put P first.
    other = (await createPost(ctx.http, A, { title: 'Other post', status: 'published' })).id;
    P = (await createPost(ctx.http, A, { status: 'published' })).id;
  });
  afterAll(() => ctx.close());

  // ---- Step 1
  it('P3-1a like without auth -> 401', () => request(ctx.http).post(`/api/posts/${P}/like`).expect(401));

  it('P3-1b like as admin -> 403', () =>
    as(request(ctx.http).post(`/api/posts/${P}/like`), B, 'admin').expect(403));

  // ---- Step 2
  it('P3-2a B likes P -> 201 { liked: true, likeCount: 1 }', async () => {
    const res = await as(request(ctx.http).post(`/api/posts/${P}/like`), B).expect(201);
    expect(res.body).toEqual({ liked: true, likeCount: 1 });
  });

  it('P3-2b B likes P again -> 409', () =>
    as(request(ctx.http).post(`/api/posts/${P}/like`), B).expect(409));

  // ---- Step 3
  it('P3-3a GET /posts/P as B -> likedByMe true', async () => {
    const res = await as(request(ctx.http).get(`/api/posts/${P}`), B).expect(200);
    expect(res.body.likedByMe).toBe(true);
    expect(res.body.likeCount).toBe(1);
  });

  it('P3-3b GET /posts/P as A -> likedByMe false', async () => {
    const res = await as(request(ctx.http).get(`/api/posts/${P}`), A).expect(200);
    expect(res.body.likedByMe).toBe(false);
  });

  it('P3-3c GET /posts/P as guest -> no likedByMe field', async () => {
    const res = await request(ctx.http).get(`/api/posts/${P}`).expect(200);
    expect(res.body).not.toHaveProperty('likedByMe');
  });

  // ---- Step 4
  it('P3-4a GET /posts as B -> every item has likedByMe', async () => {
    const res = await as(request(ctx.http).get('/api/posts'), B).expect(200);
    const byId = Object.fromEntries(res.body.data.map((p: any) => [p.id, p.likedByMe]));
    expect(byId).toEqual({ [P]: true, [other]: false });
  });

  it('P3-4b GET /posts?sort=most_liked -> P first', async () => {
    const res = await request(ctx.http).get('/api/posts?sort=most_liked').expect(200);
    expect(res.body.data[0].id).toBe(P);
  });

  it('P3-4c likedByMe also on /tags/:tag/posts, /authors/:id and /posts/mine', async () => {
    await as(request(ctx.http).patch(`/api/posts/${P}`), A).send({ tags: ['egypt'] }).expect(200);
    const tag = await as(request(ctx.http).get('/api/tags/egypt/posts'), B).expect(200);
    expect(tag.body.data[0].likedByMe).toBe(true);
    // /authors/:id is 404 for an unknown user, so the author needs a user document.
    await ctx.db.collection('users').insertOne({ _id: new Types.ObjectId(A), name: 'Author A', status: 'active' });
    const author = await as(request(ctx.http).get(`/api/authors/${A}`), B).expect(200);
    expect(author.body.data.find((p: any) => p.id === P).likedByMe).toBe(true);
    const mine = await as(request(ctx.http).get('/api/posts/mine'), A).expect(200);
    expect(mine.body.data.every((p: any) => p.likedByMe === false)).toBe(true);
  });

  // ---- Step 5
  it('P3-5a B unlikes P -> 200 { liked: false, likeCount: 0 }', async () => {
    const res = await as(request(ctx.http).delete(`/api/posts/${P}/like`), B).expect(200);
    expect(res.body).toEqual({ liked: false, likeCount: 0 });
  });

  it('P3-5b B unlikes again -> 404', () =>
    as(request(ctx.http).delete(`/api/posts/${P}/like`), B).expect(404));

  // ---- Step 6
  it('P3-6 A likes own post -> 201 (allowed)', async () => {
    const res = await as(request(ctx.http).post(`/api/posts/${P}/like`), A).expect(201);
    expect(res.body).toEqual({ liked: true, likeCount: 1 });
  });

  // ---- Step 7
  it("P3-7a B likes A's draft -> 404", async () => {
    const draft = await createPost(ctx.http, A, { status: 'draft' });
    await as(request(ctx.http).post(`/api/posts/${draft.id}/like`), B).expect(404);
  });

  it('P3-7b like /posts/abc -> 400', () =>
    as(request(ctx.http).post('/api/posts/abc/like'), B).expect(400));

  // ---- Extra: concurrency (unique index + transaction)
  it('P3-extra 5 simultaneous likes by the same user -> exactly one 201, likeCount +1', async () => {
    const before = (await request(ctx.http).get(`/api/posts/${other}`)).body.likeCount;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => as(request(ctx.http).post(`/api/posts/${other}/like`), B)),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    const after = (await request(ctx.http).get(`/api/posts/${other}`)).body.likeCount;
    expect(after).toBe(before + 1);
    expect(await ctx.db.collection('likes').countDocuments({ user: { $exists: true } })).toBe(2);
  });
});
