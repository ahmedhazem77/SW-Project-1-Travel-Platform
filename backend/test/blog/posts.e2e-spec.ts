/**
 * Phase 2 checklist, steps 1-9 (+ step 19 without images): post CRUD,
 * drafts, publishing, ownership and validation. BLG-01..BLG-04, BLG-08.
 */
import request from 'supertest';
import { A, as, B, createPost, createTestApp, TestContext } from './helpers';

describe('Blog posts (e2e)', () => {
  let ctx: TestContext;
  let draftId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(() => ctx.close());

  // ---- Step 1
  it('P2-1a POST /posts without auth headers -> 401', () =>
    request(ctx.http).post('/api/posts').send({ title: 'abc', content: 'x' }).expect(401));

  it('P2-1b POST /posts as admin -> 403 (only role "user" may blog)', () =>
    as(request(ctx.http).post('/api/posts'), A, 'admin')
      .send({ title: 'abc', content: 'x' })
      .expect(403));

  // ---- Step 2
  it('P2-2 POST /posts as A creates a draft with normalized tags -> 201', async () => {
    const res = await as(request(ctx.http).post('/api/posts'), A)
      .send({
        title: 'Cairo on a Budget',
        content: 'Day 1: the Pyramids...',
        status: 'draft',
        tags: [' Egypt', 'egypt', 'Budget-Travel'],
      })
      .expect(201);
    expect(res.body.tags).toEqual(['egypt', 'budget-travel']);
    expect(res.body.publishedAt).toBeNull();
    expect(res.body.status).toBe('draft');
    expect(res.body.author.id).toBe(A);
    expect(res.body).not.toHaveProperty('author.email');
    draftId = res.body.id;
  });

  // ---- Step 3
  it.each([
    ['title too short', { title: 'ab', content: 'x' }],
    ['11 tags', { title: 'abc', content: 'x', tags: Array.from({ length: 11 }, (_, i) => `tag${i}`) }],
    ['tag with invalid characters', { title: 'abc', content: 'x', tags: ['road trip!'] }],
    ['unknown field likeCount', { title: 'abc', content: 'x', likeCount: 5 }],
    ['invalid status', { title: 'abc', content: 'x', status: 'archived' }],
  ])('P2-3 POST /posts with %s -> 400', (_name, body) =>
    as(request(ctx.http).post('/api/posts'), A).send(body).expect(400));

  // ---- Step 4
  it('P2-4a GET draft as guest -> 404', () =>
    request(ctx.http).get(`/api/posts/${draftId}`).expect(404));

  it('P2-4b GET draft as another user (B) -> 404', () =>
    as(request(ctx.http).get(`/api/posts/${draftId}`), B).expect(404));

  it('P2-4c GET draft as its author (A) -> 200 with isHidden=false', async () => {
    const res = await as(request(ctx.http).get(`/api/posts/${draftId}`), A).expect(200);
    expect(res.body.isHidden).toBe(false);
    expect(res.body.content).toBe('Day 1: the Pyramids...');
  });

  // ---- Step 5
  it('P2-5a GET /posts/mine as A contains the draft', async () => {
    const res = await as(request(ctx.http).get('/api/posts/mine'), A).expect(200);
    expect(res.body.data.map((p: any) => p.id)).toContain(draftId);
    expect(res.body).toMatchObject({ page: 1, limit: 10, total: 1, totalPages: 1 });
  });

  it('P2-5b GET /posts/mine?status=published as A -> empty', async () => {
    const res = await as(request(ctx.http).get('/api/posts/mine?status=published'), A).expect(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.total).toBe(0);
  });

  // ---- Step 6
  let firstPublishedAt: string;
  it('P2-6a PATCH status=published sets publishedAt', async () => {
    const res = await as(request(ctx.http).patch(`/api/posts/${draftId}`), A)
      .send({ status: 'published' })
      .expect(200);
    expect(res.body.status).toBe('published');
    expect(res.body.publishedAt).not.toBeNull();
    firstPublishedAt = res.body.publishedAt;
  });

  it('P2-6b GET /posts as guest lists it with an excerpt and no content', async () => {
    const res = await request(ctx.http).get('/api/posts').expect(200);
    const item = res.body.data.find((p: any) => p.id === draftId);
    expect(item).toBeDefined();
    expect(item.excerpt).toBe('Day 1: the Pyramids...');
    expect(item).not.toHaveProperty('content');
    expect(item).not.toHaveProperty('isHidden');
  });

  // ---- Step 7
  it('P2-7 unpublish then republish keeps the first publishedAt', async () => {
    await as(request(ctx.http).patch(`/api/posts/${draftId}`), A).send({ status: 'draft' }).expect(200);
    const res = await as(request(ctx.http).patch(`/api/posts/${draftId}`), A)
      .send({ status: 'published' })
      .expect(200);
    expect(res.body.publishedAt).toBe(firstPublishedAt);
  });

  // ---- Step 8
  it("P2-8a B edits A's PUBLIC post -> 403", () =>
    as(request(ctx.http).patch(`/api/posts/${draftId}`), B).send({ title: 'Hacked title' }).expect(403));

  it("P2-8b B edits A's DRAFT -> 404 (existence not revealed)", async () => {
    const otherDraft = await createPost(ctx.http, A, { status: 'draft' });
    await as(request(ctx.http).patch(`/api/posts/${otherDraft.id}`), B)
      .send({ title: 'Hacked title' })
      .expect(404);
  });

  it('P2-8c PATCH tags replaces the whole list', async () => {
    const res = await as(request(ctx.http).patch(`/api/posts/${draftId}`), A)
      .send({ tags: ['Food'] })
      .expect(200);
    expect(res.body.tags).toEqual(['food']);
  });

  // ---- Step 9
  it('P2-9a PATCH with an empty body -> 400', () =>
    as(request(ctx.http).patch(`/api/posts/${draftId}`), A).send({}).expect(400));

  it('P2-9b GET /posts/abc (invalid ObjectId) -> 400', () =>
    request(ctx.http).get('/api/posts/abc').expect(400));

  it('P2-9c GET a well-formed but unknown id -> 404', () =>
    request(ctx.http).get('/api/posts/6735f0c2a1b2c3d4e5f60799').expect(404));

  // ---- Step 19 (post without images; image cleanup is in post-images.e2e-spec)
  it('P2-19a B deletes A\'s public post -> 403', () =>
    as(request(ctx.http).delete(`/api/posts/${draftId}`), B).expect(403));

  it('P2-19b A deletes own post -> 204, then GET -> 404', async () => {
    await as(request(ctx.http).delete(`/api/posts/${draftId}`), A).expect(204);
    await as(request(ctx.http).get(`/api/posts/${draftId}`), A).expect(404);
  });

  it('P2-19c DELETE without auth -> 401', () =>
    request(ctx.http).delete(`/api/posts/${draftId}`).expect(401));
});
