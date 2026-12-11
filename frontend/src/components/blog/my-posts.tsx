"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Heart, ImageIcon, MessageCircle, PenLine } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDate, plural } from "@/lib/blog/format";
import { blogRoutes } from "@/lib/blog/routes";
import type { MyPostSort } from "@/lib/blog/rules";
import type { Paginated, PostStatus, PostSummary } from "@/lib/blog/types";
import { currentPath, forgetViewer, loginHref, useViewer } from "@/lib/session/viewer";
import { cn } from "@/lib/utils";
import { Pagination } from "./pagination";
import { EmptyState, ErrorState, PostListSkeleton } from "./states";

export type MyPostsFilters = { status?: PostStatus; sort: MyPostSort; page: number };

const STATUS_TABS: { status?: PostStatus; label: string }[] = [
  { label: "All" },
  { status: "draft", label: "Drafts" },
  { status: "published", label: "Published" },
];

const SORTS: { value: MyPostSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "recently_updated", label: "Recently updated" },
];

export function myPostsHref({ status, sort, page }: Partial<MyPostsFilters>): string {
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (sort && sort !== "newest") query.set("sort", sort);
  if (page && page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `${blogRoutes.mine}?${qs}` : blogRoutes.mine;
}

type Load =
  | { state: "loading" }
  | { state: "ready"; result: Paginated<PostSummary> }
  | { state: "error"; message: string };

/** BLG-03: the author's own posts, drafts included, with status filter and sort. */
export function MyPosts({ filters }: { filters: MyPostsFilters }) {
  const session = useViewer();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const { status, sort, page } = filters;

  useEffect(() => {
    if (session.status !== "user") return;
    let active = true;
    const query = new URLSearchParams({ sort, page: String(page) });
    if (status) query.set("status", status);
    apiFetch<Paginated<PostSummary>>(`/posts/mine?${query}`)
      .then((result) => active && setLoad({ state: "ready", result }))
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) forgetViewer();
        setLoad({
          state: "error",
          message:
            error instanceof ApiError && error.status === 401
              ? "Your session has ended. Please log in again."
              : "The blog service is not responding. Please try again in a moment.",
        });
      });
    return () => {
      active = false;
    };
  }, [session.status, status, sort, page]);

  if (session.status === "loading") return <PostListSkeleton />;
  if (session.status === "guest") {
    return (
      <EmptyState title="Log in to see your posts">
        <Link href={loginHref(currentPath())} className="font-medium text-primary hover:underline">
          Log in
        </Link>
      </EmptyState>
    );
  }
  if (session.viewer.role !== "traveler") {
    return <EmptyState title="Only traveller accounts have blog posts" />;
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => (
            <Link
              key={tab.label}
              href={myPostsHref({ status: tab.status, sort })}
              aria-current={tab.status === status ? "page" : undefined}
              className={buttonVariants({ variant: tab.status === status ? "default" : "outline", size: "sm" })}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Sort" className="flex flex-wrap items-center gap-1 text-sm">
          <span className="text-muted-foreground">Sort:</span>
          {SORTS.map((option) => (
            <Link
              key={option.value}
              href={myPostsHref({ status, sort: option.value })}
              aria-current={option.value === sort ? "true" : undefined}
              className={cn(
                "rounded-md px-2 py-1 hover:bg-muted",
                option.value === sort && "bg-secondary font-medium",
              )}
            >
              {option.label}
            </Link>
          ))}
        </nav>
      </div>

      {load.state === "loading" && <PostListSkeleton />}
      {load.state === "error" && <ErrorState title="Your posts could not be loaded.">{load.message}</ErrorState>}
      {load.state === "ready" &&
        (load.result.data.length === 0 ? (
          <EmptyState
            title={
              status === "draft" ? "No drafts" : status === "published" ? "No published posts" : "You have no posts yet"
            }
          >
            <Link href={blogRoutes.newPost} className="text-primary hover:underline">
              Write a post
            </Link>
          </EmptyState>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{plural(load.result.total, "post")}</p>
            <ul className="grid gap-3">
              {load.result.data.map((post) => (
                <li key={post.id}>
                  <MyPostCard post={post} />
                </li>
              ))}
            </ul>
            <Pagination
              page={load.result.page}
              totalPages={load.result.totalPages}
              hrefFor={(p) => myPostsHref({ status, sort, page: p })}
            />
          </>
        ))}
    </div>
  );
}

function MyPostCard({ post }: { post: PostSummary }) {
  const label = post.isHidden ? "Hidden by a moderator" : post.status === "draft" ? "Draft" : "Published";
  const tone = post.isHidden
    ? "border-red-200 bg-red-50 text-red-700"
    : post.status === "draft"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : "border-green-200 bg-green-50 text-green-700";

  return (
    <Card className="gap-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link href={blogRoutes.edit(post.id)} className="text-lg font-semibold hover:underline">
          {post.title}
        </Link>
        <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", tone)}>{label}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        Updated {formatDate(post.updatedAt)}
        {post.tags.length > 0 && ` · ${post.tags.map((t) => `#${t}`).join(" ")}`}
      </p>
      <p className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <span className="flex items-center gap-1">
          <ImageIcon className="size-4" aria-hidden="true" /> {plural(post.images.length, "image")}
        </span>
        <span className="flex items-center gap-1">
          <Heart className="size-4" aria-hidden="true" /> {post.likeCount}
        </span>
        <span className="flex items-center gap-1">
          <MessageCircle className="size-4" aria-hidden="true" /> {post.commentCount}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Link href={blogRoutes.edit(post.id)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <PenLine aria-hidden="true" />
          Edit
        </Link>
        {post.status === "published" && !post.isHidden && (
          <Link href={blogRoutes.post(post.id)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            View
          </Link>
        )}
      </div>
    </Card>
  );
}
