/**
 * Phase 4: ModerationService (called by Member 1's admin endpoints), tested
 * directly as agreed, plus its HTTP-visible effects. GEN-07, GEN-09, GEN-10.
 */
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { readdirSync } from 'node:fs';
import { Types } from 'mongoose';
import request from 'supertest';
import { ModerationAction } from '../../src/reports/reports.constants';
import { ModerationService } from '../../src/reports/moderation.service';
import { AdminModerationAdapter } from '../../src/reports/admin-moderation.adapter';
import { A, as, B, createPost, createTestApp, JPEG, TestContext } from './helpers';

const ADMIN = '507f1f77bcf86cd799439099';
const D = '507f1f77bcf86cd799439044';

describe('ModerationService (e2e)', () => {
  let ctx: TestContext;
  let mod: ModerationService;

  beforeAll(async () => {
    ctx = await createTestApp();
    mod = ctx.app.get(ModerationService);
  });
  afterAll(() => ctx.close());
  beforeEach(() => {
    ctx.notifications.length = 0;
  });

  // ---------------------------------------------------------------- helpers
  const publish = async (userId = A) => (await createPost(ctx.http, userId, { status: 'published' })).id;
  const comment = async (postId: string, userId: string, content = 'A comment') =>
    (await as(request(ctx.http).post(`/api/posts/${postId}/comments`), userId).send({ content }).expect(201)).body
      .id as string;
  const report = async (userId: string, targetType: string, targetId: string, reason = 'spam') =>
    (await as(request(ctx.http).post('/api/reports'), userId).send({ targetType, targetId, reason }).expect(201))
      .body.id as string;
  const getReport = (id: string) => ctx.db.collection('reports').findOne({ _id: new Types.ObjectId(id) });
  const auditFor = (targetId: string) =>
    // Moderation audits go to the admin audit log (AdminAuditLogger), targetId stored as a string.
    ctx.db.collection('auditlogs').find({ targetId }).sort({ timestamp: 1 }).toArray();
  const commentCount = async (postId: string) =>
    (await as(request(ctx.http).get(`/api/posts/${postId}`), A).expect(200)).body.commentCount;
  const sent = (type: string) => ctx.notifications.filter((n) => n.type === type).map((n) => n.userId).sort();

  // ---------------------------------------------------------------- listReports
  it('M1 listReports filters by status, type and targetId, admin view includes resolvedBy', async () => {
    const P = await publish();
    const c = await comment(P, A);
    await report(B, 'post', P);
    await report(B, 'comment', c);

    const all = await mod.listReports({ page: 1, limit: 10, targetId: P });
    expect(all.total).toBe(1);
    expect(all.data[0]).toHaveProperty('resolvedBy', null);
    expect(all.data[0]).toHaveProperty('resolutionNote', null);

    const comments = await mod.listReports({ page: 1, limit: 10, targetType: 'comment' as any, status: 'pending' as any });
    expect(comments.data.map((r) => r.targetId)).toContain(c);
    expect(comments.data.every((r) => r.targetType === 'comment')).toBe(true);

    const paged = await mod.listReports({ page: 1, limit: 1 });
    expect(paged).toMatchObject({ limit: 1, total: 2, totalPages: 2 });
    expect(paged.data).toHaveLength(1);
  });

  // ---------------------------------------------------------------- dismiss
  it('M2 dismiss closes only that report, audits it and notifies the reporter', async () => {
    const P = await publish();
    const r1 = await report(B, 'post', P);
    const r2 = await report(D, 'post', P);

    const res = await mod.resolveReport(r1, ModerationAction.DISMISS, ADMIN, 'Not spam');
    expect(res).toMatchObject({ status: 'dismissed', action: 'dismiss', resolvedBy: ADMIN, resolutionNote: 'Not spam' });
    expect(res.resolvedAt).not.toBeNull();
    expect((await getReport(r2))!.status).toBe('pending');
    await request(ctx.http).get(`/api/posts/${P}`).expect(200); // content untouched

    const audit = await auditFor(P);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'report_resolved', targetType: 'post', details: { moderationAction: 'report.dismiss' } });
    expect(audit[0].actorId.toString()).toBe(ADMIN);
    expect(sent('report_resolved')).toEqual([B]);
  });

  it('M3 resolving an already-resolved / unknown / invalid report -> 409 / 404 / 400', async () => {
    const P = await publish();
    const r = await report(B, 'post', P);
    await mod.resolveReport(r, ModerationAction.DISMISS, ADMIN);
    await expect(mod.resolveReport(r, ModerationAction.HIDE, ADMIN)).rejects.toBeInstanceOf(ConflictException);
    await expect(mod.resolveReport('6735f0c2a1b2c3d4e5f60799', ModerationAction.DISMISS, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(mod.resolveReport('abc', ModerationAction.DISMISS, ADMIN)).rejects.toBeInstanceOf(BadRequestException);
    await expect(mod.resolveReport(r, 'ban' as ModerationAction, ADMIN)).rejects.toBeInstanceOf(BadRequestException);
    await expect(mod.resolveReport(r, ModerationAction.DISMISS, 'not-an-id')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('M4 GEN-09: one report per reporter per item ever, even after dismissal -> 409', async () => {
    const P = await publish();
    const r = await report(B, 'post', P);
    await mod.resolveReport(r, ModerationAction.DISMISS, ADMIN);
    await as(request(ctx.http).post('/api/reports'), B)
      .send({ targetType: 'post', targetId: P, reason: 'spam' })
      .expect(409);
  });

  // ---------------------------------------------------------------- hide / unhide posts
  it('M5 resolve with hide: post hidden, ALL pending reports on it closed, audited, notified', async () => {
    const P = await publish();
    const r1 = await report(B, 'post', P);
    const r2 = await report(D, 'post', P);

    const res = await mod.resolveReport(r1, ModerationAction.HIDE, ADMIN, 'Confirmed spam');
    expect(res).toMatchObject({ status: 'action_taken', action: 'hide', resolvedBy: ADMIN });
    expect(await getReport(r2)).toMatchObject({ status: 'action_taken', action: 'hide' });

    await request(ctx.http).get(`/api/posts/${P}`).expect(404); // public: gone
    const own = await as(request(ctx.http).get(`/api/posts/${P}`), A).expect(200);
    expect(own.body.isHidden).toBe(true); // author still sees it
    await as(request(ctx.http).patch(`/api/posts/${P}`), A).send({ title: 'Edited' }).expect(403);
    const list = await request(ctx.http).get('/api/posts').expect(200);
    expect(list.body.data.map((p: any) => p.id)).not.toContain(P);

    const audit = await auditFor(P);
    expect(audit[0]).toMatchObject({ action: 'content_hidden', details: { reportsClosed: 2, changed: true } });
    expect(sent('content_hidden')).toEqual([A]);
    expect(sent('report_resolved')).toEqual([B, D].sort());
  });

  it('M6 hidden content cannot be reported -> 404', async () => {
    const P = await publish();
    await mod.hideContent('post', P, ADMIN);
    await as(request(ctx.http).post('/api/reports'), B).send({ targetType: 'post', targetId: P, reason: 'spam' }).expect(404);
  });

  it('M7 unhideContent makes the post visible again; second unhide changes nothing', async () => {
    const P = await publish();
    await mod.hideContent('post', P, ADMIN);
    ctx.notifications.length = 0;

    const res = await mod.unhideContent('post', P, ADMIN);
    expect(res).toEqual({ targetType: 'post', targetId: P, action: 'unhide', changed: true, reportsClosed: 0 });
    await request(ctx.http).get(`/api/posts/${P}`).expect(200);
    expect(sent('content_restored')).toEqual([A]);
    expect((await auditFor(P)).map((a) => a.action)).toEqual(['content_hidden', 'content_unhidden']);

    expect((await mod.unhideContent('post', P, ADMIN)).changed).toBe(false);
  });

  it('M8 hideContent directly closes pending reports on that content as action_taken', async () => {
    const P = await publish();
    const r = await report(B, 'post', P);
    const res = await mod.hideContent('post', P, ADMIN);
    expect(res).toEqual({ targetType: 'post', targetId: P, action: 'hide', changed: true, reportsClosed: 1 });
    const doc = await getReport(r);
    expect(doc).toMatchObject({ status: 'action_taken', action: 'hide' });
    expect(doc!.resolvedBy.toString()).toBe(ADMIN);
  });

  // ---------------------------------------------------------------- comments + commentCount
  it('M9 hiding a comment decrements commentCount once; unhiding increments it back', async () => {
    const P = await publish();
    const c1 = await comment(P, B, 'Rude comment');
    await comment(P, B, 'Nice comment');
    expect(await commentCount(P)).toBe(2);

    expect((await mod.hideContent('comment', c1, ADMIN)).changed).toBe(true);
    expect(await commentCount(P)).toBe(1);
    const list = await request(ctx.http).get(`/api/posts/${P}/comments`).expect(200);
    expect(list.body.data.map((c: any) => c.id)).not.toContain(c1);

    expect((await mod.hideContent('comment', c1, ADMIN)).changed).toBe(false); // already hidden
    expect(await commentCount(P)).toBe(1);

    await as(request(ctx.http).post('/api/reports'), A).send({ targetType: 'comment', targetId: c1, reason: 'spam' }).expect(404);
    await as(request(ctx.http).patch(`/api/comments/${c1}`), B).send({ content: 'sorry' }).expect(403);

    expect((await mod.unhideContent('comment', c1, ADMIN)).changed).toBe(true);
    expect(await commentCount(P)).toBe(2);
  });

  it('M10 author deleting a HIDDEN comment does not decrement commentCount again', async () => {
    const P = await publish();
    const c = await comment(P, B);
    await mod.hideContent('comment', c, ADMIN);
    expect(await commentCount(P)).toBe(0);
    await as(request(ctx.http).delete(`/api/comments/${c}`), B).expect(204);
    expect(await commentCount(P)).toBe(0);
  });

  // ---------------------------------------------------------------- admin delete
  it('M11 deleteContent(post): post, comments, likes and image files removed; reports closed', async () => {
    const P = await publish();
    await as(request(ctx.http).post(`/api/posts/${P}/images`), A)
      .attach('images', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' })
      .expect(201);
    const filesBefore = readdirSync(ctx.uploadsDir).length;
    const c = await comment(P, B);
    await as(request(ctx.http).post(`/api/posts/${P}/like`), B).expect(201);
    const rPost = await report(B, 'post', P);
    const rComment = await report(A, 'comment', c);

    const res = await mod.deleteContent('post', P, ADMIN);
    expect(res).toEqual({ targetType: 'post', targetId: P, action: 'delete', changed: true, reportsClosed: 1 });

    const pid = new Types.ObjectId(P);
    await as(request(ctx.http).get(`/api/posts/${P}`), A).expect(404);
    expect(await ctx.db.collection('comments').countDocuments({ post: pid })).toBe(0);
    expect(await ctx.db.collection('likes').countDocuments({ post: pid })).toBe(0);
    expect(readdirSync(ctx.uploadsDir).length).toBe(filesBefore - 1);
    expect(await getReport(rPost)).toMatchObject({ status: 'action_taken', action: 'delete' });
    expect(await getReport(rComment)).toMatchObject({ status: 'closed', closeReason: 'parent_post_deleted' });
    expect((await auditFor(P))[0]).toMatchObject({ action: 'content_deleted' });
    expect(sent('content_deleted')).toEqual([A]);
  });

  it('M12 deleteContent(comment): comment removed, commentCount -1, report action_taken', async () => {
    const P = await publish();
    const c = await comment(P, B);
    const r = await report(A, 'comment', c);
    const res = await mod.deleteContent('comment', c, ADMIN);
    expect(res.reportsClosed).toBe(1);
    expect(await commentCount(P)).toBe(0);
    expect(await ctx.db.collection('comments').countDocuments({ _id: new Types.ObjectId(c) })).toBe(0);
    expect(await getReport(r)).toMatchObject({ status: 'action_taken', action: 'delete' });
    expect(sent('content_deleted')).toEqual([B]);
  });

  // ---------------------------------------------------------------- author deletion closes reports
  it('M13 author deletes a reported post -> its reports closed (content_deleted_by_author), comment reports parent_post_deleted', async () => {
    const P = await publish();
    const c = await comment(P, B);
    const rPost = await report(B, 'post', P);
    const rComment = await report(A, 'comment', c);
    await as(request(ctx.http).delete(`/api/posts/${P}`), A).expect(204);

    const post = await getReport(rPost);
    expect(post).toMatchObject({ status: 'closed', closeReason: 'content_deleted_by_author', action: null });
    expect(post!.resolvedAt).not.toBeNull();
    expect(await getReport(rComment)).toMatchObject({ status: 'closed', closeReason: 'parent_post_deleted' });
    expect(await auditFor(P)).toHaveLength(0); // not an admin action
  });

  it('M14 author deletes a reported comment -> report closed (content_deleted_by_author)', async () => {
    const P = await publish();
    const c = await comment(P, B);
    const r = await report(A, 'comment', c);
    await as(request(ctx.http).delete(`/api/comments/${c}`), B).expect(204);
    expect(await getReport(r)).toMatchObject({ status: 'closed', closeReason: 'content_deleted_by_author' });
  });

  it('M15 resolving a report on content that was hidden still works (hide is idempotent)', async () => {
    const P = await publish();
    const r = await report(B, 'post', P);
    await ctx.db.collection('posts').updateOne({ _id: new Types.ObjectId(P) }, { $set: { isHidden: true } });
    const res = await mod.resolveReport(r, ModerationAction.HIDE, ADMIN);
    expect(res.status).toBe('action_taken');
    expect(sent('content_hidden')).toEqual([]); // nothing changed, author not notified again
    expect(sent('report_resolved')).toEqual([B]);
  });

  // ---------------------------------------------------------------- invalid input
  it('M16 invalid type / invalid id / unknown id (post, comment, review) -> 400 / 400 / 404', async () => {
    const P = await publish();
    await expect(mod.hideContent('user', P, ADMIN)).rejects.toBeInstanceOf(BadRequestException);
    await expect(mod.deleteContent('review', P, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(mod.hideContent('review', P, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(mod.hideContent('post', 'abc', ADMIN)).rejects.toBeInstanceOf(BadRequestException);
    await expect(mod.deleteContent('post', '6735f0c2a1b2c3d4e5f60799', ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    await expect(mod.unhideContent('comment', '6735f0c2a1b2c3d4e5f60799', ADMIN)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('M17 reporter sees the outcome in GET /reports/mine, without admin-only fields', async () => {
    const P = await publish();
    await report(B, 'post', P);
    await mod.hideContent('post', P, ADMIN);
    const res = await as(request(ctx.http).get('/api/reports/mine?status=action_taken'), B).expect(200);
    const mine = res.body.data.find((r: any) => r.targetId === P);
    expect(mine).toMatchObject({ status: 'action_taken', action: 'hide' });
    expect(mine).not.toHaveProperty('resolvedBy');
    expect(mine).not.toHaveProperty('resolutionNote');
  });

  // ---------------------------------------------------------------- AdminModerationAdapter (Member 1's stubs)
  describe('AdminModerationAdapter', () => {
    let adapter: AdminModerationAdapter;
    beforeAll(() => {
      adapter = ctx.app.get(AdminModerationAdapter);
    });

    it('M18 listReports: open = pending, resolved = dismissed/action_taken/closed; default open; page size 10', async () => {
      const P1 = await publish();
      const P2 = await publish();
      const open = await report(B, 'post', P1);
      const done = await report(B, 'post', P2);
      await adapter.resolveReport(done, 'dismiss', ADMIN);

      const openList = await adapter.listReports({ page: 1, status: 'open' });
      expect(openList.limit).toBe(10);
      expect(openList.data.every((r) => r.status === 'pending')).toBe(true);
      expect(openList.data.map((r) => r.id)).toContain(open);
      expect((await adapter.listReports({})).total).toBe(openList.total);

      const resolved = await adapter.listReports({ status: 'resolved' });
      expect(resolved.data.every((r) => ['dismissed', 'action_taken', 'closed'].includes(r.status))).toBe(true);
      expect(resolved.data.map((r) => r.id)).toContain(done);
      expect(resolved.data.map((r) => r.id)).not.toContain(open);
    });

    it('M19 resolveReport returns { targetType, targetId } for the audit entry; hide/delete act on the content', async () => {
      const P = await publish();
      const r = await report(B, 'post', P);
      expect(await adapter.resolveReport(r, 'hide', ADMIN)).toEqual({ targetType: 'post', targetId: P });
      expect((await ctx.db.collection('posts').findOne({ _id: new Types.ObjectId(P) }))!.isHidden).toBe(true);

      const P2 = await publish();
      await expect(adapter.hideContent('post', P2, ADMIN)).resolves.toBeUndefined();
      await expect(adapter.deleteContent('post', P2, ADMIN)).resolves.toBeUndefined();
      expect(await ctx.db.collection('posts').findOne({ _id: new Types.ObjectId(P2) })).toBeNull();
    });

    it("M20 bad action -> 400; unknown itinerary -> 404", async () => {
      const P = await publish();
      const r = await report(B, 'post', P);
      await expect(adapter.resolveReport(r, 'ban', ADMIN)).rejects.toBeInstanceOf(BadRequestException);
      await expect(adapter.hideContent('itinerary', P, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
