/**
 * Phase 4: user-facing reporting over HTTP. GEN-09.
 */
import request from 'supertest';
import { A, as, B, createPost, createTestApp, TestContext } from './helpers';

const C = '507f1f77bcf86cd799439033'; // third user (moderator roles)
const D = '507f1f77bcf86cd799439044';

describe('Reports (e2e)', () => {
  let ctx: TestContext;
  let P: string; // A's published post
  let draft: string; // A's draft
  let commentByB: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    P = (await createPost(ctx.http, A, { status: 'published' })).id;
    draft = (await createPost(ctx.http, A, { status: 'draft' })).id;
    commentByB = (
      await as(request(ctx.http).post(`/api/posts/${P}/comments`), B)
        .send({ content: 'You are all idiots.' })
        .expect(201)
    ).body.id;
  });
  afterAll(() => ctx.close());

  const report = (userId: string, body: Record<string, unknown>, role?: string) =>
    as(request(ctx.http).post('/api/reports'), userId, role).send(body);

  // ---- R1
  it('R1a POST /reports without auth -> 401', () =>
    request(ctx.http).post('/api/reports').send({ targetType: 'post', targetId: P, reason: 'spam' }).expect(401));

  it('R1b POST /reports as admin -> 403 (admins act directly)', () =>
    report(B, { targetType: 'post', targetId: P, reason: 'spam' }, 'admin').expect(403));

  // ---- R2
  it('R2 B reports A\'s post as spam -> 201 pending, with snapshot', async () => {
    const res = await report(B, { targetType: 'post', targetId: P, reason: 'spam' }).expect(201);
    expect(res.body).toMatchObject({
      targetType: 'post',
      targetId: P,
      reason: 'spam',
      description: null,
      status: 'pending',
      action: null,
      closeReason: null,
      snapshot: { authorId: A, title: 'Cairo on a Budget', excerpt: 'Day 1: the Pyramids of Giza.' },
    });
    expect(res.body.reporter.id).toBe(B);
    // Admin-only fields are not shown to the reporter.
    expect(res.body).not.toHaveProperty('resolvedBy');
    expect(res.body).not.toHaveProperty('resolutionNote');
  });

  // ---- R3
  it('R3 B reports the same post again while pending -> 409', () =>
    report(B, { targetType: 'post', targetId: P, reason: 'harassment' }).expect(409));

  // ---- R4
  it('R4 A reports own post -> 403', () =>
    report(A, { targetType: 'post', targetId: P, reason: 'spam' }).expect(403));

  // ---- R5
  // Bodies are built when each test runs (P is only known after beforeAll).
  it.each([
    ['reason "other" without description', () => ({ targetType: 'post', targetId: P, reason: 'other' })],
    ['invalid targetType', () => ({ targetType: 'user', targetId: P, reason: 'spam' })],
    ['invalid reason', () => ({ targetType: 'post', targetId: P, reason: 'boring' })],
    ['description over 500 chars', () => ({ targetType: 'post', targetId: P, reason: 'spam', description: 'x'.repeat(501) })],
    ['unknown field', () => ({ targetType: 'post', targetId: P, reason: 'spam', status: 'dismissed' })],
  ])('R5 %s -> 400', async (_n, body) => {
    const res = await report(D, body()).expect(400);
    // Make sure it failed for the intended reason, not a missing targetId.
    expect(JSON.stringify(res.body.message)).not.toContain('targetId must be a mongodb id');
  });

  it('R5b the invalid-targetId case does fail on targetId', async () => {
    const res = await report(D, { targetType: 'post', targetId: 'abc', reason: 'spam' }).expect(400);
    expect(JSON.stringify(res.body.message)).toContain('targetId must be a mongodb id');
  });

  // ---- R6
  it('R6a reporting a draft -> 404', () =>
    report(B, { targetType: 'post', targetId: draft, reason: 'spam' }).expect(404));

  it('R6b reporting a non-existent post -> 404', () =>
    report(B, { targetType: 'post', targetId: '6735f0c2a1b2c3d4e5f60799', reason: 'spam' }).expect(404));

  it('R6c reporting a non-existent comment -> 404', () =>
    report(B, { targetType: 'comment', targetId: '6735f0c2a1b2c3d4e5f60799', reason: 'spam' }).expect(404));

  // ---- R7
  it('R7 reporting a non-existent hotel review -> 404 (reviews are reportable since Phase 5)', () =>
    report(B, { targetType: 'review', targetId: P, reason: 'spam' }).expect(404));

  // ---- R8
  it("R8 A reports B's comment -> 201 with comment snapshot (title null)", async () => {
    const res = await report(A, { targetType: 'comment', targetId: commentByB, reason: 'harassment' }).expect(201);
    expect(res.body.snapshot).toEqual({ authorId: B, title: null, excerpt: 'You are all idiots.' });
  });

  // ---- R9
  it('R9a a hotel moderator can report -> 201', () =>
    report(C, { targetType: 'post', targetId: P, reason: 'misinformation' }, 'hotel_moderator').expect(201));

  it('R9b reason "other" with description, as airline moderator -> 201', async () => {
    const res = await report(
      C,
      { targetType: 'comment', targetId: commentByB, reason: 'other', description: '  Insults other travelers.  ' },
      'airline_moderator',
    ).expect(201);
    expect(res.body.description).toBe('Insults other travelers.');
  });

  // ---- R10
  it('R10a GET /reports/mine as B -> only B\'s reports', async () => {
    const res = await as(request(ctx.http).get('/api/reports/mine'), B).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.data[0]).toMatchObject({ targetId: P, reporter: { id: B } });
  });

  it('R10b GET /reports/mine?status=dismissed as B -> empty', async () => {
    const res = await as(request(ctx.http).get('/api/reports/mine?status=dismissed'), B).expect(200);
    expect(res.body.data).toEqual([]);
  });

  it('R10c GET /reports/mine without auth -> 401, as admin -> 403', async () => {
    await request(ctx.http).get('/api/reports/mine').expect(401);
    await as(request(ctx.http).get('/api/reports/mine'), A, 'admin').expect(403);
  });

  // ---- R11
  it('R11 5 simultaneous identical reports by one user -> exactly one 201, rest 409', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => report(D, { targetType: 'post', targetId: P, reason: 'spam' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
  });
});
