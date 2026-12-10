import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PaginationProps {
  page: number;
  totalPages: number;
  /** Builds the link for a page number, keeping the current filters. */
  hrefFor: (page: number) => string;
}

/** Previous / next links with "Page X of Y" (GEN-05: 10 items per page). */
export function Pagination({ page, totalPages, hrefFor }: PaginationProps) {
  if (totalPages <= 1) return null;
  const hasPrevious = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-2 pt-2">
      <PageLink href={hasPrevious ? hrefFor(page - 1) : undefined} rel="prev">
        <ChevronLeft aria-hidden="true" /> Previous
      </PageLink>
      <p className="text-sm text-muted-foreground">
        Page {page} of {totalPages}
      </p>
      <PageLink href={hasNext ? hrefFor(page + 1) : undefined} rel="next">
        Next <ChevronRight aria-hidden="true" />
      </PageLink>
    </nav>
  );
}

function PageLink({
  href,
  rel,
  children,
}: {
  href?: string;
  rel: "prev" | "next";
  children: React.ReactNode;
}) {
  const className = cn(buttonVariants({ variant: "outline" }));
  if (!href) {
    return (
      <span className={cn(className, "pointer-events-none opacity-50")} aria-disabled="true">
        {children}
      </span>
    );
  }
  return (
    <Link href={href} rel={rel} className={className}>
      {children}
    </Link>
  );
}

/** Builds "<path>?a=1&page=2", dropping empty values and page 1. */
export function pageHref(
  path: string,
  params: Record<string, string | undefined>,
  page: number,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  if (page > 1) search.set("page", String(page));
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}
