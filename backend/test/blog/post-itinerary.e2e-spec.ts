/** BLG-13: attach / detach an own itinerary on a post. */
import { Types } from 'mongoose';
import request from 'supertest';
import { A, as, B, createPost, createTestApp, TestContext } from './helpers';

describe('Post itinerary attach (e2e)', () => {
  let ctx: TestContext;
  let postId: string;
  let mine: string;
  let mineShared: string;
  let theirs: string;

  const seed = async (owner: string, title: string, visibility: string) =>
    (
      await ctx.db.collection('itineraries').insertOne({
        ownerId: new Types.ObjectId(owner),
        title,
        countryIds: [new Types.ObjectId()],
        startDate: new Date('2026-12-20'),
        visibility,
        days: [],
        transportCosts: [],
      })
    ).insertedId.toString();

  beforeAll(async () => {
    ctx = await createTestApp();
    postId = (await createPost(ctx.http, A, { status: 'published' })).id;
    mine = await seed(A, 'Mine private', 'private');
    mineShared = await seed(A, 'Mine public', 'public');
    theirs = await seed(B, 'Theirs', 'public');
  });
  afterAll(() => ctx.close());

  const patch = (user: string, id: string, body: unknown) =>
    as(request(ctx.http).patch(`/api/posts/${id}/itinerary`), user).send(body as object);

  it('author attaches own itinerary -> 200 with summary', async () => {
    const res = await patch(A, postId, { itineraryId: mineShared }).expect(200);
    expect(res.body.itinerary).toMatchObject({ id: mineShared, title: 'Mine public', visibility: 'public' });
  });

  it('public itinerary summary visible to guests', async () => {
    const res = await request(ctx.http).get(`/api/posts/${postId}`).expect(200);
    expect(res.body.itinerary.id).toBe(mineShared);
  });

  it('private attached itinerary summary visible to author only', async () => {
    await patch(A, postId, { itineraryId: mine }).expect(200);
    const guest = await request(ctx.http).get(`/api/posts/${postId}`).expect(200);
    expect(guest.body).not.toHaveProperty('itinerary');
    const author = await as(request(ctx.http).get(`/api/posts/${postId}`), A).expect(200);
    expect(author.body.itinerary.id).toBe(mine);
  });

  it('detach with null -> 200, no itinerary', async () => {
    const res = await patch(A, postId, { itineraryId: null }).expect(200);
    expect(res.body).not.toHaveProperty('itinerary');
  });

  it('non-author -> 403', () => patch(B, postId, { itineraryId: theirs }).expect(403));
  it('no auth -> 401', () => request(ctx.http).patch(`/api/posts/${postId}/itinerary`).send({ itineraryId: null }).expect(401));
  it("someone else's itinerary -> 404", () => patch(A, postId, { itineraryId: theirs }).expect(404));
  it('missing itinerary -> 404', () => patch(A, postId, { itineraryId: new Types.ObjectId().toString() }).expect(404));
  it('invalid id / missing field -> 400', async () => {
    await patch(A, postId, { itineraryId: 'nope' }).expect(400);
    await patch(A, postId, {}).expect(400);
  });

  it('attach on a draft by a non-author -> 404 (draft existence not leaked)', async () => {
    const draft = await createPost(ctx.http, A);
    await patch(B, draft.id, { itineraryId: theirs }).expect(404);
  });

  it('dangling itinerary (deleted) -> post still 200 with no itinerary', async () => {
    const gone = await seed(A, 'Soon gone', 'public');
    await patch(A, postId, { itineraryId: gone }).expect(200);
    await ctx.db.collection('itineraries').deleteOne({ _id: new Types.ObjectId(gone) });
    const res = await as(request(ctx.http).get(`/api/posts/${postId}`), A).expect(200);
    expect(res.body).not.toHaveProperty('itinerary');
  });
});
