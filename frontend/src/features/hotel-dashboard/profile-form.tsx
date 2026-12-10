"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ImageUploader } from "@/components/media/image-uploader";
import { PlacePicker } from "@/features/hotels/place-picker";
import { apiFetch } from "@/lib/api";
import type { Place } from "@/lib/hotels/types";
import { Field, FormStatus, SELECT_CLASS, useAction } from "../moderator-dashboard/ui";
import { uploadImages } from "../moderator-dashboard/upload";
import type { Hotel } from "./types";

const FIELDS = ["name", "address", "cityId", "countryId", "description", "starClass", "amenities", "photoIds"];
const MAX_PHOTOS = 5;

export function HotelProfileForm({ hotel }: { hotel: Hotel }) {
  const [name, setName] = useState(hotel.name);
  const [address, setAddress] = useState(hotel.address);
  const [description, setDescription] = useState(hotel.description);
  const [starClass, setStarClass] = useState(String(hotel.starClass));
  const [amenities, setAmenities] = useState(hotel.amenities.join(", "));
  const [city, setCity] = useState<Place | null>(null);
  const [country, setCountry] = useState<Place | null>(null);
  const { busy, errors, done, run, fail } = useAction(FIELDS);
  const photoState = useAction(FIELDS);

  const patch = (body: object) => apiFetch(`/hotels/${hotel.id}`, { method: "PATCH", body: JSON.stringify(body) });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return fail({ name: "Enter the hotel name." });
    const moving = city || country;
    if (moving && city?.kind !== "city") return fail({ cityId: "Pick a city from the list." });
    if (moving && country?.kind !== "country") return fail({ countryId: "Pick a country from the list." });
    void run(
      () =>
        patch({
          ...(moving ? { cityId: city?.id, countryId: country?.id } : {}),
          name: name.trim(),
          address: address.trim(),
          description: description.trim(),
          starClass: Number(starClass),
          amenities: amenities.split(",").map((a) => a.trim()).filter(Boolean),
        }),
      "Hotel profile saved.",
    );
  }

  const ids = hotel.photos.map((p) => p.id);

  async function onPhotos(files: File[]) {
    const uploaded = await uploadImages(files);
    const ok = await photoState.run(() => patch({ photoIds: [...ids, ...uploaded.map((u) => u.id)] }), "Photos updated.");
    if (!ok) throw new Error("Images were uploaded but the hotel could not be updated.");
  }

  return (
    <div className="max-w-xl space-y-8">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Hotel name" htmlFor="h-name" error={errors.fields.name}>
          <Input id="h-name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.fields.name} />
        </Field>
        <Field label="Address" htmlFor="h-address" error={errors.fields.address}>
          <Input id="h-address" value={address} onChange={(e) => setAddress(e.target.value)} aria-invalid={!!errors.fields.address} />
        </Field>
        <Field label="City" htmlFor="h-city" error={errors.fields.cityId} hint="Leave city and country empty to keep the current location.">
          <PlacePicker inputId="h-city" value={city} onChange={setCity} inputClass={SELECT_CLASS} />
        </Field>
        <Field label="Country" htmlFor="h-country" error={errors.fields.countryId}>
          <PlacePicker inputId="h-country" value={country} onChange={setCountry} inputClass={SELECT_CLASS} />
        </Field>
        <Field label="Description" htmlFor="h-desc" error={errors.fields.description}>
          <Textarea id="h-desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} aria-invalid={!!errors.fields.description} />
        </Field>
        <Field label="Star class" htmlFor="h-star" error={errors.fields.starClass}>
          <select id="h-star" className={SELECT_CLASS} value={starClass} onChange={(e) => setStarClass(e.target.value)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>{n} star{n === 1 ? "" : "s"}</option>
            ))}
          </select>
        </Field>
        <Field label="Amenities" htmlFor="h-amen" error={errors.fields.amenities} hint="Separate with commas, e.g. wifi, pool, parking">
          <Input id="h-amen" value={amenities} onChange={(e) => setAmenities(e.target.value)} aria-invalid={!!errors.fields.amenities} />
        </Field>
        <FormStatus errors={errors} done={done} />
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save profile"}</Button>
      </form>

      <section className="space-y-3 border-t pt-4" aria-label="Photos">
        <h2 className="text-lg font-medium">Photos ({hotel.photos.length}/{MAX_PHOTOS})</h2>
        {hotel.photos.length === 0 && <p className="text-sm text-muted-foreground">No photos yet.</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {hotel.photos.map((photo) => (
            <li key={photo.id} className="space-y-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt={`${hotel.name} photo`} className="aspect-video w-full rounded border object-cover" />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={photoState.busy}
                onClick={() => void photoState.run(() => patch({ photoIds: ids.filter((id) => id !== photo.id) }), "Photo removed.")}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <FormStatus errors={photoState.errors} done={photoState.done} />
        <ImageUploader remaining={MAX_PHOTOS - hotel.photos.length} onUpload={onPhotos} disabled={photoState.busy} />
      </section>
    </div>
  );
}
