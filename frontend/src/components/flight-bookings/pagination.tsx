import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Previous / Next links with "Page X of Y". Renders nothing for a single page. */
export function Pagination({
  page,
  totalPages,
  hrefFor,
}: {
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
}) {
  if (totalPages <= 1) return null;
  const link = (target: number, label: string, enabled: boolean) =>
    enabled ? (
      <Link href={hrefFor(target)} className={buttonVariants({ variant: "outline" })}>
        {label}
      </Link>
    ) : (
      <span aria-disabled="true" className={cn(buttonVariants({ variant: "outline" }), "opacity-50")}>
        {label}
      </span>
    );

  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3">
      {link(page - 1, "Previous", page > 1)}
      <span className="text-sm text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      {link(page + 1, "Next", page < totalPages)}
    </nav>
  );
}
