import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { jest } from '@jest/globals';

import { PostsService } from './posts.service';

const authorId = new Types.ObjectId();
const postId = new Types.ObjectId();
const tripId = new Types.ObjectId();

function build(tripExists: boolean) {
  const post = {
    _id: postId,
    author: authorId,
    isHidden: false,
    status: 'published',
    title: 't',
    content: 'c',
    tags: [],
    images: [],
    likeCount: 0,
    commentCount: 0,
    publishedAt: new Date(),
    itineraryId: null as Types.ObjectId | null,
  };
  const posts = {
    findById: jest.fn(async () => ({ ...post, author: { equals: (id: Types.ObjectId) => id.equals(authorId) } })),
    findOneAndUpdate: jest.fn((_f: unknown, update: { $set: { itineraryId: Types.ObjectId | null } }) => ({
      lean: async () => ({ ...post, itineraryId: update.$set.itineraryId }),
    })),
  };
  const select = { select: () => ({ lean: async () => null }) };
  const itineraries = {
    exists: jest.fn(async () => (tripExists ? { _id: tripId } : null)),
    findOne: jest.fn(() => select),
  };
  const users = { findMany: async () => new Map(), isDeactivated: async () => false };
  const likes = { likedPostIds: async () => new Set() };
  const service = new PostsService(
    posts as never,
    itineraries as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    users as never,
    likes as never,
  );
  return { service, posts, itineraries };
}

const user = { id: authorId, role: 'traveler' } as never;

describe('PostsService.setItinerary (BLG-13)', () => {
  it('attaches an own public itinerary', async () => {
    const { service, posts, itineraries } = build(true);
    await service.setItinerary(postId, user, tripId.toString());
    expect(itineraries.exists).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: authorId, visibility: 'public' }),
    );
    const update = posts.findOneAndUpdate.mock.calls[0][1];
    expect(update.$set.itineraryId).toEqual(tripId);
  });

  it('rejects an itinerary that is not an own public one', async () => {
    const { service, posts } = build(false);
    await expect(
      service.setItinerary(postId, user, tripId.toString()),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(posts.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('detaches with null', async () => {
    const { service, posts, itineraries } = build(false);
    await service.setItinerary(postId, user, null);
    expect(itineraries.exists).not.toHaveBeenCalled();
    expect(posts.findOneAndUpdate.mock.calls[0][1].$set.itineraryId).toBeNull();
  });
});
