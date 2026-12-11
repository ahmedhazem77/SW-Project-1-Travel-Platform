"use client";

import { useId, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";

/** Upload rules shared by every module (GEN-08): JPEG or PNG, at most 5 MB each. */
export const IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png"] as const;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Checks files before upload. Returns a message, or null when all are fine. */
export function checkImages(files: File[], remaining: number): string | null {
  if (files.length === 0) return "Choose at least one image.";
  if (files.length > remaining) {
    return remaining === 0
      ? "This item already has the maximum number of images."
      : `You can add ${remaining} more ${remaining === 1 ? "image" : "images"}.`;
  }
  for (const file of files) {
    const name = file.name.toLowerCase();
    const extensionOk = IMAGE_EXTENSIONS.some((ext) => name.endsWith(ext));
    if (!(IMAGE_TYPES as readonly string[]).includes(file.type) || !extensionOk) {
      return `"${file.name}" is not a JPEG or PNG image.`;
    }
    if (file.size > IMAGE_MAX_BYTES) return `"${file.name}" is larger than 5 MB.`;
  }
  return null;
}

/** Friendly text for a failed upload (400 / 413 / 415 from the media rules). */
export function uploadErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "The upload failed. Check your connection and try again.";
  switch (error.status) {
    case 400:
    case 409:
      return error.message;
    case 413:
      return "An image is too large. Each image can be at most 5 MB.";
    case 415:
      return "Only JPEG and PNG images can be uploaded, and the file must really be that type.";
    case 401:
      return "Your session has ended. Please log in again.";
    case 403:
      return "You cannot add images here.";
    default:
      return "The server had a problem with the upload. Please try again.";
  }
}

/**
 * Reusable image picker for posts, hotels and activities. It checks the
 * files, then hands them to `onUpload`, which sends them to the module's own
 * endpoint (for example POST /posts/:id/images with the field "images").
 * `onUpload` should throw the ApiError on failure; its message is shown.
 */
export function ImageUploader({
  remaining,
  onUpload,
  disabled = false,
}: {
  remaining: number;
  onUpload: (files: File[]) => Promise<void>;
  disabled?: boolean;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function onChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ""; // allow choosing the same file again
    setDone(null);
    const problem = checkImages(files, remaining);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setUploading(true);
    try {
      await onUpload(files);
      setDone(files.length === 1 ? "Image added." : `${files.length} images added.`);
    } catch (caught) {
      setError(uploadErrorMessage(caught));
    } finally {
      setUploading(false);
    }
  }

  const full = remaining <= 0;

  return (
    <div className="grid gap-2">
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={[...IMAGE_TYPES, ...IMAGE_EXTENSIONS].join(",")}
        multiple
        className="sr-only"
        onChange={onChange}
        disabled={disabled || uploading || full}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => input.current?.click()}
          disabled={disabled || uploading || full}
        >
          <ImagePlus aria-hidden="true" />
          {uploading ? "Uploading…" : "Add images"}
        </Button>
        <p className="text-sm text-muted-foreground">
          {full
            ? "Image limit reached. Remove one to add another."
            : `JPEG or PNG, up to 5 MB each. ${remaining} more allowed.`}
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-green-700">
          {done}
        </p>
      )}
    </div>
  );
}
