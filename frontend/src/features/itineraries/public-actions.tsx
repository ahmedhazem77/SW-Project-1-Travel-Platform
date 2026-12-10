"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Copy, Flag, Link2 } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { cloneItinerary } from "./api";

const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border bg-background px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const reasons = [
  ["spam", "Spam"], ["harassment", "Harassment"], ["hate_speech", "Hate speech"],
  ["inappropriate", "Inappropriate content"], ["misinformation", "Misinformation"], ["other", "Other"],
] as const;
type Reason = (typeof reasons)[number][0];
type Viewer = { _id?: string; id?: string; role: string };

export function PublicActions({ itineraryId, ownerId }: { itineraryId: string; ownerId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<"loading" | "signed-in" | "guest" | "error">("loading");
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [busy, setBusy] = useState<"clone" | "report" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState<Reason | "">("");
  const [description, setDescription] = useState("");
  const [reportError, setReportError] = useState("");
  const [reported, setReported] = useState(false);
  const viewerId = viewer?._id ?? viewer?.id;
  const canReport = session === "signed-in" && !!viewerId && viewerId !== ownerId && !!viewer && ["traveler", "airline_moderator", "hotel_moderator"].includes(viewer.role);
  useEffect(() => {
    let active = true;
    apiFetch<Viewer>("/auth/me").then(result => {
      if (active) { setViewer(result); setSession("signed-in"); }
    }).catch((err: unknown) => {
      if (active) setSession(err instanceof ApiError && err.status === 401 ? "guest" : "error");
    });
    return () => { active = false; };
  }, []);
  async function share() {
    setNotice(""); setError("");
    try {
      await navigator.clipboard.writeText(window.location.origin + `/itineraries/public/${encodeURIComponent(itineraryId)}`);
      setNotice("Public link copied.");
    } catch { setError("Could not copy the link. Copy the address from your browser instead."); }
  }
  async function clone() {
    if (busy || session !== "signed-in") return;
    setBusy("clone"); setNotice(""); setError("");
    try {
      const result = await cloneItinerary(itineraryId);
      router.push(`/itineraries/${encodeURIComponent(result._id)}`);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { setSession("guest"); setReportOpen(false); }
      setError(err instanceof Error ? err.message : "Unable to clone this itinerary.");
    } finally { setBusy(null); }
  }
  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canReport || reported) return;
    setReportError(""); setError(""); setNotice("");
    const text = description.trim();
    if (!reason) { setReportError("Select a report reason."); return; }
    if (reason === "other" && !text) { setReportError("Enter a description when selecting Other."); return; }
    if (text.length > 500) { setReportError("Description must be at most 500 characters."); return; }
    setBusy("report");
    try {
      await apiFetch<unknown>("/reports", {
        method: "POST",
        body: JSON.stringify({ targetType: "itinerary", targetId: itineraryId, reason, ...(text ? { description: text } : {}) }),
      });
      setReported(true); setReportOpen(false); setNotice("Report submitted for moderation.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setReported(true); setReportOpen(false); setNotice("You have already reported this itinerary.");
      } else if (err instanceof ApiError && err.status === 401) {
        setSession("guest"); setReportOpen(false); setError("Your session expired. Sign in and try again.");
      } else {
        setReportError(err instanceof Error ? err.message : "Unable to submit report. Try again.");
      }
    } finally { setBusy(null); }
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={button} onClick={share}><Link2 className="size-4" aria-hidden="true"/> Copy link</button>
      {session === "signed-in" && <button type="button" disabled={!!busy || reportOpen} onClick={clone} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"><Copy className="size-4" aria-hidden="true"/>{busy === "clone" ? "Cloning..." : "Clone itinerary"}</button>}
      {canReport && <button type="button" className={`${button} text-muted-foreground`} disabled={!!busy || reported} aria-expanded={reportOpen} onClick={() => { setReportOpen(value => !value); setReportError(""); setNotice(""); setError(""); }}><Flag className="size-4" aria-hidden="true"/>{reported ? "Reported" : "Report itinerary"}</button>}
    </div>
    {canReport && reportOpen && !reported && <form onSubmit={submitReport} className="max-w-xl space-y-3 rounded-xl border bg-background p-4" aria-label="Report itinerary">
      <h2 className="font-semibold">Report this itinerary</h2>
      <p className="text-sm text-muted-foreground">Choose the reason for reporting this content. A moderator will review your report.</p>
      <fieldset disabled={!!busy} className="space-y-3">
        <div className="space-y-1"><label htmlFor="itinerary-report-reason" className="block text-sm font-medium">Reason</label><select id="itinerary-report-reason" className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" required value={reason} onChange={event => {setReason(event.target.value as Reason | ""); setReportError("");}}><option value="">Select a reason</option>{reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="space-y-1"><label htmlFor="itinerary-report-description" className="block text-sm font-medium">Details {reason === "other" ? "(required)" : "(optional)"}</label><textarea id="itinerary-report-description" className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" rows={3} maxLength={500} required={reason === "other"} value={description} onChange={event => setDescription(event.target.value)} aria-describedby="itinerary-report-limit"/><p id="itinerary-report-limit" className="text-xs text-muted-foreground">{description.length}/500 characters</p></div>
        {reportError && <p role="alert" className="text-sm text-destructive">{reportError}</p>}
        <div className="flex flex-wrap gap-2"><button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{busy === "report" ? "Submitting..." : "Submit report"}</button><button type="button" className={button} onClick={() => {setReportOpen(false);setReportError("");}}>Cancel</button></div>
      </fieldset>
    </form>}
    {session === "guest" && <p className="text-sm text-muted-foreground"><Link href={`/login?next=${encodeURIComponent(pathname)}`} className="font-medium text-primary underline-offset-4 hover:underline">Sign in</Link> to clone or report this itinerary.</p>}
    {session === "error" && <p className="text-xs text-muted-foreground">Unable to check your session. Refresh to retry.</p>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
