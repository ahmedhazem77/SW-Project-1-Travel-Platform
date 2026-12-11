"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiFetch } from "@/lib/api";
import { authorName, formatDate, plural } from "@/lib/blog/format";
import { blogRoutes } from "@/lib/blog/routes";
import type { Comment, Paginated } from "@/lib/blog/types";
import { AuthorAvatar } from "./author-avatar";
import { ErrorState } from "./states";

type Status = "loading" | "ready" | "error";

/**
 * Comments on a post, oldest first (BLG-05), loaded in the browser so the
 * cached post page stays the same for every reader (project PDF §9: likes
 * and comments are client components). Read-only for now; writing comes
 * with the comment form.
 */
export function CommentsList({ postId }: { postId: string }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");

  const load = useCallback(
    async (nextPage: number) => {
      setStatus("loading");
      try {
        const result = await apiFetch<Paginated<Comment>>(
          `/posts/${postId}/comments?page=${nextPage}`,
        );
        setComments((current) => (nextPage === 1 ? result.data : [...current, ...result.data]));
        setTotal(result.total);
        setPage(result.page);
        setTotalPages(result.totalPages);
        setStatus("ready");
      } catch (caught) {
        setError(friendlyError(caught));
        setStatus("error");
      }
    },
    [postId],
  );

  useEffect(() => {
    // Initial fetch from the browser; setState happens after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(1);
  }, [load]);

  const firstLoad = status === "loading" && page === 0;

  return (
    <section aria-labelledby="comments-heading" className="grid gap-4">
      <h2 id="comments-heading" className="text-xl font-semibold">
        Comments{status !== "loading" || page > 0 ? ` (${total})` : ""}
      </h2>

      {firstLoad && <CommentsSkeleton />}

      {status === "ready" && total === 0 && (
        <p className="text-sm text-muted-foreground">No comments yet.</p>
      )}

      {comments.length > 0 && (
        <ol className="grid gap-3">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3 rounded-lg border border-border bg-card p-3">
              <AuthorAvatar author={comment.author} />
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <Link
                    href={blogRoutes.author(comment.author.id)}
                    className="font-medium hover:underline"
                  >
                    {authorName(comment.author.displayName)}
                  </Link>
                  <span className="text-muted-foreground">
                    {" · "}
                    <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
                    {comment.editedAt && " · edited"}
                  </span>
                </p>
                <p className="mt-1 text-sm break-words whitespace-pre-wrap">{comment.content}</p>
              </div>
            </li>
          ))}
        </ol>
      )}

      {status === "error" && (
        <ErrorState title="Comments could not be loaded.">
          <p>{error}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => load(Math.max(page, 0) + 1)}>
            Try again
          </Button>
        </ErrorState>
      )}

      {status !== "error" && page > 0 && page < totalPages && (
        <Button
          variant="outline"
          className="justify-self-start"
          disabled={status === "loading"}
          onClick={() => load(page + 1)}
        >
          {status === "loading"
            ? "Loading…"
            : `Show more (${plural(total - comments.length, "more comment")})`}
        </Button>
      )}
    </section>
  );
}

function CommentsSkeleton() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Loading comments">
      {[0, 1].map((index) => (
        <div key={index} className="flex gap-3 rounded-lg border border-border bg-card p-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function friendlyError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) return "This post is no longer available.";
    if (error.status >= 500) return "The server had a problem. Please try again in a moment.";
    return error.message;
  }
  return "Check your connection and try again.";
}
