import Image from "next/image";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/blog/format";
import type { PublicAuthor } from "@/lib/blog/types";

const SIZES = { sm: "size-8 text-xs", lg: "size-16 text-xl" } as const;

export function AuthorAvatar({
  author,
  size = "sm",
}: {
  author: PublicAuthor;
  size?: keyof typeof SIZES;
}) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent font-medium text-accent-foreground",
        SIZES[size],
      )}
      aria-hidden="true"
    >
      {author.avatarUrl ? (
        <Image src={author.avatarUrl} alt="" fill unoptimized sizes="64px" className="object-cover" />
      ) : (
        initials(author.displayName)
      )}
    </span>
  );
}
