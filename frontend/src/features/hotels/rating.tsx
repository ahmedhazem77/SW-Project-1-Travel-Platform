import { Star } from "lucide-react";
import { formatRating, plural } from "@/lib/hotels/format";
import type { Rating } from "@/lib/hotels/types";

export function RatingSummary({ rating }: { rating?: Rating }) {
  if (!rating || rating.average === null) {
    return <span className="text-sm text-muted-foreground">No ratings yet</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
      <span className="font-semibold">{formatRating(rating.average)}</span>
      <span className="text-muted-foreground">({plural(rating.count, "rating")})</span>
    </span>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden="true" className={`size-4 ${n <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
      ))}
    </span>
  );
}
