import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PenLine } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { MyPosts } from "@/components/blog/my-posts";
import { PostListSkeleton } from "@/components/blog/states";
import { blogRoutes } from "@/lib/blog/routes";
import { MY_POST_SORTS, type MyPostSort } from "@/lib/blog/rules";
import type { PostStatus } from "@/lib/blog/types";

/*
 * Rendering: dynamic shell + client component (logged-in page). The filters
 * come from the URL; the posts are loaded in the browser with the author's
 * session, so drafts are never cached on the server.
 */

export const metadata: Metadata = {
  title: "My posts · Travel blog",
  robots: { index: false, follow: false },
};

export default function MyPostsPage(props: PageProps<"/blog/my">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">My posts</h1>
        <Link href={blogRoutes.newPost} className={buttonVariants()}>
          <PenLine aria-hidden="true" />
          New post
        </Link>
      </div>
      <Suspense fallback={<PostListSkeleton />}>
        <Filters searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Filters({ searchParams }: Pick<PageProps<"/blog/my">, "searchParams">) {
  const query = await searchParams;
  const rawStatus = first(query.status);
  const rawSort = first(query.sort);
  const status: PostStatus | undefined =
    rawStatus === "draft" || rawStatus === "published" ? rawStatus : undefined;
  const sort: MyPostSort = (MY_POST_SORTS as readonly string[]).includes(rawSort ?? "")
    ? (rawSort as MyPostSort)
    : "newest";
  const page = Math.max(1, Number.parseInt(first(query.page) ?? "1", 10) || 1);
  return <MyPosts filters={{ status, sort, page }} />;
}
