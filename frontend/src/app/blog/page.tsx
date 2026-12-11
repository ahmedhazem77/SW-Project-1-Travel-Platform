import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { getPopularTags, listPosts } from "@/lib/blog/api.server";
import { blogRoutes } from "@/lib/blog/routes";
import { isListSort, isObjectId, isValidTag, normalizeTag, SEARCH_MAX } from "@/lib/blog/rules";
import { BlogSearchForm } from "@/components/blog/blog-search-form";
import { Pagination, pageHref } from "@/components/blog/pagination";
import { PostCard } from "@/components/blog/post-card";
import { EmptyState, ErrorState, PostListSkeleton } from "@/components/blog/states";
import { TagList } from "@/components/blog/tag-list";

/*
 * Rendering: dynamic SSR (project PDF §9, "Blog Listing / Search").
 * Results depend on the query string and must be fresh, so the list is
 * rendered per request inside <Suspense>; the page frame is static.
 */

export const metadata: Metadata = {
  title: "Travel blog",
  description:
    "Travel stories, tips and itineraries from the community. Search posts by title, tag or author.",
  alternates: { canonical: blogRoutes.list },
  openGraph: { title: "Travel blog", type: "website", url: blogRoutes.list },
};

export default function BlogPage(props: PageProps<"/blog">) {
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-8 lg:grid-cols-[1fr_16rem]">
      <div className="grid min-w-0 content-start gap-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid gap-1">
            <h1 className="text-3xl font-bold tracking-tight">Travel blog</h1>
            <p className="text-muted-foreground">Stories and tips from travellers on the platform.</p>
          </div>
          <div className="flex gap-2">
            <Link href={blogRoutes.mine} className={buttonVariants({ variant: "outline" })}>
              My posts
            </Link>
            <Link href={blogRoutes.newPost} className={buttonVariants()}>
              Write a post
            </Link>
          </div>
        </header>
        <Suspense fallback={<PostListSkeleton />}>
          <BlogResults searchParams={props.searchParams} />
        </Suspense>
      </div>
      <aside className="grid content-start gap-3" aria-labelledby="popular-tags">
        <h2 id="popular-tags" className="font-semibold">
          Popular tags
        </h2>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading tags…</p>}>
          <PopularTags />
        </Suspense>
      </aside>
    </main>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  const text = Array.isArray(value) ? value[0] : value;
  return text?.trim() || undefined;
}

async function BlogResults({ searchParams }: Pick<PageProps<"/blog">, "searchParams">) {
  const params = await searchParams;
  const q = first(params.q)?.slice(0, SEARCH_MAX);
  const rawTag = first(params.tag);
  const tag = rawTag && isValidTag(normalizeTag(rawTag)) ? normalizeTag(rawTag) : undefined;
  const rawAuthor = first(params.author);
  const author = rawAuthor && isObjectId(rawAuthor) ? rawAuthor : undefined;
  const rawSort = first(params.sort);
  const sort = isListSort(rawSort) ? rawSort : undefined;
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);

  const form = <BlogSearchForm q={q} tag={tag} author={author} sort={sort} />;

  let result;
  try {
    // With a keyword the backend always ranks by likes + comments, then newest (BLG-09).
    result = await listPosts({ q, tag, author, sort: q ? undefined : sort, page });
  } catch (error) {
    return (
      <>
        {form}
        <ErrorState title="Posts could not be loaded.">
          {error instanceof ApiError && error.status === 400
            ? "Some search options are not valid. Change them and try again."
            : "The blog service is not responding. Please try again in a moment."}
        </ErrorState>
      </>
    );
  }

  const filters = { q, tag, author, sort };
  const authorName = author ? result.data[0]?.author.displayName : undefined;

  return (
    <>
      {form}
      <ActiveFilters q={q} tag={tag} author={author} authorName={authorName ?? undefined} total={result.total} />
      {result.data.length === 0 ? (
        <EmptyState title={q ? `No results for "${q}"` : "No posts yet"}>
          {q || tag || author ? (
            <Link href={blogRoutes.list} className="text-primary hover:underline">
              Clear the search
            </Link>
          ) : (
            "Published posts will appear here."
          )}
        </EmptyState>
      ) : (
        <ul className="grid gap-4">
          {result.data.map((post) => (
            <li key={post.id}>
              <PostCard post={post} />
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={result.page}
        totalPages={result.totalPages}
        hrefFor={(target) => pageHref(blogRoutes.list, filters, target)}
      />
    </>
  );
}

function ActiveFilters({
  q,
  tag,
  author,
  authorName,
  total,
}: {
  q?: string;
  tag?: string;
  author?: string;
  authorName?: string;
  total: number;
}) {
  if (!q && !tag && !author) return null;
  const parts = [
    q && `matching "${q}"`,
    tag && `tagged #${tag}`,
    author && `by ${authorName ?? "this author"}`,
  ].filter(Boolean);
  return (
    <p className="text-sm text-muted-foreground" aria-live="polite">
      {total} {total === 1 ? "post" : "posts"} {parts.join(", ")}
      {q && " · sorted by likes + comments"}
      {" · "}
      <Link href={blogRoutes.list} className="text-primary hover:underline">
        Clear
      </Link>
    </p>
  );
}

async function PopularTags() {
  // Render at request time (the tag data itself is cached): the backend may be
  // down during `next build`, and a failure must not be frozen into the shell.
  await connection();
  const tags = await getPopularTags().catch(() => null);
  if (!tags) return <p className="text-sm text-muted-foreground">Tags are unavailable right now.</p>;
  if (tags.length === 0) return <p className="text-sm text-muted-foreground">No tags yet.</p>;
  return <TagList tags={tags.map((item) => item.tag)} />;
}
