/**
 * Mirrors of the backend's blog limits (backend/src/blog/blog.constants.ts and
 * list-posts-query.dto.ts). The backend stays the source of truth; these only
 * decide whether a value is worth sending at all.
 */

export const TAG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const TAG_MIN = 2;
export const TAG_MAX = 30;
export const SEARCH_MAX = 100;
/** Comment length, as in the backend's CommentContentDto (1 to 500 after trimming). */
export const COMMENT_MAX = 500;
/** Post limits, as in blog.constants.ts (lengths after trimming). */
export const TITLE_MIN = 3;
export const TITLE_MAX = 150;
export const CONTENT_MAX = 20_000;
export const TAGS_MAX = 5;
export const IMAGES_PER_POST_MAX = 5;
export const MY_POST_SORTS = ["newest", "oldest", "recently_updated"] as const;
export type MyPostSort = (typeof MY_POST_SORTS)[number];

const OBJECT_ID = /^[a-f0-9]{24}$/i;

export function isObjectId(value: string): boolean {
  return OBJECT_ID.test(value);
}

export function isValidTag(value: string): boolean {
  return value.length >= TAG_MIN && value.length <= TAG_MAX && TAG_PATTERN.test(value);
}

/** Same normalisation as the backend: trim, lowercase. */
export function normalizeTag(value: string): string {
  return value.trim().toLowerCase();
}

/** Tag from a route segment. A malformed escape such as "%E0" yields an invalid tag, not a crash. */
export function tagFromParam(param: string): string {
  try {
    return normalizeTag(decodeURIComponent(param));
  } catch {
    return "";
  }
}

export const LIST_SORTS = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "most_liked", label: "Most liked" },
  { value: "most_commented", label: "Most commented" },
] as const;

export type ListSort = (typeof LIST_SORTS)[number]["value"];

export function isListSort(value: string | undefined): value is ListSort {
  return LIST_SORTS.some((sort) => sort.value === value);
}
