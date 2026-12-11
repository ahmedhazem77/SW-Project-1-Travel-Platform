"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ImageUploader, uploadErrorMessage } from "@/components/media/image-uploader";
import { ApiError, apiFetch } from "@/lib/api";
import { PostItineraryPicker } from "./post-itinerary-picker";
import { refreshPostCaches } from "@/lib/blog/actions";
import { blogRoutes } from "@/lib/blog/routes";
import {
  CONTENT_MAX,
  IMAGES_PER_POST_MAX,
  isValidTag,
  normalizeTag,
  TAG_MAX,
  TAGS_MAX,
  TITLE_MAX,
  TITLE_MIN,
} from "@/lib/blog/rules";
import type { PostDetail, PostStatus } from "@/lib/blog/types";
import { currentPath, forgetViewer, loginHref, useViewer } from "@/lib/session/viewer";
import { EmptyState, ErrorState } from "./states";

type Load =
  | { state: "loading" }
  | { state: "ready"; post: PostDetail | null }
  | { state: "missing" }
  | { state: "error"; message: string };

/**
 * BLG-01, BLG-04, BLG-08, BLG-10: write a new post, or edit / delete your
 * own post and its images. Without postId it creates a post; the images can
 * be added right after the first save.
 */
export function PostEditor({ postId, justCreated = false }: { postId?: string; justCreated?: boolean }) {
  const session = useViewer();
  const [load, setLoad] = useState<Load>(postId ? { state: "loading" } : { state: "ready", post: null });

  useEffect(() => {
    if (!postId || session.status !== "user") return;
    let active = true;
    apiFetch<PostDetail>(`/posts/${postId}`)
      .then((post) => active && setLoad({ state: "ready", post }))
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
          setLoad({ state: "missing" });
        } else {
          setLoad({ state: "error", message: friendlyError(error) });
        }
      });
    return () => {
      active = false;
    };
  }, [postId, session.status]);

  if (session.status === "loading" || load.state === "loading") return <EditorSkeleton />;
  if (session.status === "guest") {
    return (
      <EmptyState title="Log in to write posts">
        <Link href={loginHref(currentPath())} className="font-medium text-primary hover:underline">
          Log in
        </Link>{" "}
        and you will come back to this page.
      </EmptyState>
    );
  }
  if (session.viewer.role !== "traveler") {
    return <EmptyState title="Only traveller accounts can write blog posts" />;
  }
  if (load.state === "missing") {
    return (
      <EmptyState title="Post not found">
        It may have been deleted.{" "}
        <Link href={blogRoutes.mine} className="text-primary hover:underline">
          Back to my posts
        </Link>
      </EmptyState>
    );
  }
  if (load.state === "error") {
    return <ErrorState title="The post could not be loaded.">{load.message}</ErrorState>;
  }
  if (load.post && load.post.author.id !== session.viewer.id) {
    return (
      <ErrorState title="You can only edit your own posts.">
        <Link href={blogRoutes.post(load.post.id)} className="underline">
          View the post instead
        </Link>
      </ErrorState>
    );
  }

  return (
    <EditorForm
      key={load.post?.id ?? "new"}
      initial={load.post}
      authorId={session.viewer.id}
      justCreated={justCreated}
    />
  );
}

function EditorForm({
  initial,
  authorId,
  justCreated,
}: {
  initial: PostDetail | null;
  authorId: string;
  justCreated: boolean;
}) {
  const router = useRouter();
  const [post, setPost] = useState<PostDetail | null>(initial);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [status, setStatus] = useState<PostStatus>(initial?.status ?? "draft");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  const [staged, setStaged] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(
    justCreated ? "Post saved. You can add images below." : null,
  );

  const hidden = post?.isHidden === true;

  function addTag(raw: string): string[] | null {
    const tag = normalizeTag(raw.replace(/^#/, ""));
    if (!tag) return tags;
    if (!isValidTag(tag)) {
      setTagError(`"${tag}": use 2–${TAG_MAX} characters, a–z and 0–9, with single hyphens between words.`);
      return null;
    }
    if (tags.includes(tag)) {
      setTagInput("");
      return tags;
    }
    if (tags.length >= TAGS_MAX) {
      setTagError(`A post can have at most ${TAGS_MAX} tags.`);
      return null;
    }
    const next = [...tags, tag];
    setTags(next);
    setTagInput("");
    setTagError(null);
    return next;
  }

  function onTagKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTag(tagInput);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(null);
    // A tag still in the box counts too.
    const finalTags = tagInput.trim() ? addTag(tagInput) : tags;
    if (!finalTags) return;
    const t = title.trim();
    if (t.length < TITLE_MIN) {
      setError(`The title needs at least ${TITLE_MIN} characters.`);
      return;
    }
    if (!content.trim()) {
      setError("Write some content first.");
      return;
    }
    setSaving(true);
    setError(null);
    const body = JSON.stringify({ title: t, content: content.trim(), status, tags: finalTags });
    try {
      if (post) {
        const updated = await apiFetch<PostDetail>(`/posts/${post.id}`, { method: "PATCH", body });
        setPost(updated);
        await refreshQuietly(updated.id, authorId);
        setSaved(updated.status === "published" ? "Saved and published." : "Saved as a draft.");
      } else {
        const created = await apiFetch<PostDetail>("/posts", { method: "POST", body });
        let withImages = created;
        if (staged.length) {
          const form = new FormData();
          for (const file of staged) form.append("images", file);
          try {
            withImages = await apiFetch<PostDetail>(`/posts/${created.id}/images`, { method: "POST", body: form });
          } catch (caught) {
            setPost(created);
            setStaged([]);
            setError(`The post was saved, but the images were not uploaded: ${uploadErrorMessage(caught)} Add them below.`);
            await refreshQuietly(created.id, authorId);
            return;
          }
        }
        await refreshQuietly(withImages.id, authorId);
        router.replace(`${blogRoutes.edit(withImages.id)}?created=1`);
      }
    } catch (caught) {
      setError(friendlyError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function upload(files: File[]) {
    if (!post) return;
    const form = new FormData();
    for (const file of files) form.append("images", file);
    const updated = await apiFetch<PostDetail>(`/posts/${post.id}/images`, { method: "POST", body: form });
    setPost(updated);
    await refreshQuietly(post.id, authorId);
  }

  async function removeImage(imageId: string) {
    if (!post) return;
    await apiFetch(`/posts/${post.id}/images/${imageId}`, { method: "DELETE" });
    setPost({ ...post, images: post.images.filter((image) => image.id !== imageId) });
    await refreshQuietly(post.id, authorId);
  }

  async function deletePost() {
    if (!post) return;
    await apiFetch(`/posts/${post.id}`, { method: "DELETE" });
    await refreshQuietly(post.id, authorId);
    router.push(blogRoutes.mine);
  }

  return (
    <div className="grid gap-8">
      {hidden && (
        <ErrorState title="A moderator hid this post.">
          It is no longer public and can no longer be edited. You can still delete it.
        </ErrorState>
      )}

      <form onSubmit={submit} className="grid gap-5">
        <fieldset className="grid gap-5" disabled={saving || hidden}>
          <div className="grid gap-1.5">
            <Label htmlFor="post-title">Title</Label>
            <Input
              id="post-title"
              value={title}
              required
              minLength={TITLE_MIN}
              maxLength={TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
            />
            <p className="text-right text-xs text-muted-foreground">
              {title.length}/{TITLE_MAX}
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="post-content">Content</Label>
            <Textarea
              id="post-content"
              value={content}
              required
              rows={14}
              maxLength={CONTENT_MAX}
              onChange={(e) => setContent(e.target.value)}
            />
            <p className="text-right text-xs text-muted-foreground">
              {content.length.toLocaleString("en-GB")}/{CONTENT_MAX.toLocaleString("en-GB")}
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="post-tags">Tags</Label>
            {tags.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="Selected tags">
                {tags.map((tag) => (
                  <li
                    key={tag}
                    className="flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-sm"
                  >
                    #{tag}
                    <button
                      type="button"
                      className="rounded-full p-0.5 hover:bg-muted"
                      aria-label={`Remove tag ${tag}`}
                      onClick={() => setTags(tags.filter((t) => t !== tag))}
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Input
                id="post-tags"
                value={tagInput}
                maxLength={TAG_MAX + 1}
                placeholder={tags.length >= TAGS_MAX ? "Tag limit reached" : "e.g. budget-travel"}
                disabled={tags.length >= TAGS_MAX}
                aria-describedby="post-tags-help"
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={onTagKey}
              />
              <Button
                type="button"
                variant="outline"
                disabled={tags.length >= TAGS_MAX || !tagInput.trim()}
                onClick={() => addTag(tagInput)}
              >
                Add tag
              </Button>
            </div>
            <p id="post-tags-help" className="text-xs text-muted-foreground">
              Up to {TAGS_MAX} tags. Lowercase letters and numbers, words joined by single hyphens.
            </p>
            {tagError && (
              <p role="alert" className="text-sm text-red-700">
                {tagError}
              </p>
            )}
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Visibility</legend>
            {(
              [
                ["draft", "Draft", "Only you can see it."],
                ["published", "Published", "Everyone can read it on the blog."],
              ] as const
            ).map(([value, label, help]) => (
              <label key={value} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="status"
                  value={value}
                  checked={status === value}
                  onChange={() => setStatus(value)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="font-medium">{label}</span>{" "}
                  <span className="text-muted-foreground">· {help}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </fieldset>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            {saved}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={saving || hidden}>
            {saving ? "Saving…" : post ? "Save changes" : "Create post"}
          </Button>
          {post?.status === "published" && !hidden && (
            <Link href={blogRoutes.post(post.id)} className={buttonVariants({ variant: "outline" })}>
              View post
            </Link>
          )}
          <Link href={blogRoutes.mine} className={buttonVariants({ variant: "ghost" })}>
            My posts
          </Link>
        </div>
      </form>

      {!post && (
        <section aria-labelledby="images-heading" className="grid gap-3">
          <h2 id="images-heading" className="text-lg font-semibold">
            Images ({staged.length}/{IMAGES_PER_POST_MAX})
          </h2>
          {staged.length > 0 && (
            <ul className="grid gap-2" aria-label="Images to upload">
              {staged.map((file, index) => (
                <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  <span className="min-w-0 break-all">{file.name}</span>
                  <button
                    type="button"
                    className="rounded-full p-1 hover:bg-muted"
                    aria-label={`Remove ${file.name}`}
                    disabled={saving}
                    onClick={() => setStaged(staged.filter((_, i) => i !== index))}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <ImageUploader
            remaining={IMAGES_PER_POST_MAX - staged.length}
            disabled={saving}
            onUpload={async (files) => setStaged((current) => [...current, ...files])}
          />
          <p className="text-xs text-muted-foreground">Images are uploaded when you create the post.</p>
        </section>
      )}

      {post && !hidden && <PostItineraryPicker postId={post.id} current={post.itinerary ?? null} />}

      {post && !hidden && (
        <section aria-labelledby="images-heading" className="grid gap-3">
          <h2 id="images-heading" className="text-lg font-semibold">
            Images ({post.images.length}/{IMAGES_PER_POST_MAX})
          </h2>
          {post.images.length > 0 && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {post.images.map((image, index) => (
                <li key={image.id} className="grid gap-2">
                  <div className="relative aspect-video overflow-hidden rounded-lg border border-border bg-muted">
                    <Image
                      src={image.url}
                      alt={`Image ${index + 1} of ${post.images.length}`}
                      fill
                      unoptimized
                      sizes="(min-width: 640px) 33vw, 50vw"
                      className="object-cover"
                    />
                  </div>
                  <ConfirmButton
                    label="Remove"
                    title="Remove this image?"
                    description="The image is deleted from the post. This cannot be undone."
                    confirmLabel="Remove image"
                    onConfirm={() => removeImage(image.id)}
                  />
                </li>
              ))}
            </ul>
          )}
          <ImageUploader remaining={IMAGES_PER_POST_MAX - post.images.length} onUpload={upload} />
        </section>
      )}

      {post && (
        <section aria-labelledby="danger-heading" className="grid gap-2 border-t border-border pt-6">
          <h2 id="danger-heading" className="text-lg font-semibold">
            Delete post
          </h2>
          <p className="text-sm text-muted-foreground">
            Deletes the post with its images, comments and likes.
          </p>
          <ConfirmButton
            label="Delete post"
            title="Delete this post?"
            description="The post, its images, comments and likes are deleted. This cannot be undone."
            confirmLabel="Delete post"
            onConfirm={deletePost}
          />
        </section>
      )}
    </div>
  );
}

/** A destructive button that asks first, and shows the error if the action fails. */
function ConfirmButton({
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
}: {
  label: string;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      setOpen(false);
    } catch (caught) {
      setError(friendlyError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        setError(null);
      }}
    >
      <DialogTrigger render={<Button type="button" variant="destructive" size="sm" className="justify-self-start" />}>
        {label}
      </DialogTrigger>
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={busy} />}>Cancel</DialogClose>
          <Button type="button" variant="destructive" onClick={confirm} disabled={busy}>
            {busy ? "Working…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditorSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Loading the editor">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-9 w-1/2" />
    </div>
  );
}

function friendlyError(error: unknown): string {
  if (!(error instanceof ApiError)) return "Check your connection and try again.";
  switch (error.status) {
    case 400:
    case 409:
      return error.message;
    case 401:
      forgetViewer();
      return "Your session has ended. Please log in again.";
    case 403:
      return error.message || "You can only change your own posts.";
    case 404:
      return "This post no longer exists.";
    default:
      return "The server had a problem. Please try again in a moment.";
  }
}

/** The change is already saved; a failed cache refresh only delays it on the public page. */
async function refreshQuietly(postId: string, authorId: string): Promise<void> {
  try {
    await refreshPostCaches(postId, authorId);
  } catch {
    // The cached page refreshes by itself within 60 seconds.
  }
}
