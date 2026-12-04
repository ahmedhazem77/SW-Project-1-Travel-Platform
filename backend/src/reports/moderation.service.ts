import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model, QueryFilter } from 'mongoose';
import { Types } from 'mongoose';
import { PostsService } from '../blog/posts.service';
import { Post } from '../blog/schemas/post.schema';
import { CommentsService } from '../comments/comments.service';
import { Comment } from '../comments/schemas/comment.schema';
import { Paginated, skipFor, toPaginated } from '../common/pagination';
import { runInTransaction } from '../common/transaction';
import { MediaService } from '../media/media.service';
import { Itinerary } from '../itineraries/schemas/itinerary.schema';
import { ReviewsService } from '../reviews/reviews.service';
import { AuditLogger } from './audit/audit-logger';
import {
  ListReportsQueryDto,
  ModerationResultDto,
  ReportDto,
  ReportSort,
} from './dto/report.dto';
import { NotificationSender } from './notifications/notification-sender';
import { ClosedReport, closePendingReports } from './report-closure';
import {
  ModerationAction,
  ModerationNotificationType,
  ReportStatus,
  ReportTargetType,
} from './reports.constants';
import { ReportsService } from './reports.service';
import { Report } from './schemas/report.schema';

type Id = string | Types.ObjectId;

/** Accepts a string or ObjectId from Member 1's controller; 400 if invalid. */
function toObjectId(value: Id, name: string): Types.ObjectId {
  if (value instanceof Types.ObjectId) return value;
  if (typeof value === 'string' && /^[a-f\d]{24}$/i.test(value)) return new Types.ObjectId(value);
  throw new BadRequestException(`Invalid ${name}: must be a 24-character hex ObjectId`);
}

function toTargetType(value: string): ReportTargetType {
  if (!Object.values(ReportTargetType).includes(value as ReportTargetType)) {
    throw new BadRequestException(
      `Invalid content type "${value}": must be one of ${Object.values(ReportTargetType).join(', ')}`,
    );
  }
  return value as ReportTargetType;
}

/**
 * Admin moderation (GEN-09, GEN-10, GEN-07), called by Member 1's admin controller.
 * Every action is written to the audit log in the same transaction as the change.
 * See docs/integration/moderation-for-member1.md.
 */
@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);

  constructor(
    @InjectModel(Report.name) private readonly reports: Model<Report>,
    @InjectModel(Post.name) private readonly posts: Model<Post>,
    @InjectModel(Comment.name) private readonly comments: Model<Comment>,
    @InjectConnection() private readonly connection: Connection,
    private readonly reportsService: ReportsService,
    private readonly postsService: PostsService,
    private readonly commentsService: CommentsService,
    private readonly reviewsService: ReviewsService,
    private readonly media: MediaService,
    private readonly audit: AuditLogger,
    private readonly notifier: NotificationSender,
    @InjectModel(Itinerary.name) private readonly itineraries: Model<Itinerary>,
  ) {}

  /**
   * GET /admin/reports: filter by status, type, reason, targetId; paginated.
   * `statusIn` (used by AdminModerationAdapter) matches any of several statuses
   * and takes precedence over `query.status`.
   */
  async listReports(query: ListReportsQueryDto, statusIn?: ReportStatus[]): Promise<Paginated<ReportDto>> {
    const filter: QueryFilter<Report> = {};
    if (statusIn?.length) filter.status = { $in: statusIn };
    else if (query.status) filter.status = query.status;
    if (query.targetType) filter.targetType = query.targetType;
    if (query.reason) filter.reason = query.reason;
    if (query.targetId) filter.targetId = toObjectId(query.targetId, 'targetId');
    const dir = query.sort === ReportSort.OLDEST ? 1 : -1;

    const [docs, total] = await Promise.all([
      this.reports
        .find(filter)
        .sort({ createdAt: dir, _id: dir })
        .skip(skipFor(query))
        .limit(query.limit)
        .lean<Report[]>(),
      this.reports.countDocuments(filter),
    ]);
    return toPaginated(await this.reportsService.toDtos(docs, true), total, query);
  }

  /**
   * PATCH /admin/reports/:id
   *  - dismiss: closes only this report (status dismissed).
   *  - hide / delete: acts on the content and closes EVERY pending report on it
   *    (status action_taken), including this one.
   * Throws 400 (bad id/action), 404 (report or content missing), 409 (not pending).
   */
  async resolveReport(reportId: Id, action: ModerationAction, adminId: Id, note?: string): Promise<ReportDto> {
    const id = toObjectId(reportId, 'reportId');
    const admin = toObjectId(adminId, 'adminId');
    if (!Object.values(ModerationAction).includes(action)) {
      throw new BadRequestException(`Invalid action: must be one of ${Object.values(ModerationAction).join(', ')}`);
    }

    const report = await this.reports.findById(id).lean<Report>();
    if (!report) throw new NotFoundException('Report not found');
    if (report.status !== ReportStatus.PENDING) {
      throw new ConflictException(`Report is already ${report.status}`);
    }

    if (action === ModerationAction.DISMISS) {
      await runInTransaction(this.connection, async (session) => {
        const updated = await this.reports.updateOne(
          { _id: id, status: ReportStatus.PENDING },
          {
            $set: {
              status: ReportStatus.DISMISSED,
              action: ModerationAction.DISMISS,
              resolvedBy: admin,
              resolvedAt: new Date(),
              resolutionNote: note ?? null,
            },
          },
          { session },
        );
        if (!updated.modifiedCount) throw new ConflictException('Report was resolved by someone else');
        await this.audit.log(
          {
            actorId: admin,
            action: 'report.dismiss',
            targetType: report.targetType,
            targetId: report.targetId,
            details: { reportId: id.toString(), note: note ?? null },
          },
          session,
        );
      });
      await this.notifyReporters([{ _id: id, reporter: report.reporter }], ModerationAction.DISMISS);
    } else {
      await this.applyContentAction(report.targetType, report.targetId, action, admin, {
        reportId: id,
        note,
      });
    }

    const updated = await this.reports.findById(id).lean<Report>();
    return (await this.reportsService.toDtos([updated!], true))[0];
  }

  /** Hide content (excluded from all public queries). Closes its pending reports as action_taken. */
  async hideContent(type: string, id: Id, adminId: Id): Promise<ModerationResultDto> {
    return this.applyContentAction(
      toTargetType(type),
      toObjectId(id, 'content id'),
      ModerationAction.HIDE,
      toObjectId(adminId, 'adminId'),
    );
  }

  /** DELETE /admin/content/:type/:id. Same cleanup as author deletion. Closes its pending reports as action_taken. */
  async deleteContent(type: string, id: Id, adminId: Id): Promise<ModerationResultDto> {
    return this.applyContentAction(
      toTargetType(type),
      toObjectId(id, 'content id'),
      ModerationAction.DELETE,
      toObjectId(adminId, 'adminId'),
    );
  }

  /** Make hidden content visible again. Reports are not reopened. */
  async unhideContent(type: string, id: Id, adminId: Id): Promise<ModerationResultDto> {
    const targetType = toTargetType(type);
    const targetId = toObjectId(id, 'content id');
    const admin = toObjectId(adminId, 'adminId');

    const { changed, authorId } = await runInTransaction(this.connection, async (session) => {
      const result = await this.setHidden(targetType, targetId, false, session);
      await this.audit.log(
        { actorId: admin, action: 'content.unhide', targetType, targetId, details: { changed: result.changed } },
        session,
      );
      return result;
    });
    if (changed) {
      await this.safeNotify(authorId, ModerationNotificationType.CONTENT_RESTORED, {
        targetType,
        targetId: targetId.toString(),
      });
    }
    return { targetType, targetId: targetId.toString(), action: 'unhide', changed, reportsClosed: 0 };
  }

  // ---------------------------------------------------------------- internals

  /** Hide or delete content + close its pending reports + audit, all in ONE transaction. */
  private async applyContentAction(
    targetType: ReportTargetType,
    targetId: Types.ObjectId,
    action: ModerationAction.HIDE | ModerationAction.DELETE,
    admin: Types.ObjectId,
    context: { reportId?: Types.ObjectId; note?: string } = {},
  ): Promise<ModerationResultDto> {
    let filesToDelete: string[] = [];

    const { changed, authorId, closed } = await runInTransaction(this.connection, async (session) => {
      filesToDelete = [];
      let result: { changed: boolean; authorId: Types.ObjectId };
      if (action === ModerationAction.HIDE) {
        result = await this.setHidden(targetType, targetId, true, session);
      } else {
        result = await this.deleteTarget(targetType, targetId, session, (files) => {
          filesToDelete = files;
        });
      }
      const closedReports = await closePendingReports(
        this.reports,
        targetType,
        [targetId],
        {
          status: ReportStatus.ACTION_TAKEN,
          action,
          resolvedBy: admin,
          resolutionNote: context.note ?? null,
        },
        session,
      );
      await this.audit.log(
        {
          actorId: admin,
          action: `content.${action}`,
          targetType,
          targetId,
          details: {
            reportId: context.reportId?.toString() ?? null,
            note: context.note ?? null,
            changed: result.changed,
            reportsClosed: closedReports.length,
          },
        },
        session,
      );
      return { ...result, closed: closedReports };
    });

    // After commit: files and notifications can't be rolled back, so they come last.
    if (targetType === ReportTargetType.ITINERARY) {
      // Clones can share the same physical image. Never remove a referenced file.
      for (const filename of new Set(filesToDelete)) {
        try {
          const referenced = await this.itineraries.exists({ 'days.activities.images.filename': filename });
          if (!referenced) await this.media.deleteImage(filename);
        } catch (err) {
          this.logger.warn(`Could not clean up itinerary image: ${(err as Error).message}`);
        }
      }
    } else if (filesToDelete.length) {
      await this.media.deleteImages(filesToDelete);
    }
    if (changed) {
      await this.safeNotify(
        authorId,
        action === ModerationAction.HIDE
          ? ModerationNotificationType.CONTENT_HIDDEN
          : ModerationNotificationType.CONTENT_DELETED,
        { targetType, targetId: targetId.toString() },
      );
    }
    await this.notifyReporters(closed, action);

    return {
      targetType,
      targetId: targetId.toString(),
      action,
      changed,
      reportsClosed: closed.length,
    };
  }

  /**
   * Sets isHidden. For comments, commentCount is kept equal to the number of
   * VISIBLE comments: hiding decrements it, unhiding increments it, but only if
   * the flag actually changed (hiding twice doesn't decrement twice).
   */
  private async setHidden(
    targetType: ReportTargetType,
    targetId: Types.ObjectId,
    hidden: boolean,
    session: ClientSession,
  ): Promise<{ changed: boolean; authorId: Types.ObjectId }> {
    if (targetType === ReportTargetType.POST) {
      const post = await this.posts.findById(targetId, { author: 1 }).session(session).lean<Post>();
      if (!post) throw new NotFoundException('Post not found');
      const res = await this.posts.updateOne(
        { _id: targetId, isHidden: !hidden },
        { $set: { isHidden: hidden } },
        { session },
      );
      return { changed: res.modifiedCount === 1, authorId: post.author };
    }

    if (targetType === ReportTargetType.ITINERARY) {
      const itinerary = await this.itineraries.findById(targetId, { ownerId: 1 }).session(session).lean();
      if (!itinerary) throw new NotFoundException('Itinerary not found');
      const res = await this.itineraries.updateOne(
        { _id: targetId, isHidden: hidden ? { $ne: true } : true },
        { $set: { isHidden: hidden } },
        { session },
      );
      return { changed: res.modifiedCount === 1, authorId: itinerary.ownerId };
    }

    if (targetType === ReportTargetType.REVIEW) {
      // Keeps the hotel's rating (hotel_review_stats) equal to its visible reviews.
      return this.reviewsService.setHiddenInTransaction(targetId, hidden, session);
    }

    const comment = await this.comments
      .findById(targetId, { author: 1, post: 1 })
      .session(session)
      .lean<Comment>();
    if (!comment) throw new NotFoundException('Comment not found');
    const res = await this.comments.updateOne(
      { _id: targetId, isHidden: !hidden },
      { $set: { isHidden: hidden } },
      { session },
    );
    const changed = res.modifiedCount === 1;
    if (changed) {
      await this.posts.updateOne(
        { _id: comment.post },
        { $inc: { commentCount: hidden ? -1 : 1 } },
        { session },
      );
    }
    return { changed, authorId: comment.author };
  }

  /** Deletes content with the same cleanup as author deletion. */
  private async deleteTarget(
    targetType: ReportTargetType,
    targetId: Types.ObjectId,
    session: ClientSession,
    onFiles: (files: string[]) => void,
  ): Promise<{ changed: boolean; authorId: Types.ObjectId }> {
    if (targetType === ReportTargetType.POST) {
      const post = await this.posts.findById(targetId, { author: 1 }).session(session).lean<Post>();
      if (!post) throw new NotFoundException('Post not found');
      const files = await this.postsService.deletePostTree(targetId, session);
      onFiles(files ?? []);
      return { changed: true, authorId: post.author };
    }
    if (targetType === ReportTargetType.ITINERARY) {
      const itinerary = await this.itineraries.findOneAndDelete({ _id: targetId }, { session }).lean();
      if (!itinerary) throw new NotFoundException('Itinerary not found');
      onFiles(itinerary.days.flatMap((day) => day.activities.flatMap((activity) =>
        activity.images.map((image) => image.filename),
      )).filter((filename): filename is string => typeof filename === 'string' && filename.length > 0));
      return { changed: true, authorId: itinerary.ownerId };
    }
    if (targetType === ReportTargetType.REVIEW) {
      const review = await this.reviewsService.deleteInTransaction({ _id: targetId }, session);
      if (!review) throw new NotFoundException('Review not found');
      return { changed: true, authorId: review.author };
    }
    const deleted = await this.commentsService.deleteInTransaction({ _id: targetId }, session);
    if (!deleted) throw new NotFoundException('Comment not found');
    return { changed: true, authorId: deleted.author };
  }

  private async notifyReporters(closed: ClosedReport[], action: ModerationAction): Promise<void> {
    for (const r of closed) {
      await this.safeNotify(r.reporter, ModerationNotificationType.REPORT_RESOLVED, {
        reportId: r._id.toString(),
        action,
      });
    }
  }

  /** A failed notification must not undo or fail a moderation action that already committed. */
  private async safeNotify(
    userId: Types.ObjectId,
    type: ModerationNotificationType,
    data: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.notifier.notify(userId, type, data);
    } catch (err) {
      this.logger.warn(`Notification ${type} to ${userId.toString()} failed: ${(err as Error).message}`);
    }
  }
}
