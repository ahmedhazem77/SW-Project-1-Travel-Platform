import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model } from 'mongoose';
import { Types } from 'mongoose';
import type { AuthUser } from '../common/auth-placeholders';
import { isDuplicateKeyError, runInTransaction } from '../common/transaction';
import { UserDirectoryService } from '../common/user-directory';
import { LikeStatusDto } from './dto/like-status.dto';
import { PUBLIC_POST_FILTER } from './post-visibility';
import { Like } from './schemas/like.schema';
import { Post } from './schemas/post.schema';

@Injectable()
export class LikesService {
  constructor(
    @InjectModel(Like.name) private readonly likes: Model<Like>,
    @InjectModel(Post.name) private readonly posts: Model<Post>,
    @InjectConnection() private readonly connection: Connection,
    private readonly users: UserDirectoryService,
  ) {}

  /**
   * BLG-06: like a visible published post.
   * Insert Like + $inc likeCount in one transaction, so the counter can't drift.
   * The unique {post, user} index rejects a second like with a duplicate-key error -> 409.
   */
  async like(postId: Types.ObjectId, user: AuthUser): Promise<LikeStatusDto> {
    try {
      return await runInTransaction(this.connection, async (session) => {
        await this.ensureVisible(postId, session);
        await this.likes.create([{ post: postId, user: user.id }], { session });
        return { liked: true, likeCount: await this.bump(postId, +1, session) };
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) throw new ConflictException('You already liked this post');
      throw err;
    }
  }

  /** BLG-06: remove the caller's like. 404 if they hadn't liked it. */
  unlike(postId: Types.ObjectId, user: AuthUser): Promise<LikeStatusDto> {
    return runInTransaction(this.connection, async (session) => {
      await this.ensureVisible(postId, session);
      const { deletedCount } = await this.likes.deleteOne({ post: postId, user: user.id }, { session });
      if (!deletedCount) throw new NotFoundException('You have not liked this post');
      return { liked: false, likeCount: await this.bump(postId, -1, session) };
    });
  }

  /**
   * Which of these posts has the user liked? ONE query for a whole page of posts
   * (served by the unique {post, user} index), returned as a Set of post id strings.
   */
  async likedPostIds(userId: Types.ObjectId, postIds: Types.ObjectId[]): Promise<Set<string>> {
    if (!postIds.length) return new Set();
    const rows = await this.likes
      .find({ user: userId, post: { $in: postIds } }, { post: 1, _id: 0 })
      .lean();
    return new Set(rows.map((r) => r.post.toString()));
  }

  /** Same 404 as GET /posts/:id for missing, draft or hidden posts (no existence leak). */
  private async ensureVisible(postId: Types.ObjectId, session: ClientSession): Promise<void> {
    const post = await this.posts.findOne({ _id: postId, ...PUBLIC_POST_FILTER }, { author: 1 }).session(session).lean();
    if (!post || await this.users.isDeactivated(post.author)) throw new NotFoundException('Post not found');
  }

  /** Atomic $inc (no read-modify-write); returns the new count. */
  private async bump(postId: Types.ObjectId, by: 1 | -1, session: ClientSession): Promise<number> {
    const post = await this.posts
      .findByIdAndUpdate(postId, { $inc: { likeCount: by } }, { returnDocument: 'after', session, projection: { likeCount: 1 } })
      .lean();
    return post!.likeCount;
  }
}
