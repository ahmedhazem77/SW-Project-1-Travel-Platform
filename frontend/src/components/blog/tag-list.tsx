import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { blogRoutes } from "@/lib/blog/routes";

/** Clickable tags (BLG-08): each opens the list of posts with that tag. */
export function TagList({ tags, className }: { tags: string[]; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <ul className={className ?? "flex flex-wrap gap-1.5"} aria-label="Tags">
      {tags.map((tag) => (
        <li key={tag}>
          <Badge variant="secondary" render={<Link href={blogRoutes.tag(tag)} />}>
            #{tag}
          </Badge>
        </li>
      ))}
    </ul>
  );
}
