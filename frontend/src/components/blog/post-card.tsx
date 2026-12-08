import Image from "next/image";
import Link from "next/link";
import { Heart, MessageCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { authorName, formatDate } from "@/lib/blog/format";
import { blogRoutes } from "@/lib/blog/routes";
import type { PostSummary } from "@/lib/blog/types";
import { TagList } from "./tag-list";

/** One post in a list: title, author, date, excerpt, tags and counts (BLG-02, BLG-09). */
export function PostCard({ post }: { post: PostSummary }) {
  const cover = post.images[0];
  const date = post.publishedAt ?? post.createdAt;

  return (
    <Card className="flex-col gap-0 py-0 sm:flex-row">
      {cover && (
        <Link
          href={blogRoutes.post(post.id)}
          className="relative block aspect-[16/9] shrink-0 bg-muted sm:aspect-auto sm:w-48"
          tabIndex={-1}
          aria-hidden="true"
        >
          <Image src={cover.url} alt="" fill unoptimized sizes="(min-width: 640px) 192px, 100vw" className="object-cover" />
        </Link>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
        <h2 className="text-lg font-semibold leading-snug">
          <Link href={blogRoutes.post(post.id)} className="hover:text-primary hover:underline">
            {post.title}
          </Link>
        </h2>
        <p className="text-sm text-muted-foreground">
          <Link href={blogRoutes.author(post.author.id)} className="font-medium text-foreground hover:underline">
            {authorName(post.author.displayName)}
          </Link>
          {" · "}
          <time dateTime={date}>{formatDate(date)}</time>
        </p>
        {post.excerpt && <p className="line-clamp-3 text-sm">{post.excerpt}</p>}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <TagList tags={post.tags} />
          <p className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1" title="Likes">
              <Heart className="size-4" aria-hidden="true" />
              <span className="sr-only">Likes:</span>
              {post.likeCount}
            </span>
            <span className="flex items-center gap-1" title="Comments">
              <MessageCircle className="size-4" aria-hidden="true" />
              <span className="sr-only">Comments:</span>
              {post.commentCount}
            </span>
          </p>
        </div>
      </div>
    </Card>
  );
}
