import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import { isObjectId, isValidTag } from "./rules";
import type {
  AuthorProfile,
  Paginated,
  PostDetail,
  PostSummary,
  TagCount,
} from "./types";

/**
 * Server-side reads for the public blog pages. Every call here is anonymous
 * (no cookie), so the backend returns only published, visible content.
 *
 * Cached reads are the ISR part of the blog (project PDF §9): the published
 * post and the author page. Lists and search stay uncached (dynamic SSR).
 */

/** Published post: served from cache, refreshed in the background after 60 s. */
const POST_LIFE = { stale: 60, revalidate: 60, expire: 60 * 60 };
/** Author page: refreshed after 5 minutes. */
const AUTHOR_LIFE = { stale: 60, revalidate: 5 * 60, expire: 60 * 60 };
/** Popular tags change slowly. */
const TAGS_LIFE = { stale: 60, revalidate: 5 * 60, expire: 60 * 60 };

export const blogCacheTags = {
  post: (id: string) => `blog-post:${id}`,
  author: (id: string) => `blog-author:${id}`,
  tags: "blog-tags",
};

/** 404 and 400 (malformed id) both mean "nothing to show"; anything else is a real error. */
async function orNull<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      return null;
    }
    throw error;
  }
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export interface ListPostsParams {
  q?: string;
  tag?: string;
  author?: string;
  sort?: string;
  page?: number;
}

/** GET /posts (BLG-02, BLG-09). Uncached: search and filters change per request. */
export function listPosts(params: ListPostsParams): Promise<Paginated<PostSummary>> {
  return serverApiFetch<Paginated<PostSummary>>(`/posts${query({ ...params })}`);
}

/** GET /tags/:tag/posts (BLG-08). Returns null for a malformed tag. */
export function listPostsByTag(
  tag: string,
  params: { sort?: string; page?: number },
): Promise<Paginated<PostSummary> | null> {
  if (!isValidTag(tag)) return Promise.resolve(null);
  return orNull(
    serverApiFetch<Paginated<PostSummary>>(
      `/tags/${encodeURIComponent(tag)}/posts${query(params)}`,
    ),
  );
}

/** GET /posts/:id for anonymous readers (BLG-02). null when missing, a draft or hidden. */
export async function getPublishedPost(id: string): Promise<PostDetail | null> {
  "use cache";
  cacheLife(POST_LIFE);
  cacheTag(blogCacheTags.post(id));

  if (!isObjectId(id)) return null;
  const post = await orNull(serverApiFetch<PostDetail>(`/posts/${id}`));
  return post?.status === "published" ? post : null;
}

/** GET /authors/:id, one page of public itineraries (BLG-12). null for an unknown author. */
export async function getAuthorProfile(id: string, itineraryPage = 1): Promise<AuthorProfile | null> {
  "use cache";
  cacheLife(AUTHOR_LIFE);
  cacheTag(blogCacheTags.author(id));

  if (!isObjectId(id)) return null;
  const profile = await orNull(serverApiFetch<AuthorProfile>(`/authors/${id}${query({ itineraryPage: itineraryPage > 1 ? itineraryPage : undefined })}`));
  // The backend answers an unknown id with an empty profile instead of 404.
  if (!profile || (profile.author.displayName === null && profile.publishedPostCount === 0)) {
    return null;
  }
  return profile;
}

/** GET /tags, first page (most used first). */
export async function getPopularTags(): Promise<TagCount[]> {
  "use cache";
  cacheLife(TAGS_LIFE);
  cacheTag(blogCacheTags.tags);

  const page = await serverApiFetch<Paginated<TagCount>>("/tags");
  return page.data;
}
