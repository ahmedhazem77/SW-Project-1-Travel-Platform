"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { ApiError, apiFetch } from "@/lib/api";
import {
  REPORT_DESCRIPTION_MAX,
  REPORT_REASONS,
  REPORTER_ROLES,
  TARGET_NAMES,
  type ReportReason,
  type ReportTargetType,
} from "@/lib/reports/rules";
import { currentPath, forgetViewer, loginHref, useViewer } from "@/lib/session/viewer";
import { cn } from "@/lib/utils";

type Outcome = { kind: "sent" | "already"; message: string } | null;

/**
 * GEN-09: "Report" button with its dialog, for posts, comments, hotel
 * reviews and itineraries. Drop it next to the content:
 *
 *   <ReportButton targetType="review" targetId={review.id} authorId={review.author.id} />
 *
 * Pass authorId when you know it: the button is then hidden on the viewer's
 * own content (the backend refuses those reports anyway). Hidden for admins,
 * who moderate directly. Logged-out visitors get a link to log in.
 */
export function ReportButton({
  targetType,
  targetId,
  authorId,
  className,
}: {
  targetType: ReportTargetType;
  targetId: string;
  authorId?: string;
  className?: string;
}) {
  const session = useViewer();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [description, setDescription] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);

  if (session.status === "loading") return null;
  if (session.status === "user") {
    const { viewer } = session;
    if (viewer.id === authorId) return null;
    if (!(REPORTER_ROLES as readonly string[]).includes(viewer.role)) return null;
  }

  const name = TARGET_NAMES[targetType];
  const needsDescription = reason === "other";
  const trimmed = description.trim();

  function onOpenChange(next: boolean) {
    if (sending) return;
    setOpen(next);
    if (next) setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason) {
      setError("Choose a reason.");
      return;
    }
    if (needsDescription && !trimmed) {
      setError('Please describe the problem when you choose "Something else".');
      return;
    }
    setSending(true);
    setError(null);
    try {
      await apiFetch("/reports", {
        method: "POST",
        body: JSON.stringify({
          targetType,
          targetId,
          reason,
          ...(trimmed ? { description: trimmed } : {}),
        }),
      });
      setOutcome({ kind: "sent", message: "Thank you. A moderator will review this report." });
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        setOutcome({ kind: "already", message: `You have already reported this ${name}.` });
      } else {
        if (caught instanceof ApiError && caught.status === 401) forgetViewer();
        setError(friendlyReportError(caught, name));
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className={cn("text-muted-foreground", className)}
            disabled={outcome !== null}
          />
        }
      >
        <Flag aria-hidden="true" />
        {outcome ? "Reported" : "Report"}
        <span className="sr-only"> this {name}</span>
      </DialogTrigger>
      <DialogContent showCloseButton={!sending}>
        <DialogHeader>
          <DialogTitle>Report this {name}</DialogTitle>
          <DialogDescription>
            Reports are private. Moderators check whether the {name} breaks the community rules.
          </DialogDescription>
        </DialogHeader>

        {session.status === "guest" ? (
          <>
            <p className="text-sm">You need to be logged in to report content.</p>
            <DialogFooter>
              <Link href={loginHref(currentPath())} className="text-sm font-medium text-primary hover:underline">
                Log in
              </Link>
            </DialogFooter>
          </>
        ) : outcome ? (
          <>
            <p
              role="status"
              className={cn(
                "rounded-lg border p-3 text-sm",
                outcome.kind === "sent"
                  ? "border-green-200 bg-green-50 text-green-800"
                  : "border-amber-200 bg-amber-50 text-amber-900",
              )}
            >
              {outcome.message}
            </p>
            <DialogFooter showCloseButton />
          </>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            <fieldset className="grid gap-2" disabled={sending}>
              <legend className="mb-1 text-sm font-medium">Reason</legend>
              {REPORT_REASONS.map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="reason"
                    value={option.value}
                    checked={reason === option.value}
                    onChange={() => setReason(option.value)}
                    className="size-4 accent-primary"
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
            <div className="grid gap-1.5">
              <Label htmlFor={`report-${targetId}-details`}>
                Details {needsDescription ? "(required)" : "(optional)"}
              </Label>
              <Textarea
                id={`report-${targetId}-details`}
                value={description}
                maxLength={REPORT_DESCRIPTION_MAX}
                required={needsDescription}
                disabled={sending}
                rows={3}
                onChange={(e) => setDescription(e.target.value)}
              />
              <p className="text-right text-xs text-muted-foreground">
                {description.length}/{REPORT_DESCRIPTION_MAX}
              </p>
            </div>
            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {error}
              </p>
            )}
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" disabled={sending} />}>
                Cancel
              </DialogClose>
              <Button type="submit" disabled={sending}>
                {sending ? "Sending…" : "Send report"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function friendlyReportError(error: unknown, name: string): string {
  if (!(error instanceof ApiError)) return "Check your connection and try again.";
  switch (error.status) {
    case 400:
      return error.message;
    case 401:
      return "Your session has ended. Please log in again.";
    case 403:
      return /own/i.test(error.message)
        ? "You cannot report your own content."
        : "Your account type cannot send reports.";
    case 404:
      return `This ${name} is no longer available.`;
    default:
      return "The server had a problem. Please try again in a moment.";
  }
}
