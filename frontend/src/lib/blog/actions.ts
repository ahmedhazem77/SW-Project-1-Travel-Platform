"use server";

import { updateTag } from "next/cache";
import { blogCacheTags } from "./api.server";
import { isObjectId } from "./rules";

/**
 * After an author creates, edits or deletes a post (or its images), expire
 * the cached post page, the author page and the tag list, so the author sees
 * the change at once instead of after the 60-second refresh. It only clears
 * caches: the change itself was already made, and checked, by the backend.
 */
export async function refreshPostCaches(postId: string, authorId: string): Promise<void> {
  if (isObjectId(postId)) updateTag(blogCacheTags.post(postId));
  if (isObjectId(authorId)) updateTag(blogCacheTags.author(authorId));
  updateTag(blogCacheTags.tags);
}
