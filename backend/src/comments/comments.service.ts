import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import { isPublic, PUBLIC_POST_FILTER } from '../blog/post-visibility';
import { Post } from '../blog/schemas/post.schema';
import { Role } from '../common/auth-placeholders';
import type { AuthUser } from '../common/auth-placeholders';
import { Paginated, skipFor, toPaginated } from '../common/pagination';
import { runInTransaction } from '../common/transaction';
import { toContributionAuthor, unknownAuthor, UserDirectoryService } from '../common/user-directory';
import { BlogNotificationType, NotificationSender } from '../reports/notifications/notification-sender';
import { closePendingReports } from '../reports/report-closure';
import { ReportCloseReason, ReportStatus, ReportTargetType } from '../reports/reports.constants';
import { Report } from '../reports/schemas/report.schema';
import { CommentContentDto, CommentDto, CommentSort, ListCommentsQueryDto } from './dto/comment.dto';
import { Comment } from './schemas/comment.schema';

type PostVisibility = Pick<Post, 'status' | 'isHidden' | 'author'> & { _id: Types.ObjectId };

@Injectable()
export class CommentsService {
  constructor(
    @InjectModel(Comment.name) private readonly comments: Model<Comment>,
    @InjectModel(Post.name) private readonly posts: Model<Post>,
    @InjectModel(Report.name) private readonly reports: Model<Report>,
    @InjectConnection() private readonly connection: Connection,
    private readonly users: UserDirectoryService,
    private readonly notifier: NotificationSender,
  ) {}

  private readonly logger = new Logger(CommentsService.name);

  /**
   * BLG-05: comment on a visible published post.
   * Insert + $inc commentCount in one transaction, so the counter can't drift.
   */
  async create(postId: Types.ObjectId, user: AuthUser, dto: CommentContentDto): Promise<CommentDto> {
    const { comment, postAuthor } = await runInTransaction(this.connection, async (session) => {
      const post = await this.posts
        .findOne({ _id: postId, ...PUBLIC_POST_FILTER }, { author: 1 })
        .session(session)
        .lean<{ author: Types.ObjectId }>();
      if (!post || await this.users.isDeactivated(post.author)) throw new NotFoundException('Post not found');
      const [created] = await this.comments.create(
        [{ post: postId, author: user.id, content: dto.content }],
        { session },
      );
      await this.posts.updateOne({ _id: postId }, { $inc: { commentCount: 1 } }, { session });
      return { comment: created.toObject(), postAuthor: post.author };
    });

    // After the commit; no notification for commenting on your own post.
    if (!postAuthor.equals(user.id)) {
      await this.notifyPostAuthor(postAuthor, {
        postId: postId.toString(),
        commentId: comment._id.toString(),
        commenterId: user.id.toString(),
      });
    }
    return this.toDtos([comment]).then(([c]) => c);
  }

  /** A failed notification must not fail a comment that is already saved. */
  private async notifyPostAuthor(postAuthor: Types.ObjectId, data: Record<string, unknown>): Promise<void> {
    try {
      await this.notifier.notify(postAuthor, BlogNotificationType.POST_COMMENTED, data);
    } catch (err) {
      this.logger.warn(`Notification post_commented to ${postAuthor.toString()} failed: ${(err as Error).message}`);
    }
  }

  /**
   * Visible comments of a post, paginated. Same visibility as GET /posts/:id:
   * anyone for a published post, only the post's author for their draft/hidden post.
   */
  async list(
    postId: Types.ObjectId,
    query: ListCommentsQueryDto,
    viewer?: AuthUser,
  ): Promise<Paginated<CommentDto>> {
    const post = await this.findPost(postId);
    const isPostAuthor = !!post && !!viewer && post.author.equals(viewer.id);
    const isAdmin = viewer?.role === Role.ADMIN;
    if (!post || (!isPostAuthor && !(isAdmin && post.isHidden) &&
      (!isPublic(post) || await this.users.isDeactivated(post.author)))) throw new NotFoundException('Post not found');

    const filter = isAdmin ? { post: postId } : viewer
      ? { post: postId, $or: [{ isHidden: false }, { author: viewer.id }] }
      : { post: postId, isHidden: false };
    const dir = query.sort === CommentSort.NEWEST ? -1 : 1;
    const [docs, total] = await Promise.all([
      this.comments
        .find(filter)
        .sort({ createdAt: dir, _id: dir })
        .skip(skipFor(query))
        .limit(query.limit)
        .lean<Comment[]>(),
      this.comments.countDocuments(filter),
    ]);
    return toPaginated(await this.toDtos(docs), total, query);
  }

  /** BLG-07: the author edits their comment (only while it and its post are visible). */
  async update(commentId: Types.ObjectId, user: AuthUser, dto: CommentContentDto): Promise<CommentDto> {
    const { comment, post } = await this.loadForAuthor(commentId, user);
    if (comment.isHidden) {
      throw new ForbiddenException('This comment was hidden by a moderator and can no longer be edited');
    }
    if (!post || !isPublic(post) || await this.users.isDeactivated(post.author)) {
      throw new ForbiddenException('The post is no longer public. You can delete your comment but not edit it.');
    }
    const updated = await this.comments
      .findOneAndUpdate(
        { _id: commentId, author: user.id, isHidden: false },
        { $set: { content: dto.content, editedAt: new Date() } },
        { returnDocument: 'after' },
      )
      .lean<Comment>();
    if (!updated) throw new NotFoundException('Comment not found');
    return this.toDtos([updated]).then(([c]) => c);
  }

  /**
   * BLG-07: the author deletes their comment. Allowed even if the post is no longer
   * public or the comment was hidden (it's their own content).
   * Delete + $dec commentCount in one transaction; commentCount only counts visible
   * comments, so it's decremented only if the comment wasn't hidden.
   */
  async remove(commentId: Types.ObjectId, user: AuthUser): Promise<void> {
    await this.loadForAuthor(commentId, user);
    await runInTransaction(this.connection, async (session) => {
      const deleted = await this.deleteInTransaction({ _id: commentId, author: user.id }, session);
      if (!deleted) throw new NotFoundException('Comment not found');
      // Pending reports on the comment are closed automatically (GEN-09).
      await closePendingReports(
        this.reports,
        ReportTargetType.COMMENT,
        [commentId],
        { status: ReportStatus.CLOSED, closeReason: ReportCloseReason.CONTENT_DELETED_BY_AUTHOR },
        session,
      );
    });
  }

  /**
   * Deletes one comment inside `session` and keeps commentCount in sync
   * (only visible comments are counted, so a hidden one doesn't decrement it).
   * Used by author deletion (BLG-07) and ModerationService (GEN-10).
   * Returns the deleted comment, or null if nothing matched `filter`.
   */
  async deleteInTransaction(
    filter: { _id: Types.ObjectId; author?: Types.ObjectId },
    session: ClientSession,
  ): Promise<Comment | null> {
    const deleted = await this.comments.findOneAndDelete(filter, { session }).lean<Comment>();
    if (deleted && !deleted.isHidden) {
      await this.posts.updateOne({ _id: deleted.post }, { $inc: { commentCount: -1 } }, { session });
    }
    return deleted;
  }

  /**
   * Loads a comment for a write by its author.
   *  - missing comment                                   -> 404
   *  - someone else's comment that the public can see    -> 403
   *  - someone else's comment that is hidden / on a post the caller can't see -> 404
   */
  private async loadForAuthor(commentId: Types.ObjectId, user: AuthUser) {
    const comment = await this.comments.findById(commentId).lean<Comment>();
    if (!comment) throw new NotFoundException('Comment not found');
    const post = await this.findPost(comment.post);
    if (!comment.author.equals(user.id)) {
      const publiclyVisible = !comment.isHidden && !!post && isPublic(post);
      if (publiclyVisible) throw new ForbiddenException('Only the author can modify this comment');
      throw new NotFoundException('Comment not found');
    }
    return { comment, post };
  }

  private findPost(postId: Types.ObjectId): Promise<PostVisibility | null> {
    return this.posts
      .findById(postId, { status: 1, isHidden: 1, author: 1 })
      .lean<PostVisibility>();
  }

  /** Maps comments to DTOs with their authors fetched in ONE query. */
  private async toDtos(docs: Comment[]): Promise<CommentDto[]> {
    const users = await this.users.findMany(docs.map((d) => d.author));
    return docs.map((d) => {
      const u = users.get(d.author.toString());
      return {
        id: d._id.toString(),
        postId: d.post.toString(),
        author: u ? toContributionAuthor(u) : unknownAuthor(d.author),
        content: d.content,
        editedAt: d.editedAt ?? null,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      };
    });
  }
}
