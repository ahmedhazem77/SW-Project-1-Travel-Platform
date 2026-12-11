"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";
import { Stars } from "@/features/hotels/rating";
import type { Review } from "@/lib/hotels/types";
import { FormStatus, useAction } from "../moderator-dashboard/ui";

function ReplyBox({ review }: { review: Review }) {
  const [text, setText] = useState(review.reply?.text ?? "");
  const [editing, setEditing] = useState(false);
  const { busy, errors, done, run } = useAction(["text"]);

  async function save() {
    const ok = await run(
      () => apiFetch(`/reviews/${review.id}/reply`, { method: "PUT", body: JSON.stringify({ text: text.trim() }) }),
      "Reply published.",
    );
    if (ok) setEditing(false);
  }

  if (!editing && review.reply) {
    return (
      <div className="space-y-2 rounded-lg border-l-2 border-primary bg-muted/50 px-3 py-2 text-sm">
        <p className="text-xs font-medium text-muted-foreground">Your reply</p>
        <p className="whitespace-pre-line break-words">{review.reply.text}</p>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>Edit reply</Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run(() => apiFetch(`/reviews/${review.id}/reply`, { method: "DELETE" }), "Reply removed.")}
          >
            Delete reply
          </Button>
        </div>
        <FormStatus errors={errors} done={done} />
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Textarea
        aria-label={`Reply to ${review.reviewer.displayName ?? "guest"}`}
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        placeholder="Write a public reply"
      />
      <FormStatus errors={errors} done={done} />
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={busy || !text.trim()} onClick={() => void save()}>
          {busy ? "Saving..." : "Post reply"}
        </Button>
        {editing && <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>}
      </div>
    </div>
  );
}

export function ReviewReplies({ reviews, page, totalPages }: { reviews: Review[]; page: number; totalPages: number }) {
  if (reviews.length === 0) return <p className="text-sm text-muted-foreground">No guest reviews yet.</p>;
  return (
    <div className="max-w-2xl space-y-4">
      <ul className="space-y-3">
        {reviews.map((review) => (
          <li key={review.id} className="space-y-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium">{review.reviewer.displayName ?? "Guest"}</p>
                <p className="text-xs text-muted-foreground">Stayed {review.stayMonth}</p>
              </div>
              <Stars value={review.rating} />
            </div>
            {review.comment && <p className="whitespace-pre-line break-words text-sm">{review.comment}</p>}
            <ReplyBox review={review} />
          </li>
        ))}
      </ul>
      {totalPages > 1 && (
        <nav className="flex gap-3 text-sm" aria-label="Pagination">
          {page > 1 && <Link href={`/hotel/reviews?page=${page - 1}`}>Previous</Link>}
          {page < totalPages && <Link href={`/hotel/reviews?page=${page + 1}`}>Next</Link>}
        </nav>
      )}
    </div>
  );
}
