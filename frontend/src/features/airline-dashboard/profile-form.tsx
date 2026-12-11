"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImageUploader } from "@/components/media/image-uploader";
import { apiFetch } from "@/lib/api";
import { Field, FormStatus, useAction } from "../moderator-dashboard/ui";
import { uploadImages } from "../moderator-dashboard/upload";
import type { Airline } from "./types";

const FIELDS = ["name", "code", "logoUrl"];

export function AirlineProfileForm({ airline }: { airline: Airline }) {
  const [name, setName] = useState(airline.name);
  const [code, setCode] = useState(airline.code);
  const [logoUrl, setLogoUrl] = useState(airline.logoUrl ?? "");
  const { busy, errors, done, run, fail } = useAction(FIELDS);

  function save(next: { name?: string; code?: string; logoUrl?: string }, message: string) {
    return run(
      () => apiFetch(`/airlines/${airline.id}`, { method: "PATCH", body: JSON.stringify(next) }),
      message,
    );
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return fail({ name: "Enter the airline name." });
    const body: { name: string; code: string; logoUrl?: string } = { name: name.trim(), code: code.trim() };
    if (logoUrl.trim()) body.logoUrl = logoUrl.trim();
    void save(body, "Profile saved.");
  }

  async function onLogo(files: File[]) {
    const [image] = await uploadImages(files.slice(0, 1));
    const url = new URL(image.url, window.location.origin).toString();
    setLogoUrl(url);
    const ok = await save({ logoUrl: url }, "Logo updated.");
    if (!ok) throw new Error("Logo saved to the media library, but the profile update failed.");
  }

  return (
    <div className="max-w-xl space-y-6">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Airline name" htmlFor="al-name" error={errors.fields.name}>
          <Input id="al-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.fields.name} maxLength={100} />
        </Field>
        <Field label="Airline code" htmlFor="al-code" error={errors.fields.code} hint="2 to 3 letters or digits, e.g. MS">
          <Input id="al-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-invalid={!!errors.fields.code} maxLength={3} />
        </Field>
        <Field label="Logo URL" htmlFor="al-logo" error={errors.fields.logoUrl}>
          <Input id="al-logo" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} aria-invalid={!!errors.fields.logoUrl} />
        </Field>
        <FormStatus errors={errors} done={done} />
        <Button type="submit" disabled={busy}>
          {busy ? "Saving..." : "Save profile"}
        </Button>
      </form>

      <div className="space-y-2 border-t pt-4">
        <p className="text-sm font-medium">Upload a logo</p>
        {logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt={`${airline.name} logo`} className="h-16 w-auto rounded border bg-muted object-contain p-1" />
        )}
        <ImageUploader remaining={1} onUpload={onLogo} disabled={busy} />
      </div>
    </div>
  );
}
