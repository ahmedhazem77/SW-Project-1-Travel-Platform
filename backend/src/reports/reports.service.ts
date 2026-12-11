import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import { Types } from 'mongoose';
import { PUBLIC_POST_FILTER } from '../blog/post-visibility';
import { Post } from '../blog/schemas/post.schema';
import { Comment } from '../comments/schemas/comment.schema';
import type { AuthUser } from '../common/auth-placeholders';
import { Paginated, skipFor, toPaginated } from '../common/pagination';
import { isDuplicateKeyError } from '../common/transaction';
import { toPublicAuthor, unknownAuthor, UserDirectoryService } from '../common/user-directory';
import { Review } from '../reviews/schemas/review.schema';
import { Itinerary, ItineraryVisibility } from '../itineraries/schemas/itinerary.schema';
import { UserStatus } from '../enums/user-status.enum';
import { CreateReportDto, MyReportsQueryDto, ReportDto } from './dto/report.dto';
import { ReportTargetType, SNAPSHOT_EXCERPT_LENGTH } from './reports.constants';
import { Report, ReportSnapshot } from './schemas/report.schema';
/** User-facing reporting (GEN-09): create a report, list my reports. */
@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(Report.name) private readonly reports: Model<Report>,
    @InjectModel(Post.name) private readonly posts: Model<Post>,
    @InjectModel(Comment.name) private readonly comments: Model<Comment>,
    @InjectModel(Review.name) private readonly reviews: Model<Review>,
    private readonly users: UserDirectoryService,
    @InjectModel(Itinerary.name) private readonly itineraries: Model<Itinerary>,
  ) {}

  /**
   * GEN-09: report content the caller can see.
   *  - 404 content missing or not publicly visible (no existence leak)
   *  - 403 reporting your own content
   *  - 409 you have already reported this item (including resolved reports)
   */
  async create(user: AuthUser, dto: CreateReportDto): Promise<ReportDto> {
    const targetId = new Types.ObjectId(dto.targetId);
    const snapshot = await this.snapshotOf(dto.targetType, targetId);
    if (snapshot.authorId.equals(user.id)) {
      throw new ForbiddenException('You cannot report your own content');
    }
    // Also checks historical records before the new unique index is deployed.
    if (await this.reports.exists({ reporter: user.id, targetType: dto.targetType, targetId })) {
      throw new ConflictException('You have already reported this content');
    }
    try {
      const report = await this.reports.create({
        reporter: user.id,
        targetType: dto.targetType,
        targetId,
        reason: dto.reason,
        description: dto.description ?? null,
        snapshot,
      });
      return (await this.toDtos([report.toObject()], false))[0];
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        throw new ConflictException('You have already reported this content');
      }
      throw err;
    }
  }

  /** The caller's own reports (any status), newest first. */
  async listMine(user: AuthUser, query: MyReportsQueryDto): Promise<Paginated<ReportDto>> {
    const filter: QueryFilter<Report> = { reporter: user.id };
    if (query.status) filter.status = query.status;
    const [docs, total] = await Promise.all([
      this.reports
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skipFor(query))
        .limit(query.limit)
        .lean<Report[]>(),
      this.reports.countDocuments(filter),
    ]);
    return toPaginated(await this.toDtos(docs, false), total, query);
  }

  /**
   * Maps reports to DTOs (reporters fetched in ONE query).
   * `forAdmin` adds resolvedBy and resolutionNote, which reporters don't see.
   */
  async toDtos(docs: Report[], forAdmin: boolean): Promise<ReportDto[]> {
    const users = await this.users.findMany(docs.map((d) => d.reporter));
    return docs.map((d) => {
      const reporter = users.get(d.reporter.toString());
      return {
        id: d._id.toString(),
        targetType: d.targetType,
        targetId: d.targetId.toString(),
        reason: d.reason,
        description: d.description ?? null,
        snapshot: {
          authorId: d.snapshot.authorId.toString(),
          title: d.snapshot.title ?? null,
          excerpt: d.snapshot.excerpt,
        },
        reporter: reporter ? toPublicAuthor(reporter) : unknownAuthor(d.reporter),
        status: d.status,
        action: d.action ?? null,
        closeReason: d.closeReason ?? null,
        resolvedAt: d.resolvedAt ?? null,
        ...(forAdmin
          ? { resolvedBy: d.resolvedBy?.toString() ?? null, resolutionNote: d.resolutionNote ?? null }
          : {}),
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      };
    });
  }

  /** Loads publicly visible content and copies what admins need to see later. */
  private async snapshotOf(type: ReportTargetType, id: Types.ObjectId): Promise<ReportSnapshot> {
    switch (type) {
      case ReportTargetType.POST: {
        const post = await this.posts
          .findOne({ _id: id, ...PUBLIC_POST_FILTER }, { author: 1, title: 1, content: 1 })
          .lean<Post>();
        if (!post || await this.users.isDeactivated(post.author)) throw new NotFoundException('Post not found');
        return {
          authorId: post.author,
          title: post.title,
          excerpt: post.content.slice(0, SNAPSHOT_EXCERPT_LENGTH),
        };
      }
      case ReportTargetType.COMMENT: {
        const comment = await this.comments
          .findOne({ _id: id, isHidden: false }, { author: 1, content: 1, post: 1 })
          .lean<Comment>();
        const post = comment && await this.posts.findOne({ _id: comment.post, ...PUBLIC_POST_FILTER }, { author: 1 }).lean();
        if (!comment || !post || await this.users.isDeactivated(post.author)) throw new NotFoundException('Comment not found');
        return {
          authorId: comment.author,
          title: null,
          excerpt: comment.content.slice(0, SNAPSHOT_EXCERPT_LENGTH),
        };
      }
      case ReportTargetType.ITINERARY: {
        const itinerary = await this.itineraries.findOne({
          _id: id, visibility: ItineraryVisibility.PUBLIC, isHidden: { $ne: true },
        }).lean();
        if (!itinerary) throw new NotFoundException('Public itinerary not found');
        const owner = await this.users.findOne(itinerary.ownerId);
        if (!owner || owner.status === UserStatus.DEACTIVATED) {
          throw new NotFoundException('Public itinerary not found');
        }
        const excerpt = [itinerary.title, ...itinerary.days.flatMap((day) => [
          day.notes, ...day.activities.map((activity) => activity.title),
        ])].filter(Boolean).join(' ').slice(0, SNAPSHOT_EXCERPT_LENGTH);
        return { authorId: itinerary.ownerId, title: itinerary.title, excerpt };
      }
      case ReportTargetType.REVIEW: {
        const review = await this.reviews
          .findOne({ _id: id, isHidden: false }, { author: 1, comment: 1 })
          .lean<Review>();
        if (!review) throw new NotFoundException('Review not found');
        return {
          authorId: review.author,
          title: null,
          excerpt: (review.comment || 'Rating-only review').slice(0, SNAPSHOT_EXCERPT_LENGTH),
        };
      }
    }
  }
}
