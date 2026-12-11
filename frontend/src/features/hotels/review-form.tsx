"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Notice } from "@/components/flight-bookings/states";
import { apiFetch } from "@/lib/api";
import { friendlyHotelError } from "@/lib/hotels/errors";
import { REVIEW_COMMENT_MAX } from "@/lib/hotels/rules";
import type { Review } from "@/lib/hotels/types";

/** HTL-23: one rating (1-5) and optional comment per completed stay; edit or delete later. */
export function ReviewForm({ bookingId, review }: { bookingId: string; review: Review | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!review);
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = comment.trim();
    const ratingMsg = rating >= 1 && rating <= 5 ? null : "Choose a rating from 1 to 5.";
    const commentMsg = text.length > REVIEW_COMMENT_MAX ? `Keep your review under ${REVIEW_COMMENT_MAX} characters.` : null;
    setRatingError(ratingMsg);
    setCommentError(commentMsg);
    if (ratingMsg || commentMsg) return;
    setSaving(true);
    setError(null);
    try {
      if (review) {
        await apiFetch(`/reviews/${review.id}`, { method: "PATCH", body: JSON.stringify({ rating, comment: text }) });
      } else {
        await apiFetch(`/hotel-bookings/${bookingId}/review`, {
          method: "POST",
          body: JSON.stringify({ rating, ...(text ? { comment: text } : {}) }),
        });
      }
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError(friendlyHotelError(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!review) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/reviews/${review.id}`, { method: "DELETE" });
      setDeleteOpen(false);
      setRating(0);
      setComment("");
      setEditing(true);
      router.refresh();
    } catch (err) {
      setError(friendlyHotelError(err));
      setDeleteOpen(false);
    } finally {
      setSaving(false);
    }
  }

  if (review && !editing) {
    return (
      <Card className="gap-3 p-5">
        <h2 className="text-lg font-semibold">Your review</h2>
        <p className="flex items-center gap-1" aria-label={`${review.rating} out of 5`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} aria-hidden="true" className={`size-5 ${n <= review.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
          ))}
        </p>
        {review.comment && <p className="whitespace-pre-line break-words text-sm">{review.comment}</p>}
        {error && <Notice kind="error" title="Something went wrong">{error}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditing(true)}>Edit review</Button>
          <Dialog open={deleteOpen} onOpenChange={(next) => !saving && setDeleteOpen(next)}>
            <DialogTrigger render={<Button variant="destructive" />}>Delete review</DialogTrigger>
            <DialogContent showCloseButton={!saving}>
              <DialogHeader>
                <DialogTitle>Delete your review?</DialogTitle>
                <DialogDescription>The hotel&apos;s average rating is recalculated. You can write a new review afterwards.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" disabled={saving} />}>Keep review</DialogClose>
                <Button variant="destructive" onClick={remove} disabled={saving}>{saving ? "Deleting…" : "Yes, delete"}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </Card>
    );
  }

  return (
    <Card className="gap-4 p-5">
      <h2 className="text-lg font-semibold">{review ? "Edit your review" : "Review your stay"}</h2>
      <form noValidate onSubmit={submit} className="grid gap-4">
        <fieldset className="grid gap-1.5" disabled={saving}>
          <legend className="mb-1 text-sm font-medium">Rating</legend>
          <div className="flex gap-1" role="radiogroup" aria-label="Rating from 1 to 5">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="cursor-pointer">
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => { setRating(n); setRatingError(null); }} className="peer sr-only" />
                <Star className={`size-8 peer-focus-visible:ring-2 peer-focus-visible:ring-ring ${n <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} aria-hidden="true" />
                <span className="sr-only">{n} {n === 1 ? "star" : "stars"}</span>
              </label>
            ))}
          </div>
          {ratingError && <p role="alert" className="text-xs text-destructive">{ratingError}</p>}
        </fieldset>
        <div className="grid gap-1.5">
          <Label htmlFor="review-comment">Review (optional)</Label>
          <Textarea id="review-comment" rows={4} value={comment} disabled={saving} aria-invalid={!!commentError} onChange={(e) => { setComment(e.target.value); setCommentError(null); }} />
          <p className={`text-right text-xs ${comment.length > REVIEW_COMMENT_MAX ? "text-destructive" : "text-muted-foreground"}`}>
            {comment.length}/{REVIEW_COMMENT_MAX}
          </p>
          {commentError && <p role="alert" className="text-xs text-destructive">{commentError}</p>}
        </div>
        {error && <Notice kind="error" title="Your review was not saved">{error}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : review ? "Save changes" : "Submit review"}</Button>
          {review && (
            <Button type="button" variant="outline" disabled={saving} onClick={() => { setEditing(false); setRating(review.rating); setComment(review.comment); setError(null); }}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
