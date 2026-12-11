import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Heart } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { RemoveFavourite } from "@/components/favourites/remove-favourite";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";

export const metadata: Metadata = { title: "Favourites" };

type Favourite = {
  targetType: "hotel" | "itinerary";
  targetId: string;
  savedAt: string;
  available: boolean;
  title?: string;
  subtitle?: string;
  image?: string;
};

const HREF = {
  hotel: (id: string) => `/hotels/${id}`,
  itinerary: (id: string) => `/itineraries/public/${id}`,
} as const;

function Group({ title, items }: { title: string; items: Favourite[] }) {
  return (
    <section aria-label={title} className="grid gap-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          Nothing saved yet.
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((f) => (
            <li key={`${f.targetType}-${f.targetId}`}>
              <Card className="flex-row items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  {f.available ? (
                    <Link
                      href={HREF[f.targetType](f.targetId)}
                      className="block truncate font-medium hover:underline"
                    >
                      {f.title}
                    </Link>
                  ) : (
                    <span className="flex items-center gap-2 text-muted-foreground">
                      No longer available <Badge variant="outline">Unavailable</Badge>
                    </span>
                  )}
                  {f.subtitle && (
                    <p className="truncate text-sm text-muted-foreground">{f.subtitle}</p>
                  )}
                </div>
                <RemoveFavourite type={f.targetType} id={f.targetId} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

async function FavouritesContent() {
  let items: Favourite[] = [];
  try {
    items = await serverApiFetch<Favourite[]>("/favourites", true);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      redirect("/login?next=/favourites");
    }
    return <p role="alert" className="text-destructive">Could not load your favourites.</p>;
  }
  return (
    <>
      <Group title="Hotels" items={items.filter((i) => i.targetType === "hotel")} />
      <Group title="Public itineraries" items={items.filter((i) => i.targetType === "itinerary")} />
    </>
  );
}

export default function FavouritesPage() {
  return (
    <main className="mx-auto grid w-full max-w-5xl content-start gap-8 px-4 py-8">
      <header className="flex items-center gap-2">
        <Heart className="size-6 text-red-500" aria-hidden="true" />
        <h1 className="text-3xl font-bold tracking-tight">Favourites</h1>
      </header>
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <FavouritesContent />
      </Suspense>
    </main>
  );
}
