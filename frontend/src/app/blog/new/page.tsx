import type { Metadata } from "next";
import Link from "next/link";
import { PostEditor } from "@/components/blog/post-editor";
import { blogRoutes } from "@/lib/blog/routes";

/*
 * Rendering: static shell + client component (project PDF §9: logged-in
 * pages). The session check and the form run in the browser.
 */

export const metadata: Metadata = {
  title: "New post · Travel blog",
  robots: { index: false, follow: false },
};

export default function NewPostPage() {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <Link href={blogRoutes.mine} className="text-sm text-primary hover:underline">
        ← My posts
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">New post</h1>
      <PostEditor />
    </main>
  );
}
