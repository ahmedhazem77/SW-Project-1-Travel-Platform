"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api";

type ContentType = "post" | "comment" | "review" | "itinerary";
type Action = "hide" | "delete";

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

export function ContentModerationForm() {
  const [type, setType] = useState<ContentType>("post");
  const [contentId, setContentId] = useState("");
  const [idError, setIdError] = useState<string | null>(null);

  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function request(action: Action, e?: FormEvent) {
    e?.preventDefault();
    setSuccess(null);
    if (!OBJECT_ID_REGEX.test(contentId.trim())) {
      setIdError("Enter the content ID (24 characters)");
      return;
    }
    setIdError(null);
    setDialogError(null);
    setPending(action);
  }

  function onOpenChange(open: boolean) {
    if (busy) return;
    if (!open) {
      setPending(null);
      setDialogError(null);
    }
  }

  async function confirm() {
    if (!pending || busy) return;
    const id = contentId.trim();
    setBusy(true);
    setDialogError(null);
    try {
      if (pending === "hide") {
        await apiFetch(`/admin/content/${type}/${id}/hide`, { method: "PATCH" });
      } else {
        await apiFetch(`/admin/content/${type}/${id}`, { method: "DELETE" });
      }
      setSuccess(
        `${type} ${id.slice(-6)} ${pending === "hide" ? "hidden" : "deleted"}.`,
      );
      setPending(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign("/login?next=/admin/reports");
        return;
      }
      setDialogError(
        err instanceof ApiError
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form
        onSubmit={(e) => request("hide", e)}
        noValidate
        className="space-y-4"
      >
        <div className="space-y-2">
          <Label htmlFor="content-type">Content type</Label>
          <select
            id="content-type"
            className={SELECT_CLASS}
            value={type}
            onChange={(e) => {
              setType(e.target.value as ContentType);
              setSuccess(null);
            }}
          >
            <option value="post">Post</option>
            <option value="comment">Comment</option>
            <option value="review">Review</option>
            <option value="itinerary">Itinerary</option>
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="content-id">Content ID</Label>
          <Input
            id="content-id"
            value={contentId}
            onChange={(e) => {
              setContentId(e.target.value);
              setSuccess(null);
            }}
            placeholder="24-character ID"
            autoComplete="off"
            className="font-mono"
            aria-invalid={idError ? true : undefined}
            aria-describedby={idError ? "content-id-error" : undefined}
          />
          {idError && (
            <p
              id="content-id-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {idError}
            </p>
          )}
        </div>

        {success && (
          <p role="status" className="text-sm text-green-700">
            {success}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="outline">
            Hide
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => request("delete")}
          >
            Delete
          </Button>
        </div>
      </form>

      <Dialog open={pending !== null} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pending === "delete" ? "Delete" : "Hide"} this {type}?
            </DialogTitle>
            <DialogDescription>
              {pending === "delete"
                ? "It is permanently deleted. This cannot be undone."
                : "It will be visible only to its author and admins."}
            </DialogDescription>
          </DialogHeader>

          <p className="break-all font-mono text-sm text-muted-foreground">
            {contentId.trim()}
          </p>

          {dialogError && (
            <p role="alert" className="text-sm text-destructive">
              {dialogError}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirm}
              disabled={busy}
            >
              {busy
                ? "Saving..."
                : pending === "delete"
                  ? "Yes, delete"
                  : "Yes, hide"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}