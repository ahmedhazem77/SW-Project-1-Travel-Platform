"use client";

import { PlannerIcon } from "./planner-ui";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import {
  addActivity, updateActivity, deleteActivity, uploadActivityImages, deleteActivityImage,
  type Activity, type ActivityInput,
} from "./activity-api";
import type { Itinerary, ItineraryDay } from "./types";

const field = "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const button = "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border bg-background px-3 text-xs font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";
const primary = "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";
const currencies = ["AED", "EGP", "EUR", "GBP", "JPY", "SAR", "USD"] as const;
const digits = (currency: string) => currency === "JPY" ? 0 : 2;
const formatCost = (amount: number, currency: string) => (amount / 10 ** digits(currency)).toFixed(digits(currency));
type Draft = { id: string | null; title: string; description: string; time: string; cost: string; currency: string };
type Props = {
  itineraryId: string;
  day: ItineraryDay;
  disabled: boolean;
  mutate: (action: () => Promise<Itinerary>, message: string) => Promise<boolean>;
};

function toMinor(value: string, currency: string): number | undefined {
  if (!value.trim()) return undefined;
  const precision = digits(currency);
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return NaN;
  const [whole, fraction = ""] = value.trim().split(".");
  if (fraction.length > precision) return NaN;
  const minor = Number(whole) * 10 ** precision + Number(fraction.padEnd(precision, "0"));
  return Number.isSafeInteger(minor) ? minor : NaN;
}

export function ActivityEditor({ itineraryId, day, disabled, mutate }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const activities = day.activities as Activity[];
  const prefix = `activity-${day._id}`;

  function open(activity?: Activity) {
    setError("");
    setDraft({ id: activity?._id ?? null, title: activity?.title ?? "", description: activity?.description ?? "",
      time: activity?.time ?? "", cost: typeof activity?.costMinor === "number" ? formatCost(activity.costMinor, activity.costCurrency ?? "EGP") : "", currency: activity?.costCurrency ?? "EGP" });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || disabled) return;
    setError("");
    const title = draft.title.trim();
    const minor = toMinor(draft.cost, draft.currency);
    if (!title || title.length > 150) { setError("Enter a name of 1-150 characters."); return; }
    if (draft.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time)) { setError("Enter a valid time."); return; }
    if (minor !== undefined && (!Number.isSafeInteger(minor) || minor < 0)) { setError("Enter a non-negative amount with the correct decimal places for the currency."); return; }
    const existing = activities.find(activity => activity._id === draft.id);
    const input: ActivityInput = { title, description: draft.description.trim() };
    if (draft.time) input.time = draft.time;
    else if (existing?.time) input.time = null;
    if (minor !== undefined) { input.costMinor = minor; input.costCurrency = draft.currency; }
    else if (typeof existing?.costMinor === "number") { input.costMinor = 0; input.costCurrency = existing.costCurrency ?? draft.currency; }
    const id = draft.id;
    const ok = await mutate(() => id ? updateActivity(itineraryId, day._id, id, input) : addActivity(itineraryId, day._id, input), id ? "Activity updated." : "Activity added.");
    if (ok) setDraft(null);
  }
  async function upload(activity: Activity, files: File[]) {
    setError("");
    if (disabled || !files.length) return;
    if (files.length + (activity.images?.length ?? 0) > 5) { setError("Maximum five images per activity."); return; }
    if (files.some(file => !/\.(jpe?g|png)$/i.test(file.name) || !["image/jpeg", "image/png"].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setError("Choose JPG or PNG files no larger than 5 MB each."); return;
    }
    setUploadingId(activity._id);
    try { await mutate(() => uploadActivityImages(itineraryId, day._id, activity._id, files), "Activity images uploaded."); }
    finally { setUploadingId(null); }
  }
  return <section className="space-y-3" aria-label={`Activities for day ${day.order}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-sm font-semibold">Activities</h5><button type="button" className={button} disabled={disabled || !!draft} onClick={() => open()}><PlannerIcon name="plus" /> Add activity</button></div>
    {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {draft && <form className="space-y-4 rounded-xl border bg-muted/20 p-4" onSubmit={submit}>
      <p className="font-semibold">{draft.id ? "Edit activity" : "Plan an activity"}</p>
      <fieldset className="space-y-3" disabled={disabled}>
        <div className="space-y-1"><label htmlFor={`${prefix}-title`} className="text-sm font-medium">Name</label><input id={`${prefix}-title`} className={field} required maxLength={150} value={draft.title} placeholder="e.g. Explore the old town" onChange={e => setDraft({...draft, title:e.target.value})} /></div>
        <div className="space-y-1"><label htmlFor={`${prefix}-description`} className="text-sm font-medium">Description (optional)</label><textarea id={`${prefix}-description`} className={field} rows={2} value={draft.description} onChange={e => setDraft({...draft, description:e.target.value})} /></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="min-w-0 space-y-1"><label htmlFor={`${prefix}-time`} className="text-sm font-medium">Time (optional)</label><input id={`${prefix}-time`} className={field} type="time" value={draft.time} onChange={e => setDraft({...draft, time:e.target.value})} /></div>
          <div className="min-w-0 space-y-1"><label htmlFor={`${prefix}-cost`} className="text-sm font-medium">Cost (optional)</label><input id={`${prefix}-cost`} className={field} type="number" min="0" step={digits(draft.currency) ? "0.01" : "1"} value={draft.cost} onChange={e => setDraft({...draft, cost:e.target.value})} placeholder="0.00" /></div>
          <div className="min-w-0 space-y-1"><label htmlFor={`${prefix}-currency`} className="text-sm font-medium">Currency</label><select id={`${prefix}-currency`} className={field} value={draft.currency} onChange={e => setDraft({...draft, currency:e.target.value})}>{currencies.map(currency => <option key={currency}>{currency}</option>)}</select></div>
        </div>
        {draft.id && <p className="text-xs text-muted-foreground">Clearing an existing cost sets its contribution to zero.</p>}
        <div className="flex flex-wrap justify-end gap-2"><button type="button" className={button} onClick={() => {setDraft(null);setError("");}}>Cancel</button><button type="submit" className={primary}>Save activity</button></div>
      </fieldset>
    </form>}
    {!activities.length && !draft && <div className="flex items-center gap-3 rounded-xl border border-dashed p-4"><PlannerIcon name="list" className="size-5 shrink-0 text-muted-foreground"/><p className="text-sm text-muted-foreground">Nothing planned yet. Add an activity to build your day.</p></div>}
    {activities.map(activity => <article key={activity._id} className="space-y-3 rounded-xl bg-muted/45 p-3 sm:p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-background text-muted-foreground"><PlannerIcon name="pin" className="size-5"/></span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="break-words text-sm font-semibold sm:text-base">{activity.title}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {activity.time && <span className="inline-flex items-center gap-1"><PlannerIcon name="clock" />{activity.time}</span>}
            {typeof activity.costMinor === "number" && activity.costCurrency && <span className="font-semibold tabular-nums text-foreground">{activity.costCurrency} {formatCost(activity.costMinor, activity.costCurrency)}</span>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" className={`${button} px-2`} title="Edit activity" aria-label={`Edit ${activity.title}`} disabled={disabled || !!draft} onClick={() => open(activity)}><PlannerIcon name="edit" /></button>
          <button type="button" className={`${button} px-2 text-destructive`} title="Delete activity" aria-label={`Delete ${activity.title}`} disabled={disabled || !!draft} onClick={() => {if(window.confirm(`Delete "${activity.title}" and its images?`)) void mutate(() => deleteActivity(itineraryId, day._id, activity._id), "Activity deleted.");}}><PlannerIcon name="trash" /></button>
        </div>
      </div>
      {activity.description && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{activity.description}</p>}
      {!!activity.images?.length && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{activity.images.map(image => <div key={image._id} className="relative overflow-hidden rounded-lg border bg-background">
        {image.url.startsWith("/api/media/") ? <Image src={image.url} unoptimized alt={`Image of ${activity.title}`} width={240} height={160} className="aspect-[3/2] w-full object-cover" /> : <p className="p-3 text-xs">Image preview unavailable</p>}
        <button type="button" className="absolute right-1 top-1 grid size-8 place-items-center rounded-md border bg-background text-destructive shadow-sm disabled:opacity-50" title="Remove image" aria-label={`Remove image from ${activity.title}`} disabled={disabled || !!draft} onClick={() => {if(window.confirm("Remove this image?")) void mutate(() => deleteActivityImage(itineraryId, day._id, activity._id, image._id), "Image removed.");}}><PlannerIcon name="trash" /></button>
      </div>)}</div>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
        <p className="text-xs text-muted-foreground">{activity.images?.length ?? 0}/5 photos <span className="hidden sm:inline">- JPG or PNG, up to 5 MB each</span></p>
        {(activity.images?.length ?? 0) < 5 && <label className={`${button} cursor-pointer focus-within:ring-2 focus-within:ring-ring ${disabled || !!draft || uploadingId !== null ? "pointer-events-none opacity-50" : ""}`}>
          <PlannerIcon name="image" />{uploadingId === activity._id ? "Uploading..." : "Add photos"}
          <input id={`${prefix}-${activity._id}-images`} aria-label={`Attach images to ${activity.title} (JPG or PNG, up to 5 MB each)`} type="file" multiple accept="image/jpeg,image/png,.jpg,.jpeg,.png" className="sr-only" disabled={disabled || !!draft || uploadingId !== null} onChange={e => {const files = Array.from(e.target.files ?? []); e.target.value = ""; void upload(activity,files);}} />
        </label>}
      </div>
    </article>)}
  </section>;
}
