import Link from "next/link";

type Props = {
  page: number;
  totalPages: number;
  basePath: string;
  params: Record<string, string | undefined>;
};

const LINK_CLASS =
  "inline-flex h-8 items-center rounded-md border px-3 text-sm hover:bg-muted";
const DISABLED_CLASS =
  "inline-flex h-8 items-center rounded-md border px-3 text-sm text-muted-foreground opacity-50";

export function Pagination({ page, totalPages, basePath, params }: Props) {
  if (totalPages <= 1) return null;

  function href(target: number): string {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value) qs.set(key, value);
    }
    if (target > 1) qs.set("page", String(target));
    const query = qs.toString();
    return query ? `${basePath}?${query}` : basePath;
  }

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-2"
    >
      {page > 1 ? (
        <Link href={href(page - 1)} className={LINK_CLASS}>
          Previous
        </Link>
      ) : (
        <span aria-disabled="true" className={DISABLED_CLASS}>
          Previous
        </span>
      )}
      <span className="text-sm text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      {page < totalPages ? (
        <Link href={href(page + 1)} className={LINK_CLASS}>
          Next
        </Link>
      ) : (
        <span aria-disabled="true" className={DISABLED_CLASS}>
          Next
        </span>
      )}
    </nav>
  );
}