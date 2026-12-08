"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import {
  addActivity, updateActivity, deleteActivity, uploadActivityImages, deleteActivityImage,
  type Activity, type ActivityInput,
} from "./activity-api";
import type { Itinerary, ItineraryDay } from "./types";

const field = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";
const button = "inline-flex h-9 shrink-0 items-center justify-center rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
const primary = "rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";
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
  return <section className="space-y-3 border-t pt-4" aria-label={`Activities for day ${day.order}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="font-medium">Activities ({activities.length})</h5><button type="button" className={button} disabled={disabled || !!draft} onClick={() => open()}>Add activity</button></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {draft && <form className="space-y-3 rounded-lg border bg-background p-3" onSubmit={submit}>
      <p className="font-medium">{draft.id ? "Edit activity" : "New activity"}</p>
      <fieldset className="space-y-3" disabled={disabled}>
        <div><label htmlFor={`${prefix}-title`} className="text-sm font-medium">Name</label><input id={`${prefix}-title`} className={field} required maxLength={150} value={draft.title} onChange={e => setDraft({...draft, title:e.target.value})} /></div>
        <div><label htmlFor={`${prefix}-description`} className="text-sm font-medium">Description (optional)</label><textarea id={`${prefix}-description`} className={field} rows={2} value={draft.description} onChange={e => setDraft({...draft, description:e.target.value})} /></div>
        <div><label htmlFor={`${prefix}-time`} className="text-sm font-medium">Time (optional)</label><input id={`${prefix}-time`} className={field} type="time" value={draft.time} onChange={e => setDraft({...draft, time:e.target.value})} /></div>
        <div className="grid gap-2 sm:grid-cols-2"><div><label htmlFor={`${prefix}-cost`} className="text-sm font-medium">Cost (optional)</label><input id={`${prefix}-cost`} className={field} type="number" min="0" step={digits(draft.currency) ? "0.01" : "1"} value={draft.cost} onChange={e => setDraft({...draft, cost:e.target.value})} placeholder="0.00" /></div><div><label htmlFor={`${prefix}-currency`} className="text-sm font-medium">Currency</label><select id={`${prefix}-currency`} className={field} value={draft.currency} onChange={e => setDraft({...draft, currency:e.target.value})}>{currencies.map(currency => <option key={currency}>{currency}</option>)}</select></div></div>
        {draft.id && <p className="text-xs text-muted-foreground">Clearing an existing cost sets its contribution to zero.</p>}
        <div className="flex gap-2"><button type="submit" className={primary}>Save activity</button><button type="button" className={button} onClick={() => {setDraft(null);setError("");}}>Cancel</button></div>
      </fieldset>
    </form>}
    {!activities.length && !draft && <p className="text-sm text-muted-foreground">No activities planned yet.</p>}
    {activities.map(activity => <div key={activity._id} className="space-y-3 rounded-lg bg-muted/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="break-words font-semibold">{activity.title}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {activity.time && <span className="rounded-md bg-background px-2 py-1 text-muted-foreground">{activity.time}</span>}
            {typeof activity.costMinor === "number" && activity.costCurrency && <span className="rounded-md bg-background px-2 py-1 font-semibold text-foreground">{activity.costCurrency} {formatCost(activity.costMinor, activity.costCurrency)}</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button type="button" className={button} aria-label={`Edit ${activity.title}`} disabled={disabled || !!draft} onClick={() => open(activity)}>Edit</button>
          <button type="button" className={`${button} text-destructive`} aria-label={`Delete ${activity.title}`} disabled={disabled || !!draft} onClick={() => {if(window.confirm(`Delete "${activity.title}" and its images?`)) void mutate(() => deleteActivity(itineraryId, day._id, activity._id), "Activity deleted.");}}>Delete</button>
        </div>
      </div>
      {activity.description && <p className="whitespace-pre-wrap break-words text-sm">{activity.description}</p>}
      <p className="text-xs text-muted-foreground">Images ({activity.images?.length ?? 0}/5) - JPG or PNG, up to 5 MB each</p>
      {!!activity.images?.length && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{activity.images.map(image => <div key={image._id} className="space-y-1 rounded border p-2">
        {image.url.startsWith("/api/media/") ? <Image src={image.url} unoptimized alt={`Image of ${activity.title}`} width={240} height={160} className="h-24 w-full rounded object-cover" /> : <p className="text-xs">Image preview unavailable</p>}
        <button type="button" className="text-xs text-destructive underline disabled:opacity-50" disabled={disabled || !!draft} onClick={() => {if(window.confirm("Remove this image?")) void mutate(() => deleteActivityImage(itineraryId, day._id, activity._id, image._id), "Image removed.");}}>Remove image</button>
      </div>)}</div>}
      {(activity.images?.length ?? 0) < 5 && <div><label className="block text-xs font-medium" htmlFor={`${prefix}-${activity._id}-images`}>{uploadingId === activity._id ? "Uploading..." : "Attach images"}</label><input id={`${prefix}-${activity._id}-images`} type="file" multiple accept="image/jpeg,image/png,.jpg,.jpeg,.png" className="mt-1 block w-full text-xs text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-xs file:font-medium file:text-primary-foreground disabled:opacity-50" disabled={disabled || !!draft || uploadingId !== null} onChange={e => {const files = Array.from(e.target.files ?? []); e.target.value = ""; void upload(activity,files);}} /></div>}
    </div>)}
  </section>;
}
