import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, SortOrder } from 'mongoose';
import { Types } from 'mongoose';
import { toPublicAuthor, unknownAuthor, UserDirectoryService } from '../common/user-directory';
import { HotelRatingDto, ReviewDto, ReviewSort } from './dto/review.dto';
import { HotelReviewStats } from './schemas/hotel-review-stats.schema';
import { Review } from './schemas/review.schema';

const SORTS: Record<ReviewSort, Record<string, SortOrder>> = {
  [ReviewSort.NEWEST]: { createdAt: -1, _id: -1 },
  [ReviewSort.HIGHEST]: { rating: -1, createdAt: -1, _id: -1 },
  [ReviewSort.LOWEST]: { rating: 1, createdAt: -1, _id: -1 },
};

/** Average rounded to 1 decimal, or null when a hotel has no visible reviews. */
export function toRating(stats?: { count: number; sum: number } | null): HotelRatingDto {
  if (!stats || stats.count <= 0) return { average: null, count: 0 };
  return { average: Math.round((stats.sum / stats.count) * 10) / 10, count: stats.count };
}

/**
 * Read-only review queries (HTL-24). This is also Member 3's ReviewPort
 * (HOTEL_REVIEWS): `summaries` and `list` match their interface exactly.
 * It lives in ReviewsReadModule, which imports nothing from Member 3, so their
 * hotel module can import it without a circular dependency.
 */
@Injectable()
export class ReviewReadService {
  constructor(
    @InjectModel(Review.name) private readonly reviews: Model<Review>,
    @InjectModel(HotelReviewStats.name) private readonly stats: Model<HotelReviewStats>,
    private readonly users: UserDirectoryService,
  ) {}

  /**
   * Ratings of many hotels in ONE query. Returns an entry for EVERY requested id
   * ({ average: null, count: 0 } when a hotel has no visible reviews), keyed by
   * the hotel id string.
   */
  async summaries(hotelIds: readonly Types.ObjectId[]): Promise<ReadonlyMap<string, HotelRatingDto>> {
    const rows = hotelIds.length
      ? await this.stats.find({ hotel: { $in: hotelIds } }, { hotel: 1, count: 1, sum: 1 }).lean()
      : [];
    const byId = new Map(rows.map((r) => [r.hotel.toString(), r]));
    return new Map(hotelIds.map((id) => [id.toString(), toRating(byId.get(id.toString()))]));
  }

  async rating(hotelId: Types.ObjectId): Promise<HotelRatingDto> {
    return (await this.summaries([hotelId])).get(hotelId.toString())!;
  }

  /** Member 3's ReviewPort.list: newest first. */
  list(hotelId: Types.ObjectId, page: number, limit: number): Promise<{ items: ReviewDto[]; total: number }> {
    return this.page(hotelId, page, limit, ReviewSort.NEWEST);
  }

  /** Visible reviews of a hotel, paginated and sorted. */
  async page(
    hotelId: Types.ObjectId,
    page: number,
    limit: number,
    sort: ReviewSort,
    viewerId?: Types.ObjectId,
  ): Promise<{ items: ReviewDto[]; total: number }> {
    // GEN-10: a hidden review stays visible to its own author.
    const filter = {
      hotel: hotelId,
      $or: [{ isHidden: false }, ...(viewerId ? [{ author: viewerId }] : [])],
    };
    const [docs, total] = await Promise.all([
      this.reviews
        .find(filter)
        .sort(SORTS[sort])
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<Review[]>(),
      this.reviews.countDocuments(filter),
    ]);
    return { items: await this.toDtos(docs), total };
  }

  /** Maps reviews to the public DTO with reviewers fetched in ONE query. */
  async toDtos(docs: Review[]): Promise<ReviewDto[]> {
    const users = await this.users.findMany(docs.map((d) => d.author));
    return docs.map((d) => {
      const u = users.get(d.author.toString());
      return {
        id: d._id.toString(),
        hotelId: d.hotel.toString(),
        reviewer: u ? toPublicAuthor(u) : unknownAuthor(d.author),
        rating: d.rating,
        comment: d.comment,
        ...(d.isHidden ? { isHidden: true } : {}),
        stayMonth: d.stayMonth,
        createdAt: d.createdAt,
        editedAt: d.editedAt ?? null,
        reply: d.reply
          ? { text: d.reply.text, moderatorId: d.reply.moderatorId.toString(), at: d.reply.at }
          : null,
      };
    });
  }
}
