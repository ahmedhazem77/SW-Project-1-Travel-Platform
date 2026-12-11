"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ReportButton } from "@/components/reports/report-button";
import { ApiError, apiFetch } from "@/lib/api";
import { authorName, formatDate, plural } from "@/lib/blog/format";
import { blogRoutes } from "@/lib/blog/routes";
import { COMMENT_MAX } from "@/lib/blog/rules";
import type { Comment, Paginated } from "@/lib/blog/types";
import { currentPath, forgetViewer, loginHref, useViewer, type Viewer } from "@/lib/session/viewer";
import { AuthorAvatar } from "./author-avatar";
import { ErrorState } from "./states";

type Status = "loading" | "ready" | "error";

/**
 * Comments on a post, oldest first (BLG-05, BLG-07), loaded in the browser
 * so the cached post page stays the same for every reader (project PDF §9).
 * Logged-in travellers can comment, and edit or delete their own comments;
 * other people's comments can be reported (GEN-09).
 */
export function CommentsList({ postId }: { postId: string }) {
  const session = useViewer();
  const viewer = session.status === "user" ? session.viewer : null;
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
        setComments((current) => {
          if (nextPage === 1) return result.data;
          // A comment added in this visit may already be shown; skip duplicates.
          const seen = new Set(current.map((c) => c.id));
          return [...current, ...result.data.filter((c) => !seen.has(c.id))];
        });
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

  function added(comment: Comment) {
    setComments((current) => [...current, comment]);
    setTotal((n) => n + 1);
  }
  function replaced(comment: Comment) {
    setComments((current) => current.map((c) => (c.id === comment.id ? comment : c)));
  }
  function removed(id: string) {
    setComments((current) => current.filter((c) => c.id !== id));
    setTotal((n) => Math.max(0, n - 1));
  }

  return (
    <section aria-labelledby="comments-heading" className="grid gap-4">
      <h2 id="comments-heading" className="text-xl font-semibold">
        Comments{status !== "loading" || page > 0 ? ` (${total})` : ""}
      </h2>

      {firstLoad && <CommentsSkeleton />}

      {status === "ready" && total === 0 && (
        <p className="text-sm text-muted-foreground">No comments yet. Be the first to comment.</p>
      )}

      {comments.length > 0 && (
        <ol className="grid gap-3">
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              viewer={viewer}
              onSaved={replaced}
              onDeleted={removed}
            />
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
            : `Show more (${plural(Math.max(0, total - comments.length), "more comment")})`}
        </Button>
      )}

      {session.status === "guest" && (
        <p className="rounded-lg border border-border bg-card p-3 text-sm">
          <Link href={loginHref(currentPath())} className="font-medium text-primary hover:underline">
            Log in
          </Link>{" "}
          to join the conversation.
        </p>
      )}
      {viewer && viewer.role !== "traveler" && (
        <p className="text-sm text-muted-foreground">Only traveller accounts can comment.</p>
      )}
      {viewer?.role === "traveler" && <CommentForm postId={postId} onAdded={added} />}
    </section>
  );
}

function CommentItem({
  comment,
  viewer,
  onSaved,
  onDeleted,
}: {
  comment: Comment;
  viewer: Viewer | null;
  onSaved: (comment: Comment) => void;
  onDeleted: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const mine = viewer?.id === comment.author.id;

  return (
    <li className="flex gap-3 rounded-lg border border-border bg-card p-3">
      <AuthorAvatar author={comment.author} />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <Link href={blogRoutes.author(comment.author.id)} className="font-medium hover:underline">
            {authorName(comment.author.displayName)}
          </Link>
          <span className="text-muted-foreground">
            {" · "}
            <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
            {comment.editedAt && (
              <>
                {" · "}
                <span title={`Edited ${formatDate(comment.editedAt)}`}>edited</span>
              </>
            )}
          </span>
        </p>
        {editing ? (
          <EditForm
            comment={comment}
            onCancel={() => setEditing(false)}
            onSaved={(updated) => {
              onSaved(updated);
              setEditing(false);
            }}
          />
        ) : (
          <p className="mt-1 text-sm break-words whitespace-pre-wrap">{comment.content}</p>
        )}
        {!editing && (
          <div className="mt-1 flex flex-wrap gap-1">
            {mine ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                  Edit
                </Button>
                <DeleteCommentButton commentId={comment.id} onDeleted={onDeleted} />
              </>
            ) : (
              <ReportButton targetType="comment" targetId={comment.id} authorId={comment.author.id} />
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function ContentField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <Textarea
        id={id}
        value={value}
        maxLength={COMMENT_MAX}
        required
        rows={3}
        disabled={disabled}
        placeholder={label}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-right text-xs text-muted-foreground">
        {value.length}/{COMMENT_MAX}
      </p>
    </div>
  );
}

function CommentForm({ postId, onAdded }: { postId: string; onAdded: (c: Comment) => void }) {
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = content.trim();
    if (!text) {
      setError("Write something first.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const comment = await apiFetch<Comment>(`/posts/${postId}/comments`, {
        method: "POST",
        body: JSON.stringify({ content: text }),
      });
      onAdded(comment);
      setContent("");
    } catch (caught) {
      setError(friendlyError(caught));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-2">
      <ContentField
        id={`new-comment-${postId}`}
        label="Write a comment"
        value={content}
        onChange={setContent}
        disabled={sending}
      />
      {error && <FormError message={error} />}
      <Button type="submit" className="justify-self-start" disabled={sending}>
        {sending ? "Posting…" : "Post comment"}
      </Button>
    </form>
  );
}

function EditForm({
  comment,
  onCancel,
  onSaved,
}: {
  comment: Comment;
  onCancel: () => void;
  onSaved: (c: Comment) => void;
}) {
  const [content, setContent] = useState(comment.content);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = content.trim();
    if (!text) {
      setError("A comment cannot be empty. Delete it instead.");
      return;
    }
    if (text === comment.content) {
      onCancel();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await apiFetch<Comment>(`/comments/${comment.id}`, {
          method: "PATCH",
          body: JSON.stringify({ content: text }),
        }),
      );
    } catch (caught) {
      setError(friendlyError(caught));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-2 grid gap-2">
      <ContentField
        id={`edit-comment-${comment.id}`}
        label="Edit your comment"
        value={content}
        onChange={setContent}
        disabled={saving}
      />
      {error && <FormError message={error} />}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function DeleteCommentButton({
  commentId,
  onDeleted,
}: {
  commentId: string;
  onDeleted: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/comments/${commentId}`, { method: "DELETE" });
      setOpen(false);
      onDeleted(commentId);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) {
        // Already gone (deleted in another tab or by a moderator).
        setOpen(false);
        onDeleted(commentId);
        return;
      }
      setError(friendlyError(caught));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (deleting) return;
        setOpen(next);
        setError(null);
      }}
    >
      <DialogTrigger render={<Button variant="ghost" size="sm" className="text-red-700" />}>
        Delete
      </DialogTrigger>
      <DialogContent showCloseButton={!deleting}>
        <DialogHeader>
          <DialogTitle>Delete this comment?</DialogTitle>
          <DialogDescription>This cannot be undone.</DialogDescription>
        </DialogHeader>
        {error && <FormError message={error} />}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={deleting} />}>Keep it</DialogClose>
          <Button variant="destructive" onClick={confirm} disabled={deleting}>
            {deleting ? "Deleting…" : "Delete comment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FormError({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {message}
    </p>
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
    if (error.status === 401) {
      forgetViewer();
      return "Your session has ended. Please log in again.";
    }
    if (error.status === 403) return error.message;
    if (error.status === 404) return "This post or comment is no longer available.";
    if (error.status === 429) return "You are doing that too often. Please wait a moment.";
    if (error.status >= 500) return "The server had a problem. Please try again in a moment.";
    return error.message;
  }
  return "Check your connection and try again.";
}
