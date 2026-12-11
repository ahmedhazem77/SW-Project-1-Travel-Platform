import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getAuthorProfile } from "@/lib/blog/api.server";
import { authorName, formatDate, plural } from "@/lib/blog/format";
import { blogRoutes, otherModuleRoutes } from "@/lib/blog/routes";
import { AuthorAvatar } from "@/components/blog/author-avatar";
import { PostCard } from "@/components/blog/post-card";
import { EmptyState } from "@/components/blog/states";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/*
 * Rendering: ISR (project PDF §9, "Public Author Page"). The profile is read
 * through a "use cache" function refreshed every 5 minutes. The page shows the
 * first 10 posts; "See all posts" opens the dynamic listing filtered by author,
 * which has pagination. Public itineraries paginate with ?page=. Same build placeholder as the post page.
 */

const BUILD_PLACEHOLDER_ID = "build-placeholder";

export function generateStaticParams() {
  return [{ id: BUILD_PLACEHOLDER_ID }];
}

export async function generateMetadata(props: PageProps<"/blog/authors/[id]">): Promise<Metadata> {
  "use cache";
  const { id } = await props.params;
  const profile = await getAuthorProfile(id);
  if (!profile) return { title: "Author not found · Travel blog", robots: { index: false } };

  const name = authorName(profile.author.displayName);
  const description = `${plural(profile.publishedPostCount, "travel post")} by ${name}.`;
  return {
    title: `${name} · Travel blog`,
    description,
    alternates: { canonical: blogRoutes.author(id) },
    openGraph: { type: "profile", title: name, description, url: blogRoutes.author(id) },
  };
}

export default function AuthorPage(props: PageProps<"/blog/authors/[id]">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-8 px-4 py-8">
      <Link href={blogRoutes.list} className="text-sm text-primary hover:underline">
        ← All posts
      </Link>
      <Suspense fallback={<AuthorSkeleton />}>
        <AuthorProfileView params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function AuthorProfileView({
  params,
  searchParams,
}: Pick<PageProps<"/blog/authors/[id]">, "params" | "searchParams">) {
  const { id } = await params;
  const rawPage = Number((await searchParams).page);
  const itineraryPage = Number.isSafeInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const profile = await getAuthorProfile(id, itineraryPage);
  if (!profile) notFound();

  const { author, publishedPostCount, data: posts, publicItineraries } = profile;
  const name = authorName(author.displayName);

  return (
    <>
      <header className="flex items-center gap-4">
        <AuthorAvatar author={author} size="lg" />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{name}</h1>
          <p className="text-sm text-muted-foreground">
            {author.memberSince && <>Member since {formatDate(author.memberSince)} · </>}
            {plural(publishedPostCount, "published post")}
          </p>
        </div>
      </header>

      <section aria-labelledby="author-posts" className="grid gap-4">
        <h2 id="author-posts" className="text-xl font-semibold">
          Posts
        </h2>
        {posts.length === 0 ? (
          <EmptyState title={`${name} has not published any posts yet`} />
        ) : (
          <ul className="grid gap-4">
            {posts.map((post) => (
              <li key={post.id}>
                <PostCard post={post} />
              </li>
            ))}
          </ul>
        )}
        {publishedPostCount > posts.length && (
          <Link href={blogRoutes.authorPosts(author.id)} className="text-sm text-primary hover:underline">
            See all {publishedPostCount} posts by {name} →
          </Link>
        )}
      </section>

      <section aria-labelledby="author-itineraries" className="grid gap-4">
        <h2 id="author-itineraries" className="text-xl font-semibold">
          Public itineraries
        </h2>
        {publicItineraries.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No public itineraries.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {publicItineraries.data.map((trip) => (
              <li key={trip._id}>
                <Card className="gap-1 px-4 py-3">
                  <Link
                    href={otherModuleRoutes.publicItinerary(trip._id)}
                    className="font-medium hover:text-primary hover:underline"
                  >
                    {trip.title}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {formatDate(trip.startDate)} · {plural(trip.dayCount, "day")}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        )}
        {publicItineraries.totalPages > 1 && (
          <nav aria-label="Public itineraries pagination" className="flex items-center gap-4 text-sm">
            {itineraryPage > 1 && (
              <Link
                href={`${blogRoutes.author(author.id)}?page=${itineraryPage - 1}#author-itineraries`}
                className="text-primary hover:underline"
              >
                ← Previous
              </Link>
            )}
            <span className="text-muted-foreground">
              Page {publicItineraries.page} of {publicItineraries.totalPages} · {publicItineraries.total} public itineraries
            </span>
            {itineraryPage < publicItineraries.totalPages && (
              <Link
                href={`${blogRoutes.author(author.id)}?page=${itineraryPage + 1}#author-itineraries`}
                className="text-primary hover:underline"
              >
                Next →
              </Link>
            )}
          </nav>
        )}
      </section>
    </>
  );
}

function AuthorSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Loading author">
      <div className="flex items-center gap-4">
        <Skeleton className="size-16 rounded-full" />
        <div className="grid gap-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  );
}
