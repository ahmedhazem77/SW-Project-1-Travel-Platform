import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { blogRoutes } from "@/lib/blog/routes";

/** Unknown, deleted, hidden or draft post; unknown author; malformed tag. */
export default function BlogNotFound() {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start justify-items-start gap-3 px-4 py-16">
      <h1 className="text-2xl font-bold">Not found</h1>
      <p className="text-muted-foreground">
        This post or author does not exist, or is no longer public.
      </p>
      <Link href={blogRoutes.list} className={buttonVariants()}>
        Browse the blog
      </Link>
    </main>
  );
}
