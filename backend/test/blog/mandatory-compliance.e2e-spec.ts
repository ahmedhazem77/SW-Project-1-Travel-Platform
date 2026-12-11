import request from 'supertest';
import { Types } from 'mongoose';
import { A, B, as, createPost, createTestApp, seedHotel, seedBooking, TestContext } from './helpers';

describe('Mandatory blog compliance (ACC-12, BLG-09, BLG-12, GEN-10)', () => {
  let ctx: TestContext;
  let first: string;
  let second: string;
  let hidden: string;
  let comment: string;
  let hotel: string;
  const id = (value: string) => new Types.ObjectId(value);

  beforeAll(async () => {
    ctx = await createTestApp();
    await ctx.db.collection('users').insertMany([
      { _id: id(A), name: 'Nadia Author', email: 'nadia@example.test', status: 'active', createdAt: new Date() },
      { _id: id(B), name: 'Omar Reader', email: 'omar@example.test', status: 'active', createdAt: new Date() },
    ]);
    first = (await createPost(ctx.http, A, { title: 'Travel Cairo', content: 'First', status: 'published', tags: ['cairo'] })).id;
    second = (await createPost(ctx.http, B, { title: 'Travel Luxor', content: 'Second', status: 'published', tags: ['luxor'] })).id;
    hidden = (await createPost(ctx.http, A, { title: 'Hidden travel', content: 'Hidden', status: 'published' })).id;
    await ctx.db.collection('posts').updateOne({ _id: id(hidden) }, { $set: { isHidden: true } });
    await as(request(ctx.http).post(`/api/posts/${first}/like`), B).expect(201);
    comment = (await as(request(ctx.http).post(`/api/posts/${first}/comments`), B).send({ content: 'Useful' }).expect(201)).body.id;
    hotel = await seedHotel(ctx.db);
    const booking = await seedBooking(ctx.db, B, hotel);
    await as(request(ctx.http).post(`/api/hotel-bookings/${booking}/review`), B).send({ rating: 5 }).expect(201);
    await ctx.db.collection('itineraries').insertMany([
      { ownerId: id(A), title: 'Public trip', visibility: 'public', isHidden: false, countryIds: [new Types.ObjectId()], startDate: new Date(), days: [] },
      { ownerId: id(A), title: 'Private trip', visibility: 'private', isHidden: false, countryIds: [new Types.ObjectId()], startDate: new Date(), days: [] },
      { ownerId: id(A), title: 'Hidden trip', visibility: 'public', isHidden: true, countryIds: [new Types.ObjectId()], startDate: new Date(), days: [] },
    ]);
  });
  afterAll(async () => { if (ctx) await ctx.close(); });

  it('searches author names and ranks by combined interactions', async () => {
    const byName = await request(ctx.http).get('/api/posts?q=Nadia').expect(200);
    expect(byName.body.data.map((p: { id: string }) => p.id)).toEqual([first]);
    const ranked = await request(ctx.http).get('/api/posts?q=Travel').expect(200);
    expect(ranked.body.data.map((p: { id: string }) => p.id)).toEqual([first, second]);
  });

  it('lists only public non-hidden itineraries on author profiles', async () => {
    const result = await request(ctx.http).get(`/api/authors/${A}`).expect(200);
    expect(result.body.publicItineraries.total).toBe(1);
    expect(result.body.publicItineraries.data[0].title).toBe('Public trip');
  });

  it('allows admins but not guests to read hidden posts', async () => {
    await request(ctx.http).get(`/api/posts/${hidden}`).expect(404);
    await as(request(ctx.http).get(`/api/posts/${hidden}`), B, 'admin').expect(200);
  });

  it('hides deactivated posts and anonymizes existing comments', async () => {
    await ctx.db.collection('users').updateOne({ _id: id(B) }, { $set: { status: 'deactivated' } });
    const result = await request(ctx.http).get('/api/posts?q=Travel').expect(200);
    expect(result.body.data.map((p: { id: string }) => p.id)).toEqual([first]);
    await request(ctx.http).get(`/api/posts/${second}`).expect(404);
    await request(ctx.http).get(`/api/authors/${B}`).expect(404);
    await request(ctx.http).get(`/api/posts/${second}/comments`).expect(404);
    await as(request(ctx.http).post(`/api/posts/${second}/like`), A).expect(404);
    await as(request(ctx.http).post(`/api/posts/${second}/comments`), A).send({ content: 'No' }).expect(404);
    const comments = await request(ctx.http).get(`/api/posts/${first}/comments`).expect(200);
    expect(comments.body.data.find((c: { id: string }) => c.id === comment).author.displayName).toBe('Deleted user');
    const reviews = await request(ctx.http).get(`/api/hotels/${hotel}/reviews`).expect(200);
    expect(reviews.body.data[0]).toMatchObject({ rating: 5, comment: '', reviewer: { displayName: 'Deleted user' } });
  });
});
