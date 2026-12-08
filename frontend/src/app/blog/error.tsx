"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/components/blog/states";
import { blogRoutes } from "@/lib/blog/routes";

/** Any blog page that fails unexpectedly (for example the backend is down). */
export default function BlogError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-4 px-4 py-8">
      <ErrorState title="This page could not be loaded.">
        The blog service is not responding. Please try again in a moment.
      </ErrorState>
      <div className="flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Link href={blogRoutes.list} className={buttonVariants({ variant: "outline" })}>
          Back to the blog
        </Link>
      </div>
    </main>
  );
}
