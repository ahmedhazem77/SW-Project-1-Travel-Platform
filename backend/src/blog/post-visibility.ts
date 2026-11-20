import { Post, PostStatus } from './schemas/post.schema';

/**
 * The only filter that makes a post visible to the public. Used by every public
 * query (posts, likes, comments). Kept in its own file so services can share it
 * without importing each other.
 */
export const PUBLIC_POST_FILTER = { status: PostStatus.PUBLISHED, isHidden: false } as const;

export function isPublic(post: Pick<Post, 'status' | 'isHidden'>): boolean {
  return post.status === PostStatus.PUBLISHED && !post.isHidden;
}
