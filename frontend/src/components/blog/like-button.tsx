"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import { currentPath, forgetViewer, loginHref, useViewer } from "@/lib/session/viewer";
import { cn } from "@/lib/utils";

type LikeStatus = { liked: boolean; likeCount: number };

/**
 * BLG-06: like / unlike a post. The cached page passes the like count it was
 * built with; the browser then asks for the live count and whether this
 * user liked the post. A click updates the count at once and rolls it back
 * if the server refuses.
 */
export function LikeButton({ postId, initialCount }: { postId: string; initialCount: number }) {
  const session = useViewer();
  const [state, setState] = useState<LikeStatus>({ liked: false, likeCount: initialCount });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loggedIn = session.status === "user";

  useEffect(() => {
    if (session.status === "loading") return;
    let active = true;
    // GET /posts/:id sends likedByMe only when the request carries a session.
    void apiFetch<{ likeCount: number; likedByMe?: boolean }>(`/posts/${postId}`)
      .then((post) => {
        if (active) setState({ liked: post.likedByMe ?? false, likeCount: post.likeCount });
      })
      .catch(() => {
        // Keep the count from the page; the button still works.
      });
    return () => {
      active = false;
    };
  }, [postId, session.status]);

  async function toggle() {
    if (!loggedIn) {
      setMessage("login");
      return;
    }
    if (session.viewer.role !== "traveler") {
      setMessage("Only traveller accounts can like posts.");
      return;
    }
    const before = state;
    const liking = !before.liked;
    setBusy(true);
    setMessage(null);
    setState({ liked: liking, likeCount: Math.max(0, before.likeCount + (liking ? 1 : -1)) });
    try {
      const result = await apiFetch<LikeStatus>(`/posts/${postId}/like`, {
        method: liking ? "POST" : "DELETE",
      });
      setState(result);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && liking) {
        // Already liked (e.g. in another tab): the server agrees with the new state.
        setState({ liked: true, likeCount: before.likeCount });
      } else if (error instanceof ApiError && error.status === 404 && !liking && /not liked/i.test(error.message)) {
        setState({ liked: false, likeCount: before.likeCount });
      } else {
        setState(before);
        if (error instanceof ApiError && error.status === 401) {
          forgetViewer();
          setMessage("login");
        } else {
          setMessage(friendlyLikeError(error));
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant={state.liked ? "secondary" : "outline"}
        size="sm"
        onClick={toggle}
        disabled={busy || session.status === "loading"}
        aria-pressed={state.liked}
        aria-label={state.liked ? "Unlike this post" : "Like this post"}
      >
        <Heart
          aria-hidden="true"
          className={cn(state.liked && "fill-primary text-primary")}
        />
        <span aria-live="polite">
          {state.likeCount} {state.likeCount === 1 ? "like" : "likes"}
        </span>
      </Button>
      {message === "login" ? (
        <p className="text-sm text-muted-foreground">
          <Link href={loginHref(currentPath())} className="font-medium text-primary hover:underline">
            Log in
          </Link>{" "}
          to like posts.
        </p>
      ) : (
        message && (
          <p role="alert" className="text-sm text-red-700">
            {message}
          </p>
        )
      )}
    </div>
  );
}

function friendlyLikeError(error: unknown): string {
  if (!(error instanceof ApiError)) return "Could not save your like. Check your connection.";
  if (error.status === 403) return "Only traveller accounts can like posts.";
  if (error.status === 404) return "This post is no longer available.";
  return "Could not save your like. Please try again.";
}
