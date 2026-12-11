import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import request from 'supertest';
import { AdminModerationAdapter } from '../../src/reports/admin-moderation.adapter';
import { A, B, as, createTestApp, TestContext } from './helpers';

const ADMIN = '507f1f77bcf86cd799439099';

describe('Itinerary moderation', () => {
  let ctx: TestContext;
  let adapter: AdminModerationAdapter;
  beforeAll(async () => {
    ctx = await createTestApp();
    adapter = ctx.app.get(AdminModerationAdapter);
    await ctx.db.collection('users').updateOne(
      { _id: new Types.ObjectId(A) },
      { $set: { name: 'Itinerary author', status: 'active', email: 'itn-moderation@example.com' } },
      { upsert: true },
    );
  });
  afterAll(async () => { if (ctx) await ctx.close(); });

  async function itinerary(visibility = 'public') {
    const _id = new Types.ObjectId();
    await ctx.db.collection('itineraries').insertOne({
      _id, ownerId: new Types.ObjectId(A), title: 'Cairo trip', visibility,
      startDate: new Date('2027-01-01'), countryIds: [new Types.ObjectId()],
      days: [], transportCosts: [], createdAt: new Date(), updatedAt: new Date(),
    });
    return _id;
  }

  const submit = (id: Types.ObjectId, user = B) => as(request(ctx.http).post('/api/reports'), user)
    .send({ targetType: 'itinerary', targetId: id.toString(), reason: 'spam' });

  it('reports public itineraries, rejects own/private reports and duplicate pending reports', async () => {
    const id = await itinerary();
    await submit(id, A).expect(403);
    await submit(await itinerary('private')).expect(404);
    const res = await submit(id).expect(201);
    expect(res.body).toMatchObject({ targetType: 'itinerary', status: 'pending' });
    await submit(id).expect(409);
    expect((await adapter.listReports({ status: 'open' })).data.map((r) => r.id)).toContain(res.body.id);
  });

  it('resolves a report by hiding the itinerary, closes the report and notifies both users', async () => {
    const id = await itinerary();
    const res = await submit(id).expect(201);
    ctx.notifications.length = 0;
    expect(await adapter.resolveReport(res.body.id, 'hide', ADMIN)).toEqual({ targetType: 'itinerary', targetId: id.toString() });
    expect(await ctx.db.collection('itineraries').findOne({ _id: id })).toMatchObject({ isHidden: true });
    expect((await adapter.listReports({ status: 'resolved' })).data.find((r) => r.id === res.body.id))
      .toMatchObject({ status: 'action_taken', action: 'hide' });
    expect(ctx.notifications).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId: A, type: 'content_hidden' }),
      expect.objectContaining({ userId: B, type: 'report_resolved' }),
    ]));
    await submit(id).expect(404);
  });

  it('direct hide is idempotent, delete removes the correct content and missing ids return 404', async () => {
    const id = await itinerary();
    const other = await itinerary();
    await adapter.hideContent('itinerary', id.toString(), ADMIN);
    await adapter.hideContent('itinerary', id.toString(), ADMIN);
    await adapter.deleteContent('itinerary', id.toString(), ADMIN);
    expect(await ctx.db.collection('itineraries').findOne({ _id: id })).toBeNull();
    expect(await ctx.db.collection('itineraries').findOne({ _id: other })).not.toBeNull();
    await expect(adapter.deleteContent('itinerary', id.toString(), ADMIN)).rejects.toBeInstanceOf(NotFoundException);
  });
});
