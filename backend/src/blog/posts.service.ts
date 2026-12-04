import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model, QueryFilter, SortOrder } from 'mongoose';
import { Types } from 'mongoose';
import type { AuthUser } from '../common/auth-placeholders';
import type { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Paginated, skipFor, toPaginated } from '../common/pagination';
import {
  PublicAuthorDto,
  toPublicAuthor,
  unknownAuthor,
  UserDirectoryService,
} from '../common/user-directory';
import { ItinerariesService } from '../itineraries/itineraries.service';
import { MediaService } from '../media/media.service';
import { EXCERPT_LENGTH, IMAGES_PER_POST_MAX } from './blog.constants';
import { AttachItineraryDto } from './dto/attach-itinerary.dto';
import { CreatePostDto } from './dto/create-post.dto';
import {
  ListPostsQueryDto,
  MyPostsQueryDto,
  MyPostsSort,
  PostSort,
  SortedPostsQueryDto,
} from './dto/list-posts-query.dto';
import {
  AuthorProfileDto,
  PostDetailDto,
  PostImageDto,
  PostSummaryDto,
  TagCountDto,
} from './dto/post-response.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { Comment } from '../comments/schemas/comment.schema';
import { runInTransaction } from '../common/transaction';
import { closePendingReports } from '../reports/report-closure';
import { ReportCloseReason, ReportStatus, ReportTargetType } from '../reports/reports.constants';
import { Report } from '../reports/schemas/report.schema';
import { LikesService } from './likes.service';
import { isPublic, PUBLIC_POST_FILTER } from './post-visibility';
import { Like } from './schemas/like.schema';
import { Post, PostDocument, PostImage, PostStatus } from './schemas/post.schema';

type LeanPost = Omit<Post, 'images'> & { images: PostImage[]; excerpt?: string };

/** Summary projection: everything except the full content, plus a server-side excerpt. */
const SUMMARY_PROJECTION = {
  title: 1,
  author: 1,
  status: 1,
  tags: 1,
  images: 1,
  likeCount: 1,
  commentCount: 1,
  isHidden: 1,
  publishedAt: 1,
  createdAt: 1,
  updatedAt: 1,
  excerpt: { $substrCP: ['$content', 0, EXCERPT_LENGTH] },
};

const PUBLIC_SORTS: Record<Exclude<PostSort, PostSort.POPULAR>, Record<string, SortOrder>> = {
  [PostSort.NEWEST]: { publishedAt: -1, _id: -1 },
  [PostSort.OLDEST]: { publishedAt: 1, _id: 1 },
  [PostSort.MOST_LIKED]: { likeCount: -1, publishedAt: -1, _id: -1 },
  [PostSort.MOST_COMMENTED]: { commentCount: -1, publishedAt: -1, _id: -1 },
};

const MY_SORTS: Record<MyPostsSort, Record<string, SortOrder>> = {
  [MyPostsSort.NEWEST]: { createdAt: -1, _id: -1 },
  [MyPostsSort.OLDEST]: { createdAt: 1, _id: 1 },
  [MyPostsSort.RECENTLY_UPDATED]: { updatedAt: -1, _id: -1 },
};

function toImageDto(img: PostImage): PostImageDto {
  return {
    id: img._id.toString(),
    url: img.url,
    mimeType: img.mimeType,
    size: img.size,
    uploadedAt: img.uploadedAt,
  };
}

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(Post.name) private readonly posts: Model<Post>,
    @InjectModel(Comment.name) private readonly comments: Model<Comment>,
    @InjectModel(Like.name) private readonly likeDocs: Model<Like>,
    @InjectModel(Report.name) private readonly reports: Model<Report>,
    @InjectConnection() private readonly connection: Connection,
    private readonly media: MediaService,
    private readonly users: UserDirectoryService,
    private readonly likes: LikesService,
    private readonly itineraries: ItinerariesService,
  ) {}

  // ---------------------------------------------------------------- create / read

  /** BLG-01 */
  async create(user: AuthUser, dto: CreatePostDto): Promise<PostDetailDto> {
    const status = dto.status ?? PostStatus.DRAFT;
    const post = await this.posts.create({
      title: dto.title,
      content: dto.content,
      tags: dto.tags ?? [],
      status,
      author: user.id,
      publishedAt: status === PostStatus.PUBLISHED ? new Date() : null,
    });
    return this.toDetail(post.toObject(), true, user);
  }

  /**
   * BLG-02, BLG-09: public list with search, tag/author filters and sorting.
   * `viewer` (optional) only adds likedByMe to each item.
   */
  async listPublic(query: ListPostsQueryDto, viewer?: AuthUser): Promise<Paginated<PostSummaryDto>> {
    const filter: QueryFilter<Post> = { ...PUBLIC_POST_FILTER };
    if (query.tag) filter.tags = query.tag;
    if (query.author) filter.author = new Types.ObjectId(query.author);
    if (query.q) {
      // BLG-09: partial, case-insensitive match on title, tags, content or author name.
      const matcher = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const authorIds = await this.users.findIdsByName(matcher);
      filter.$or = [{ title: matcher }, { tags: matcher }, { content: matcher }, ...(authorIds.length ? [{ author: { $in: authorIds } }] : [])];
    }

    const sortKey = query.sort ?? (query.q ? PostSort.POPULAR : PostSort.NEWEST);
    if (sortKey === PostSort.POPULAR) return this.findPopularSummaries(filter, query, viewer);
    return this.findSummaries(filter, PUBLIC_SORTS[sortKey], query, false, viewer);
  }

  /** Orders by likes + comments (computed), newest first as the tie-breaker. */
  private async findPopularSummaries(
    filter: QueryFilter<Post>,
    query: PaginationQueryDto,
    viewer?: AuthUser,
  ): Promise<Paginated<PostSummaryDto>> {
    const [docs, total] = await Promise.all([
      this.posts.aggregate<LeanPost>([
        { $match: filter },
        { $addFields: { interactionScore: { $add: ['$likeCount', '$commentCount'] } } },
        { $sort: { interactionScore: -1, publishedAt: -1, _id: -1 } },
        { $skip: skipFor(query) },
        { $limit: query.limit },
        { $project: SUMMARY_PROJECTION },
      ]),
      this.posts.countDocuments(filter),
    ]);
    const [authors, liked] = await Promise.all([this.authorsFor(docs), this.likedFor(docs, viewer)]);
    const data = docs.map((doc) => ({
      ...this.baseFields(doc, authors, false, liked),
      excerpt: doc.excerpt ?? '',
    }));
    return toPaginated(data, total, query);
  }

  /** BLG-08: published posts with one tag (tag already normalized and validated). */
  listByTag(
    tag: string,
    query: SortedPostsQueryDto,
    viewer?: AuthUser,
  ): Promise<Paginated<PostSummaryDto>> {
    return this.listPublic({ ...query, tag, q: undefined, author: undefined }, viewer);
  }

  /** BLG-03: the caller's own posts, drafts included. */
  listMine(user: AuthUser, query: MyPostsQueryDto): Promise<Paginated<PostSummaryDto>> {
    const filter: QueryFilter<Post> = { author: user.id };
    if (query.status) filter.status = query.status;
    return this.findSummaries(filter, MY_SORTS[query.sort ?? MyPostsSort.NEWEST], query, true, user);
  }

  /**
   * BLG-02: one post. Visible to everyone if published and not hidden; otherwise
   * only to its author. Everyone else gets 404, so a draft's existence never leaks.
   */
  async findOne(id: Types.ObjectId, viewer?: AuthUser): Promise<PostDetailDto> {
    const post = await this.posts.findById(id).lean<LeanPost>();
    const isAuthor = !!post && !!viewer && post.author.equals(viewer.id);
    if (!post || (!isPublic(post) && !isAuthor)) {
      throw new NotFoundException('Post not found');
    }
    return this.toDetail(post, isAuthor, viewer);
  }

  /** BLG-12: public author profile + their visible published posts. */
  async authorProfile(
    authorId: Types.ObjectId,
    query: SortedPostsQueryDto,
    viewer?: AuthUser,
  ): Promise<AuthorProfileDto> {
    const [user, page, itineraries] = await Promise.all([
      this.users.findOne(authorId),
      this.listPublic({ ...query, author: authorId.toString(), q: undefined, tag: undefined }, viewer),
      this.itineraries.findPublicByAuthor(authorId),
    ]);
    if (!user) throw new NotFoundException('Author not found');
    return {
      author: toPublicAuthor(user),
      itineraries: itineraries.map((i) => ({ id: i._id.toString(), title: i.title, startDate: i.startDate })),
      publishedPostCount: page.total,
      ...page,
    };
  }

  /** Popular tags (most used first) across visible published posts. */
  async listTags(query: PaginationQueryDto): Promise<Paginated<TagCountDto>> {
    const [result] = await this.posts.aggregate<{ data: TagCountDto[]; total: { n: number }[] }>([
      { $match: PUBLIC_POST_FILTER },
      { $unwind: '$tags' },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      {
        $facet: {
          data: [
            { $skip: skipFor(query) },
            { $limit: query.limit },
            { $project: { _id: 0, tag: '$_id', count: 1 } },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ]);
    return toPaginated(result.data, result.total[0]?.n ?? 0, query);
  }

  // ---------------------------------------------------------------- update / delete

  /** BLG-04, BLG-08: author edits title, content, status or tags (tags are replaced). */
  async update(id: Types.ObjectId, user: AuthUser, dto: UpdatePostDto): Promise<PostDetailDto> {
    const set: Partial<Post> = {};
    if (dto.title !== undefined) set.title = dto.title;
    if (dto.content !== undefined) set.content = dto.content;
    if (dto.tags !== undefined) set.tags = dto.tags;
    if (dto.status !== undefined) set.status = dto.status;
    if (!Object.keys(set).length) {
      throw new BadRequestException('Send at least one of: title, content, status, tags');
    }

    const post = await this.loadForAuthor(id, user);
    // publishedAt = first time published; never cleared when unpublishing.
    if (dto.status === PostStatus.PUBLISHED && !post.publishedAt) set.publishedAt = new Date();

    // Conditions repeated in the update itself so a post hidden/deleted in the meantime isn't changed.
    const updated = await this.posts
      .findOneAndUpdate({ _id: id, author: user.id, isHidden: false }, { $set: set }, { returnDocument: 'after' })
      .lean<LeanPost>();
    if (!updated) throw new NotFoundException('Post not found');
    return this.toDetail(updated, true, user);
  }

  /**
   * BLG-04: author deletes the post. Database deletes run in one transaction so
   * the post and its children disappear together; files are removed afterwards
   * (a file system can't take part in a database transaction).
   */
  async remove(id: Types.ObjectId, user: AuthUser): Promise<void> {
    // Deleting is allowed even if an admin hid the post (only editing is blocked).
    const post = await this.loadForAuthor(id, user, { allowHidden: true });

    const filenames = await runInTransaction(this.connection, async (session) => {
      const files = await this.deletePostTree(post._id, session);
      if (!files) throw new NotFoundException('Post not found');
      // Pending reports on the post are closed automatically (GEN-09).
      await closePendingReports(
        this.reports,
        ReportTargetType.POST,
        [post._id],
        { status: ReportStatus.CLOSED, closeReason: ReportCloseReason.CONTENT_DELETED_BY_AUTHOR },
        session,
      );
      return files;
    });
    await this.media.deleteImages(filenames);
  }

  /**
   * Deletes a post and everything that belongs to it, inside `session`:
   * its comments, its likes, and closes pending reports on its comments
   * (closeReason parent_post_deleted). Reports on the POST itself are closed by
   * the caller, because author deletion (closed) and admin deletion
   * (action_taken) close them differently.
   * Used by author deletion (BLG-04) and ModerationService (GEN-10).
   *
   * Returns the image filenames to delete AFTER the transaction commits
   * (files can't be part of a DB transaction), or null if the post doesn't exist.
   */
  async deletePostTree(postId: Types.ObjectId, session: ClientSession): Promise<string[] | null> {
    const post = await this.posts.findOneAndDelete({ _id: postId }, { session }).lean<LeanPost>();
    if (!post) return null;
    const commentIds = (
      await this.comments.find({ post: postId }, { _id: 1 }).session(session).lean<{ _id: Types.ObjectId }[]>()
    ).map((c) => c._id);
    await this.comments.deleteMany({ post: postId }, { session });
    await this.likeDocs.deleteMany({ post: postId }, { session });
    await closePendingReports(
      this.reports,
      ReportTargetType.COMMENT,
      commentIds,
      { status: ReportStatus.CLOSED, closeReason: ReportCloseReason.PARENT_POST_DELETED },
      session,
    );
    return (post.images ?? []).map((img) => img.filename);
  }

  /** BLG-13: author attaches one of their own itineraries, or detaches (null). */
  async setItinerary(id: Types.ObjectId, user: AuthUser, dto: AttachItineraryDto): Promise<PostDetailDto> {
    await this.loadForAuthor(id, user);
    const itineraryId = dto.itineraryId ? new Types.ObjectId(dto.itineraryId) : null;
    if (itineraryId && !(await this.itineraries.isOwnedBy(itineraryId, user.id.toString()))) {
      // Same answer for missing and someone else's, so itinerary ids don't leak.
      throw new NotFoundException('Itinerary not found');
    }
    const updated = await this.posts
      .findOneAndUpdate(
        { _id: id, author: user.id, isHidden: false },
        { $set: { itineraryId } },
        { returnDocument: 'after' },
      )
      .lean<LeanPost>();
    if (!updated) throw new NotFoundException('Post not found');
    return this.toDetail(updated, true, user);
  }

  // ---------------------------------------------------------------- images (BLG-10, GEN-08)

  async addImages(
    id: Types.ObjectId,
    user: AuthUser,
    files: Express.Multer.File[] | undefined,
  ): Promise<PostDetailDto> {
    const post = await this.loadForAuthor(id, user);
    const remaining = IMAGES_PER_POST_MAX - post.images.length;
    if (files?.length && files.length > remaining) {
      throw new BadRequestException(
        `A post can have at most ${IMAGES_PER_POST_MAX} images. This post has ${post.images.length}, so you can add ${remaining} more.`,
      );
    }

    // 400 / 413 / 415 on bad files. The author owns the media_assets records.
    const saved = await this.media.saveImages(files, user.id);
    // The post embeds the image itself; the asset id stays in media_assets only.
    const stored = saved.map(({ id: _assetId, ...image }) => image);

    // Atomic cap: only push if element number (MAX - k) doesn't exist, i.e. the post
    // still has room for all k images. Two parallel uploads can't exceed the limit.
    const updated = await this.posts
      .findOneAndUpdate(
        {
          _id: id,
          author: user.id,
          isHidden: false,
          [`images.${IMAGES_PER_POST_MAX - stored.length}`]: { $exists: false },
        },
        { $push: { images: { $each: stored } } },
        { returnDocument: 'after' },
      )
      .lean<LeanPost>();

    if (!updated) {
      await this.media.deleteImages(stored.map((s) => s.filename));
      throw new ConflictException(
        `The post changed while uploading (image limit ${IMAGES_PER_POST_MAX} reached, or it was hidden/deleted). Nothing was added.`,
      );
    }
    return this.toDetail(updated, true, user);
  }

  async removeImage(id: Types.ObjectId, imageId: Types.ObjectId, user: AuthUser): Promise<void> {
    await this.loadForAuthor(id, user);
    // Pull atomically and get back the removed image (old document, only that element).
    const before = await this.posts
      .findOneAndUpdate(
        { _id: id, author: user.id, isHidden: false, 'images._id': imageId },
        { $pull: { images: { _id: imageId } } },
        { returnDocument: 'before', projection: { images: { $elemMatch: { _id: imageId } } } },
      )
      .lean<LeanPost>();
    if (!before?.images?.length) throw new NotFoundException('Image not found on this post');
    await this.media.deleteImage(before.images[0].filename);
  }

  // ---------------------------------------------------------------- helpers

  /**
   * Loads a post for a write by its author.
   *  - missing post                       -> 404
   *  - someone else's PUBLIC post         -> 403 (it's visible anyway, so no leak)
   *  - someone else's draft/hidden post   -> 404 (don't reveal it exists)
   *  - own post hidden by an admin        -> 403 (can't be edited), unless allowHidden
   */
  private async loadForAuthor(
    id: Types.ObjectId,
    user: AuthUser,
    { allowHidden = false } = {},
  ): Promise<PostDocument> {
    const post = await this.posts.findById(id);
    if (!post) throw new NotFoundException('Post not found');
    if (!post.author.equals(user.id)) {
      if (isPublic(post)) throw new ForbiddenException('Only the author can modify this post');
      throw new NotFoundException('Post not found');
    }
    if (post.isHidden && !allowHidden) {
      throw new ForbiddenException('This post was hidden by a moderator and can no longer be edited');
    }
    return post;
  }

  private async findSummaries(
    filter: QueryFilter<Post>,
    sort: Record<string, SortOrder | { $meta: string }>,
    query: PaginationQueryDto,
    includeHiddenFlag: boolean,
    viewer?: AuthUser,
  ): Promise<Paginated<PostSummaryDto>> {
    const [docs, total] = await Promise.all([
      this.posts
        .find(filter, SUMMARY_PROJECTION)
        .sort(sort as Record<string, SortOrder>)
        .skip(skipFor(query))
        .limit(query.limit)
        .lean<LeanPost[]>(),
      this.posts.countDocuments(filter),
    ]);
    // Authors and likes are each fetched with ONE query for the whole page.
    const [authors, liked] = await Promise.all([
      this.authorsFor(docs),
      this.likedFor(docs, viewer),
    ]);
    const data = docs.map((doc) => ({
      ...this.baseFields(doc, authors, includeHiddenFlag, liked),
      excerpt: doc.excerpt ?? '',
    }));
    return toPaginated(data, total, query);
  }

  private async toDetail(post: LeanPost, isAuthor: boolean, viewer?: AuthUser): Promise<PostDetailDto> {
    const [authors, liked] = await Promise.all([
      this.authorsFor([post]),
      this.likedFor([post], viewer),
    ]);
    const itinerary = post.itineraryId
      ? (await this.itineraries.findReadableSummaries([post.itineraryId], viewer?.id?.toString())).get(
          post.itineraryId.toString(),
        )
      : undefined;
    return {
      ...this.baseFields(post, authors, isAuthor, liked),
      content: post.content,
      ...(itinerary ? { itinerary } : {}),
    };
  }

  /** Guests: undefined (likedByMe omitted). Logged in: ids of the given posts they liked. */
  private async likedFor(posts: LeanPost[], viewer?: AuthUser): Promise<Set<string> | undefined> {
    if (!viewer) return undefined;
    return this.likes.likedPostIds(
      viewer.id,
      posts.map((p) => p._id),
    );
  }

  private async authorsFor(posts: LeanPost[]): Promise<Map<string, PublicAuthorDto>> {
    const users = await this.users.findMany(posts.map((p) => p.author));
    return new Map([...users].map(([id, u]) => [id, toPublicAuthor(u)]));
  }

  private baseFields(
    post: LeanPost,
    authors: Map<string, PublicAuthorDto>,
    showHidden: boolean,
    liked?: Set<string>,
  ) {
    return {
      id: post._id.toString(),
      title: post.title,
      author: authors.get(post.author.toString()) ?? unknownAuthor(post.author),
      status: post.status,
      tags: post.tags,
      images: (post.images ?? []).map(toImageDto),
      likeCount: post.likeCount,
      commentCount: post.commentCount,
      ...(liked ? { likedByMe: liked.has(post._id.toString()) } : {}),
      ...(showHidden ? { isHidden: post.isHidden } : {}),
      publishedAt: post.publishedAt,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
    };
  }
}
