import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listPostsByTag } from "@/lib/blog/api.server";
import { blogRoutes } from "@/lib/blog/routes";
import { isListSort, tagFromParam } from "@/lib/blog/rules";
import { Pagination, pageHref } from "@/components/blog/pagination";
import { PostCard } from "@/components/blog/post-card";
import { EmptyState, ErrorState, PostListSkeleton } from "@/components/blog/states";

/*
 * Rendering: dynamic SSR, like the blog listing (project PDF §9). The tag
 * list is a filtered listing with its own pagination, so it is rendered per
 * request inside <Suspense>.
 */

export async function generateMetadata(props: PageProps<"/blog/tags/[tag]">): Promise<Metadata> {
  const { tag } = await props.params;
  const name = tagFromParam(tag);
  return {
    title: `#${name} · Travel blog`,
    description: `Travel blog posts tagged #${name}.`,
    alternates: { canonical: blogRoutes.tag(name) },
  };
}

export default function TagPage(props: PageProps<"/blog/tags/[tag]">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <Link href={blogRoutes.list} className="text-sm text-primary hover:underline">
        ← All posts
      </Link>
      <Suspense fallback={<PostListSkeleton />}>
        <TagResults params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

async function TagResults({ params, searchParams }: PageProps<"/blog/tags/[tag]">) {
  const [{ tag: rawTag }, query] = await Promise.all([params, searchParams]);
  const tag = tagFromParam(rawTag);
  const rawSort = first(query.sort);
  const sort = isListSort(rawSort) ? rawSort : undefined;
  const page = Math.max(1, Number.parseInt(first(query.page) ?? "1", 10) || 1);

  let result;
  try {
    result = await listPostsByTag(tag, { sort, page });
  } catch {
    return (
      <ErrorState title="Posts could not be loaded.">
        The blog service is not responding. Please try again in a moment.
      </ErrorState>
    );
  }
  if (!result) notFound();

  return (
    <>
      <header className="grid gap-1">
        <h1 className="text-3xl font-bold tracking-tight">#{tag}</h1>
        <p className="text-muted-foreground">
          {result.total} published {result.total === 1 ? "post" : "posts"}
        </p>
      </header>
      {result.data.length === 0 ? (
        <EmptyState title={`No posts tagged #${tag} yet`}>
          <Link href={blogRoutes.list} className="text-primary hover:underline">
            Browse all posts
          </Link>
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
        hrefFor={(target) => pageHref(blogRoutes.tag(tag), { sort }, target)}
      />
    </>
  );
}
