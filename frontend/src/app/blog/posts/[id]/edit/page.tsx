import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PostEditor } from "@/components/blog/post-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { blogRoutes } from "@/lib/blog/routes";

/*
 * Rendering: dynamic shell + client component (logged-in page). The post is
 * loaded in the browser with the author's session, so drafts work and
 * nothing private is cached on the server. Only the author can edit
 * (checked here for the message, and by the backend for real).
 */

export const metadata: Metadata = {
  title: "Edit post · Travel blog",
  robots: { index: false, follow: false },
};

export default function EditPostPage(props: PageProps<"/blog/posts/[id]/edit">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <Link href={blogRoutes.mine} className="text-sm text-primary hover:underline">
        ← My posts
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Edit post</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Editor params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function Editor({ params, searchParams }: PageProps<"/blog/posts/[id]/edit">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return <PostEditor postId={id} justCreated={query.created === "1"} />;
}
