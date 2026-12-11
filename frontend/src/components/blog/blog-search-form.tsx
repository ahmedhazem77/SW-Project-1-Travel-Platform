import Form from "next/form";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LIST_SORTS, SEARCH_MAX } from "@/lib/blog/rules";
import { blogRoutes } from "@/lib/blog/routes";

interface BlogSearchFormProps {
  q?: string;
  tag?: string;
  author?: string;
  sort?: string;
}

/**
 * GET form for /blog (BLG-09). Works without JavaScript; next/form turns it
 * into a client-side navigation when JavaScript is available.
 * Keyword search is always ranked by likes + comments, so the sort control
 * is ignored by the backend while a keyword is set.
 */
export function BlogSearchForm({ q, tag, author, sort }: BlogSearchFormProps) {
  return (
    <Form action={blogRoutes.list} className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
      <div className="grid gap-1.5">
        <Label htmlFor="blog-q">Search posts</Label>
        <Input
          id="blog-q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={SEARCH_MAX}
          placeholder="Title, tag or author"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="blog-sort">Sort by</Label>
        <select
          id="blog-sort"
          name="sort"
          defaultValue={sort ?? "newest"}
          className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {LIST_SORTS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {tag && <input type="hidden" name="tag" value={tag} />}
      {author && <input type="hidden" name="author" value={author} />}
      <Button type="submit">
        <Search aria-hidden="true" /> Search
      </Button>
    </Form>
  );
}
