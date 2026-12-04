import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import type { AuthUser } from '../common/auth-placeholders';
import { Paginated, toPaginated } from '../common/pagination';
import { isDuplicateKeyError, runInTransaction } from '../common/transaction';
import { HotelDependencies } from '../hotels/hotel-dependencies';
import { Role } from '../enums/role.enum';
import { closePendingReports } from '../reports/report-closure';
import { ReportCloseReason, ReportStatus, ReportTargetType } from '../reports/reports.constants';
import { Report } from '../reports/schemas/report.schema';
import {
  CreateReviewDto,
  ListReviewsQueryDto,
  ReplyReviewDto,
  ReviewDto,
  ReviewSort,
  UpdateReviewDto,
} from './dto/review.dto';
import { HotelDirectory, HotelReviewEligibility } from './member3.ports';
import { ReviewReadService } from './review-read.service';
import { HotelReviewStats } from './schemas/hotel-review-stats.schema';
import { Review } from './schemas/review.schema';

/** Hotel reviews (HTL-23, HTL-24). Every write keeps hotel_review_stats in sync in the same transaction. */
@Injectable()
export class ReviewsService {
  constructor(
    @InjectModel(Review.name) private readonly reviews: Model<Review>,
    @InjectModel(HotelReviewStats.name) private readonly stats: Model<HotelReviewStats>,
    @InjectModel(Report.name) private readonly reports: Model<Report>,
    @InjectConnection() private readonly connection: Connection,
    private readonly eligibility: HotelReviewEligibility,
    private readonly hotels: HotelDirectory,
    private readonly read: ReviewReadService,
    private readonly hotelDeps: HotelDependencies,
  ) {}

  /**
   * HTL-23: the booking owner reviews a COMPLETED stay. One review per booking.
   *  - 404 booking missing or not the caller's (from Member 3's eligibility check)
   *  - 403 stay not completed (pending, confirmed, expired, cancelled)
   *  - 409 the booking already has a review (unique index; safe under concurrency)
   */
  async create(bookingId: Types.ObjectId, user: AuthUser, dto: CreateReviewDto): Promise<ReviewDto> {
    const e = await this.eligibility.check(user.id, bookingId);
    if (!e.eligible) {
      throw new ForbiddenException('Only completed stays can be reviewed');
    }
    try {
      const review = await runInTransaction(this.connection, async (session) => {
        const [created] = await this.reviews.create(
          [
            {
              hotel: new Types.ObjectId(e.hotelId),
              booking: bookingId,
              author: user.id,
              rating: dto.rating,
              comment: dto.comment ?? '',
              stayMonth: e.checkOut.slice(0, 7),
            },
          ],
          { session },
        );
        await this.bumpStats(created.hotel, 1, dto.rating, session);
        return created.toObject();
      });
      return (await this.read.toDtos([review]))[0];
    } catch (err) {
      if (isDuplicateKeyError(err)) throw new ConflictException('This booking already has a review');
      throw err;
    }
  }

  /** HTL-24: public list. 404 if the hotel doesn't exist; hidden reviews only listed to their author. */
  async listForHotel(
    hotelId: Types.ObjectId,
    query: ListReviewsQueryDto,
    viewer?: AuthUser,
  ): Promise<Paginated<ReviewDto>> {
    if (!(await this.hotels.exists(hotelId))) throw new NotFoundException('Hotel not found');
    const { items, total } = await this.read.page(
      hotelId,
      query.page,
      query.limit,
      query.sort ?? ReviewSort.NEWEST,
      viewer?.id,
    );
    return toPaginated(items, total, query);
  }

  /** HTL-23: the author edits rating and/or comment (only while the review is visible). */
  async update(reviewId: Types.ObjectId, user: AuthUser, dto: UpdateReviewDto): Promise<ReviewDto> {
    if (dto.rating === undefined && dto.comment === undefined) {
      throw new BadRequestException('Send at least one of: rating, comment');
    }
    const review = await this.loadForAuthor(reviewId, user);
    if (review.isHidden) {
      throw new ForbiddenException('This review was hidden by a moderator and can no longer be edited');
    }

    const updated = await runInTransaction(this.connection, async (session) => {
      const set: Partial<Review> = { editedAt: new Date() };
      if (dto.rating !== undefined) set.rating = dto.rating;
      if (dto.comment !== undefined) set.comment = dto.comment;
      // 'before' gives the old rating, so the stats change by exactly (new - old).
      const before = await this.reviews
        .findOneAndUpdate(
          { _id: reviewId, author: user.id, isHidden: false },
          { $set: set },
          { returnDocument: 'before', session },
        )
        .lean<Review>();
      if (!before) throw new NotFoundException('Review not found');
      if (dto.rating !== undefined && dto.rating !== before.rating) {
        await this.bumpStats(before.hotel, 0, dto.rating - before.rating, session);
      }
      return this.reviews.findById(reviewId).session(session).lean<Review>();
    });
    return (await this.read.toDtos([updated!]))[0];
  }

  /**
   * HTL-26: a hotel moderator assigned to the review's hotel replies, once.
   *  - 404 review missing or hidden
   *  - 403 not assigned to the review's hotel (Member 3's assignment check)
   *  - 409 already replied (conditional update; safe under concurrency)
   */
  async reply(reviewId: Types.ObjectId, user: AuthUser, dto: ReplyReviewDto): Promise<ReviewDto> {
    const review = await this.reviews.findOne({ _id: reviewId, isHidden: false }, { hotel: 1 }).lean<Review>();
    if (!review) throw new NotFoundException('Review not found');
    await this.hotelDeps.assertModerator({ userId: user.id, role: Role.HOTEL_MODERATOR }, review.hotel);
    const updated = await this.reviews
      .findOneAndUpdate(
        { _id: reviewId, isHidden: false, reply: null },
        { $set: { reply: { text: dto.text, moderatorId: user.id, at: new Date() } } },
        { returnDocument: 'after' },
      )
      .lean<Review>();
    if (!updated) {
      if (await this.reviews.exists({ _id: reviewId, isHidden: false })) {
        throw new ConflictException('This review already has a reply');
      }
      throw new NotFoundException('Review not found');
    }
    return (await this.read.toDtos([updated]))[0];
  }

  /**
   * HTL-23: the author deletes their review (allowed even if hidden). The
   * booking may then be reviewed again. Pending reports on it are closed.
   */
  async remove(reviewId: Types.ObjectId, user: AuthUser): Promise<void> {
    await this.loadForAuthor(reviewId, user);
    await runInTransaction(this.connection, async (session) => {
      const deleted = await this.deleteInTransaction({ _id: reviewId, author: user.id }, session);
      if (!deleted) throw new NotFoundException('Review not found');
      await closePendingReports(
        this.reports,
        ReportTargetType.REVIEW,
        [reviewId],
        { status: ReportStatus.CLOSED, closeReason: ReportCloseReason.CONTENT_DELETED_BY_AUTHOR },
        session,
      );
    });
  }

  // ---------------------------------------------------------------- used by ModerationService

  /** Deletes a review inside `session`; removes it from the stats if it was visible. */
  async deleteInTransaction(
    filter: { _id: Types.ObjectId; author?: Types.ObjectId },
    session: ClientSession,
  ): Promise<Review | null> {
    const deleted = await this.reviews.findOneAndDelete(filter, { session }).lean<Review>();
    if (deleted && !deleted.isHidden) await this.bumpStats(deleted.hotel, -1, -deleted.rating, session);
    return deleted;
  }

  /**
   * Hides/unhides a review inside `session`. Stats only count visible reviews,
   * and change only if the flag actually changed. 404 if the review doesn't exist.
   */
  async setHiddenInTransaction(
    reviewId: Types.ObjectId,
    hidden: boolean,
    session: ClientSession,
  ): Promise<{ changed: boolean; authorId: Types.ObjectId }> {
    const before = await this.reviews
      .findOneAndUpdate(
        { _id: reviewId, isHidden: !hidden },
        { $set: { isHidden: hidden } },
        { returnDocument: 'before', session },
      )
      .lean<Review>();
    if (before) {
      await this.bumpStats(before.hotel, hidden ? -1 : 1, hidden ? -before.rating : before.rating, session);
      return { changed: true, authorId: before.author };
    }
    const existing = await this.reviews.findById(reviewId, { author: 1 }).session(session).lean<Review>();
    if (!existing) throw new NotFoundException('Review not found');
    return { changed: false, authorId: existing.author };
  }

  // ---------------------------------------------------------------- helpers

  /** Atomic $inc on the hotel's totals (upsert creates the row on the first review). */
  private async bumpStats(hotel: Types.ObjectId, count: number, sum: number, session: ClientSession) {
    await this.stats.updateOne({ hotel }, { $inc: { count, sum } }, { upsert: true, session });
  }

  /**
   * - missing review                          -> 404
   * - someone else's visible review           -> 403
   * - someone else's hidden review            -> 404 (not revealed)
   */
  private async loadForAuthor(reviewId: Types.ObjectId, user: AuthUser): Promise<Review> {
    const review = await this.reviews.findById(reviewId).lean<Review>();
    if (!review) throw new NotFoundException('Review not found');
    if (!review.author.equals(user.id)) {
      if (!review.isHidden) throw new ForbiddenException('Only the author can modify this review');
      throw new NotFoundException('Review not found');
    }
    return review;
  }
}
