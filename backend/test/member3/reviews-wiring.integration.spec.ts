import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { MongooseModule } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import { createMongoFixture } from './mongo-fixture';
import { HotelDependenciesModule } from '../../src/hotels/hotel-dependencies.module';
import { HotelDependencies } from '../../src/hotels/hotel-dependencies';
import { Review, ReviewSchema } from '../../src/reviews/schemas/review.schema';
import {
  HotelReviewStats,
  HotelReviewStatsSchema,
} from '../../src/reviews/schemas/hotel-review-stats.schema';

describe('Member 3 wiring to Member 6 reviews', () => {
  let db: Awaited<ReturnType<typeof createMongoFixture>>;
  let testing: TestingModule;
  let deps: HotelDependencies;
  let reviews: Model<Review>;
  let stats: Model<HotelReviewStats>;
  beforeAll(async () => {
    db = await createMongoFixture();
    reviews = db.connection.model<Review>(Review.name, ReviewSchema);
    stats = db.connection.model<HotelReviewStats>(
      HotelReviewStats.name,
      HotelReviewStatsSchema,
    );
    testing = await Test.createTestingModule({
      imports: [MongooseModule.forRoot(db.uri), HotelDependenciesModule],
    }).compile();
    deps = testing.get(HotelDependencies);
  });
  afterAll(async () => {
    await testing?.close();
    await db?.close();
  });
  const review = (
    hotel: Types.ObjectId,
    rating: number,
    createdAt: string,
    isHidden = false,
  ) => ({
    hotel,
    booking: new Types.ObjectId(),
    author: new Types.ObjectId(),
    rating,
    comment: 'Clean rooms',
    stayMonth: '2026-10',
    isHidden,
    editedAt: null,
    createdAt: new Date(createdAt),
  });
  it('binds every port, and a peer service missing from the host app fails closed', async () => {
    expect(deps.readiness()).toEqual({
      identity: true,
      reference: true,
      media: true,
      reviews: true,
      payments: true,
      notifications: true,
    });
    const unavailable = { status: 503 };
    await expect(deps.authenticate({} as never)).rejects.toMatchObject(
      unavailable,
    );
    await expect(deps.currency('EGP')).rejects.toMatchObject(unavailable);
    await expect(
      deps.deliver({ kind: 'refund-request' } as never),
    ).rejects.toMatchObject(unavailable);
    await expect(
      deps.deliver({ kind: 'booking-confirmation-notification' } as never),
    ).rejects.toMatchObject(unavailable);
  });
  it('rates a hotel without visible reviews as unrated', async () => {
    const id = new Types.ObjectId();
    expect((await deps.summaries([id])).get(id.toString())).toEqual({
      average: null,
      count: 0,
    });
  });
  it('returns one rating per requested hotel from the stored totals', async () => {
    const rated = new Types.ObjectId();
    const unrated = new Types.ObjectId();
    await stats.create({ hotel: rated, count: 3, sum: 11 });
    const result = await deps.summaries([rated, unrated]);
    expect(result.get(rated.toString())).toEqual({ average: 3.7, count: 3 });
    expect(result.get(unrated.toString())).toEqual({ average: null, count: 0 });
  });
  it('lists only visible reviews, newest first, with the visible total', async () => {
    const hotel = new Types.ObjectId();
    // Inserted newest first so _id order is the opposite of createdAt order.
    const newer = review(hotel, 5, '2026-10-05T10:00:00Z');
    const older = review(hotel, 2, '2026-10-01T10:00:00Z');
    const hidden = review(hotel, 1, '2026-10-09T10:00:00Z', true);
    const [savedNewer, savedOlder] = await reviews.insertMany([newer, older, hidden]);
    const page1 = await deps.reviewList(hotel, 1, 10);
    expect(page1.total).toBe(2);
    expect(page1.items.map((item) => (item as { id: string }).id)).toEqual([
      savedNewer._id.toString(),
      savedOlder._id.toString(),
    ]);
    const page2 = await deps.reviewList(hotel, 2, 1);
    expect(page2.items.map((item) => (item as { id: string }).id)).toEqual([
      savedOlder._id.toString(),
    ]);
  });
});
