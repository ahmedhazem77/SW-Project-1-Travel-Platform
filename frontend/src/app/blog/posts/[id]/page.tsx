import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MessageCircle } from "lucide-react";
import { getPublishedPost } from "@/lib/blog/api.server";
import { authorName, formatDate } from "@/lib/blog/format";
import { blogRoutes } from "@/lib/blog/routes";
import { AuthorAvatar } from "@/components/blog/author-avatar";
import { CommentsList } from "@/components/blog/comments-list";
import { LikeButton } from "@/components/blog/like-button";
import { ReportButton } from "@/components/reports/report-button";
import { TagList } from "@/components/blog/tag-list";
import { ImageGallery } from "@/components/media/image-gallery";
import { Skeleton } from "@/components/ui/skeleton";

/*
 * Rendering: ISR (project PDF §9, "Published Blog Post"). The post is read
 * through a "use cache" function with a 60-second revalidate window, so every
 * reader gets the same cached HTML and the server refreshes it in the
 * background. Nothing here reads cookies: per-viewer parts (comments now,
 * like button and report later) are client components that call the API from
 * the browser.
 *
 * Posts are not known at build time (the backend may not even be running), so
 * generateStaticParams returns one placeholder id, which Cache Components
 * requires. It is not a valid ObjectId, so it renders "not found" without a
 * network call. Real posts are rendered on first visit and then cached.
 */

const BUILD_PLACEHOLDER_ID = "build-placeholder";

export function generateStaticParams() {
  return [{ id: BUILD_PLACEHOLDER_ID }];
}

export async function generateMetadata(props: PageProps<"/blog/posts/[id]">): Promise<Metadata> {
  "use cache";
  const { id } = await props.params;
  const post = await getPublishedPost(id);
  if (!post) return { title: "Post not found · Travel blog", robots: { index: false } };

  const description = summary(post.content);
  const author = authorName(post.author.displayName);
  return {
    title: `${post.title} · Travel blog`,
    description,
    authors: [{ name: author, url: blogRoutes.author(post.author.id) }],
    keywords: post.tags,
    alternates: { canonical: blogRoutes.post(post.id) },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      url: blogRoutes.post(post.id),
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.updatedAt,
      authors: [author],
      tags: post.tags,
      images: post.images.slice(0, 1).map((image) => ({ url: image.url })),
    },
  };
}

export default function PostPage(props: PageProps<"/blog/posts/[id]">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-8 px-4 py-8">
      <Link href={blogRoutes.list} className="text-sm text-primary hover:underline">
        ← All posts
      </Link>
      <Suspense fallback={<PostSkeleton />}>
        <PostArticle params={props.params} />
      </Suspense>
    </main>
  );
}

async function PostArticle({ params }: Pick<PageProps<"/blog/posts/[id]">, "params">) {
  const { id } = await params;
  const post = await getPublishedPost(id);
  if (!post) notFound();

  const published = post.publishedAt ?? post.createdAt;
  const edited = post.publishedAt && post.updatedAt > post.publishedAt;

  return (
    <>
      <article className="grid gap-6">
        <header className="grid gap-4">
          <h1 className="text-3xl font-bold tracking-tight break-words sm:text-4xl">{post.title}</h1>
          <div className="flex items-center gap-3">
            <AuthorAvatar author={post.author} />
            <div className="text-sm">
              <Link href={blogRoutes.author(post.author.id)} className="font-medium hover:underline">
                {authorName(post.author.displayName)}
              </Link>
              <p className="text-muted-foreground">
                <time dateTime={published}>{formatDate(published)}</time>
                {edited && <> · updated {formatDate(post.updatedAt)}</>}
              </p>
            </div>
          </div>
          <TagList tags={post.tags} />
        </header>

        <ImageGallery images={post.images} label={post.title} />

        {/* Plain text (Markdown is not rendered); React escapes it, so no HTML injection. */}
        <div className="text-base leading-7 break-words whitespace-pre-wrap">{post.content}</div>

        {post.itinerary && (
          <Link
            href={`/itineraries/public/${post.itinerary.id}`}
            data-testid="post-itinerary"
            className="grid gap-1 rounded-xl border border-border bg-card p-4 hover:bg-muted"
          >
            <span className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">Itinerary</span>
            <span className="font-semibold">{post.itinerary.title}</span>
            <span className="text-sm text-muted-foreground">
              {post.itinerary.dayCount} {post.itinerary.dayCount === 1 ? "day" : "days"} · starts {formatDate(post.itinerary.startDate)}
            </span>
          </Link>
        )}

        {/* Likes and the report button are client components, so the cached page stays shared. */}
        <div className="flex flex-wrap items-center gap-4 border-y border-border py-3 text-sm text-muted-foreground">
          <LikeButton postId={post.id} initialCount={post.likeCount} />
          <a href="#comments-heading" className="flex items-center gap-1.5 hover:underline">
            <MessageCircle className="size-4" aria-hidden="true" />
            {post.commentCount} {post.commentCount === 1 ? "comment" : "comments"}
          </a>
          <ReportButton
            targetType="post"
            targetId={post.id}
            authorId={post.author.id}
            className="ml-auto"
          />
        </div>
      </article>

      <CommentsList postId={post.id} />
    </>
  );
}

/** First ~160 characters of the body, on a word boundary, for the meta description. */
function summary(content: string): string {
  const text = content.replace(/\s+/g, " ").trim();
  if (text.length <= 160) return text;
  const cut = text.slice(0, 157);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 100 ? cut.lastIndexOf(" ") : 157)}…`;
}

function PostSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Loading post">
      <Skeleton className="h-9 w-3/4" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="aspect-[16/9] w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}
