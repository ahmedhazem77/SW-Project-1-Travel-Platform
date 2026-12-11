import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, BookOpen, Map as MapIcon, Plane, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { blogRoutes, otherModuleRoutes } from "@/lib/blog/routes";

/*
 * Rendering: static. The homepage has no per-user or per-request content, so
 * it is prerendered once at build time and served from the CDN/cache.
 */

export const metadata: Metadata = {
  title: "Travel Planning & Booking Platform",
  description:
    "Search and book flights and hotels, plan day-by-day itineraries with budgets, and read travel stories from the community.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    title: "Travel Planning & Booking Platform",
    description: "Flights, hotels, itineraries and travel stories in one place.",
    url: "/",
  },
};

interface ModuleLink {
  title: string;
  description: string;
  href: string;
  cta: string;
  icon: LucideIcon;
}

const MODULES: ModuleLink[] = [
  {
    title: "Flights",
    description: "Search one-way and round-trip flights, compare fares and book seats.",
    href: otherModuleRoutes.flights,
    cta: "Search flights",
    icon: Plane,
  },
  {
    title: "Hotels",
    description: "Find hotels by destination and dates, then book one or more rooms.",
    href: otherModuleRoutes.hotels,
    cta: "Search hotels",
    icon: BedDouble,
  },
  {
    title: "Itineraries",
    description: "Plan your trip day by day, track the budget and share it with others.",
    href: otherModuleRoutes.itineraries,
    cta: "Plan a trip",
    icon: MapIcon,
  },
  {
    title: "Travel blog",
    description: "Read stories and tips from travellers, or share your own.",
    href: blogRoutes.list,
    cta: "Read the blog",
    icon: BookOpen,
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto grid w-full max-w-5xl content-start gap-10 px-4 py-12">
      <section className="grid max-w-2xl gap-4">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Plan, book and share your trips</h1>
        <p className="text-lg text-muted-foreground">
          Flights, hotels, day-by-day itineraries with budgets, and travel stories from the
          community, all in one place.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href={otherModuleRoutes.flights} className={buttonVariants({ size: "lg" })}>
            Search flights
          </Link>
          <Link href={otherModuleRoutes.hotels} className={buttonVariants({ size: "lg", variant: "outline" })}>
            Search hotels
          </Link>
        </div>
      </section>

      <section aria-labelledby="modules-heading" className="grid gap-4">
        <h2 id="modules-heading" className="text-xl font-semibold">
          What you can do
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {MODULES.map(({ title, description, href, cta, icon: Icon }) => (
            <li key={title}>
              <Card className="h-full gap-3 px-5 py-5">
                <Icon className="size-6 text-primary" aria-hidden="true" />
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="text-sm text-muted-foreground">{description}</p>
                <Link href={href} className="mt-auto text-sm font-medium text-primary hover:underline">
                  {cta} →
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
