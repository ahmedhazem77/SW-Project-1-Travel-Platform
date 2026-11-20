/**
 * Phase 3 checklist, steps 8-15: comments, commentCount and deleting a post
 * with its comments and likes. BLG-05, BLG-07, BLG-04.
 */
import { Types } from 'mongoose';
import request from 'supertest';
import { NotificationSender } from '../../src/reports/notifications/notification-sender';
import { A, as, B, createPost, createTestApp, TestContext } from './helpers';

describe('Blog comments (e2e)', () => {
  let ctx: TestContext;
  let P: string;
  let C: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    P = (await createPost(ctx.http, A, { status: 'published' })).id;
  });
  afterAll(() => ctx.close());

  const commentCount = async () =>
    (await as(request(ctx.http).get(`/api/posts/${P}`), A).expect(200)).body.commentCount;

  // ---- Step 8
  it('P3-8a comment without auth -> 401', () =>
    request(ctx.http).post(`/api/posts/${P}/comments`).send({ content: 'hi' }).expect(401));

  it('P3-8b B comments "  Great tips!  " -> 201, trimmed; commentCount 1', async () => {
    const res = await as(request(ctx.http).post(`/api/posts/${P}/comments`), B)
      .send({ content: '  Great tips!  ' })
      .expect(201);
    expect(res.body).toMatchObject({ postId: P, content: 'Great tips!', editedAt: null });
    expect(res.body.author.id).toBe(B);
    C = res.body.id;
    expect(await commentCount()).toBe(1);
  });

  // ---- Step 9
  it.each([
    ['only whitespace', { content: '   ' }],
    ['1001 characters', { content: 'x'.repeat(1001) }],
    ['an unknown field', { content: 'x', post: '6735f0c2a1b2c3d4e5f60700' }],
  ])('P3-9 comment with %s -> 400', (_n, body) =>
    as(request(ctx.http).post(`/api/posts/${P}/comments`), B).send(body).expect(400));

  // ---- Step 10
  it('P3-10 comment on a draft -> 404', async () => {
    const draft = await createPost(ctx.http, A, { status: 'draft' });
    await as(request(ctx.http).post(`/api/posts/${draft.id}/comments`), B)
      .send({ content: 'hello' })
      .expect(404);
  });

  // ---- Step 11
  it('P3-11a list as guest -> oldest first', async () => {
    await as(request(ctx.http).post(`/api/posts/${P}/comments`), A).send({ content: 'Second' }).expect(201);
    const res = await request(ctx.http).get(`/api/posts/${P}/comments`).expect(200);
    expect(res.body.data.map((c: any) => c.content)).toEqual(['Great tips!', 'Second']);
    expect(res.body.total).toBe(2);
  });

  it('P3-11b sort=newest&limit=1 -> newest only', async () => {
    const res = await request(ctx.http).get(`/api/posts/${P}/comments?sort=newest&limit=1`).expect(200);
    expect(res.body.data.map((c: any) => c.content)).toEqual(['Second']);
    expect(res.body).toMatchObject({ limit: 1, total: 2, totalPages: 2 });
  });

  it('P3-11c sort=top -> 400', () =>
    request(ctx.http).get(`/api/posts/${P}/comments?sort=top`).expect(400));

  // ---- Step 12
  it('P3-12a B edits own comment -> 200 with editedAt', async () => {
    const res = await as(request(ctx.http).patch(`/api/comments/${C}`), B)
      .send({ content: 'Edited' })
      .expect(200);
    expect(res.body.content).toBe('Edited');
    expect(res.body.editedAt).not.toBeNull();
  });

  it("P3-12b A edits B's comment -> 403", () =>
    as(request(ctx.http).patch(`/api/comments/${C}`), A).send({ content: 'nope' }).expect(403));

  it('P3-12c edit with invalid id -> 400', () =>
    as(request(ctx.http).patch('/api/comments/abc'), B).send({ content: 'x' }).expect(400));

  // ---- Step 13
  it('P3-13a after A unpublishes P, B editing the comment -> 403', async () => {
    await as(request(ctx.http).patch(`/api/posts/${P}`), A).send({ status: 'draft' }).expect(200);
    const res = await as(request(ctx.http).patch(`/api/comments/${C}`), B)
      .send({ content: 'again' })
      .expect(403);
    expect(res.body.message).toContain('no longer public');
  });

  it('P3-13b comments of the draft: guest -> 404, post author A -> 200', async () => {
    await request(ctx.http).get(`/api/posts/${P}/comments`).expect(404);
    await as(request(ctx.http).get(`/api/posts/${P}/comments`), A).expect(200);
  });

  // ---- Step 14
  it("P3-14a A deletes B's comment -> 404 (post not public, so not revealed)", () =>
    as(request(ctx.http).delete(`/api/comments/${C}`), A).expect(404));

  it('P3-14b B deletes own comment on the draft -> 204, repeat -> 404', async () => {
    await as(request(ctx.http).delete(`/api/comments/${C}`), B).expect(204);
    await as(request(ctx.http).delete(`/api/comments/${C}`), B).expect(404);
  });

  it('P3-14c after republishing, commentCount is 1 (only "Second" is left)', async () => {
    await as(request(ctx.http).patch(`/api/posts/${P}`), A).send({ status: 'published' }).expect(200);
    expect(await commentCount()).toBe(1);
  });

  it("P3-14d B deletes A's visible comment -> 403", async () => {
    const res = await request(ctx.http).get(`/api/posts/${P}/comments`).expect(200);
    await as(request(ctx.http).delete(`/api/comments/${res.body.data[0].id}`), B).expect(403);
  });

  // ---- New-comment notification (checklist default)
  describe('post author notification', () => {
    let N: string;
    beforeAll(async () => {
      N = (await createPost(ctx.http, A, { status: 'published' })).id;
    });
    beforeEach(() => (ctx.notifications.length = 0));

    it("N1 B comments on A's post -> A gets one post_commented notification", async () => {
      const res = await as(request(ctx.http).post(`/api/posts/${N}/comments`), B).send({ content: 'Nice!' }).expect(201);
      expect(ctx.notifications).toEqual([
        { userId: A, type: 'post_commented', data: { postId: N, commentId: res.body.id, commenterId: B } },
      ]);
    });

    it('N2 A comments on their own post -> no notification', async () => {
      await as(request(ctx.http).post(`/api/posts/${N}/comments`), A).send({ content: 'Thanks all' }).expect(201);
      expect(ctx.notifications).toEqual([]);
    });

    it('N3 rejected comment (draft post) -> no notification', async () => {
      const draft = await createPost(ctx.http, A, { status: 'draft' });
      await as(request(ctx.http).post(`/api/posts/${draft.id}/comments`), B).send({ content: 'hi' }).expect(404);
      expect(ctx.notifications).toEqual([]);
    });

    it('N4 notification service failing -> comment is still saved (201) and counted', async () => {
      const sender = ctx.app.get(NotificationSender);
      const original = sender.notify;
      let calls = 0;
      sender.notify = async () => {
        calls++;
        throw new Error('notifications down');
      };
      try {
        const before = (await request(ctx.http).get(`/api/posts/${N}`).expect(200)).body.commentCount;
        await as(request(ctx.http).post(`/api/posts/${N}/comments`), B).send({ content: 'Still here' }).expect(201);
        expect(calls).toBe(1);
        expect((await request(ctx.http).get(`/api/posts/${N}`).expect(200)).body.commentCount).toBe(before + 1);
      } finally {
        sender.notify = original;
      }
    });
  });

  // ---- Step 15
  it('P3-15 deleting a post also deletes its comments and likes', async () => {
    const P2 = (await createPost(ctx.http, A, { status: 'published' })).id;
    await as(request(ctx.http).post(`/api/posts/${P2}/like`), B).expect(201);
    await as(request(ctx.http).post(`/api/posts/${P2}/comments`), B).send({ content: 'bye' }).expect(201);
    const p2 = new Types.ObjectId(P2);
    expect(await ctx.db.collection('likes').countDocuments({ post: p2 })).toBe(1);
    expect(await ctx.db.collection('comments').countDocuments({ post: p2 })).toBe(1);

    await as(request(ctx.http).delete(`/api/posts/${P2}`), A).expect(204);

    expect(await ctx.db.collection('likes').countDocuments({ post: p2 })).toBe(0);
    expect(await ctx.db.collection('comments').countDocuments({ post: p2 })).toBe(0);
    // Other post's comment untouched.
    expect(await ctx.db.collection('comments').countDocuments({ post: new Types.ObjectId(P) })).toBe(1);
  });
});
