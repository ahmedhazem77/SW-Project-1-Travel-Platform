"use client";

import { useState, type SyntheticEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PlacePicker } from "@/features/hotels/place-picker";
import { ApiError, apiFetch } from "@/lib/api";
import type { Place } from "@/lib/hotels/types";

type Kind = "airline" | "hotel";
type Errors = Record<string, string>;

const FIELD =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function CreateProviderForm() {
  const [kind, setKind] = useState<Kind>("airline");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ kind: Kind; id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [city, setCity] = useState<Place | null>(null);
  const [country, setCountry] = useState<Place | null>(null);

  async function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const next: Errors = {};
    let body: Record<string, unknown>;

    if (kind === "airline") {
      if (!text("name")) next.name = "Enter the airline name";
      if (!/^[A-Za-z0-9]{2,3}$/.test(text("code"))) next.code = "Code must be 2-3 letters or digits";
      body = { name: text("name"), code: text("code").toUpperCase() };
      if (text("logoUrl")) body.logoUrl = text("logoUrl");
    } else {
      if (!text("name")) next.name = "Enter the hotel name";
      if (!text("address")) next.address = "Enter the address";
      if (!city || city.kind !== "city") next.city = "Pick a city from the list";
      if (!country || country.kind !== "country") next.country = "Pick a country from the list";
      const star = Number(text("starClass"));
      if (!Number.isInteger(star) || star < 1 || star > 5) next.starClass = "Star class must be 1-5";
      if (!text("timeZone")) next.timeZone = "Enter an IANA time zone, e.g. Africa/Cairo";
      if (!TIME_RE.test(text("checkInTime"))) next.checkInTime = "Use HH:MM";
      if (!TIME_RE.test(text("checkOutTime"))) next.checkOutTime = "Use HH:MM";
      body = {
        name: text("name"),
        address: text("address"),
        description: text("description"),
        cityId: city?.id,
        countryId: country?.id,
        photoIds: [],
        starClass: Number(text("starClass")),
        amenities: text("amenities").split(",").map((a) => a.trim()).filter(Boolean),
        timeZone: text("timeZone"),
        checkInTime: text("checkInTime"),
        checkOutTime: text("checkOutTime"),
        tiers: [{ daysBefore: 0, refundPercent: 0 }],
      };
    }

    setErrors(next);
    setFormError(null);
    setCreated(null);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      const res = await apiFetch<{ id?: string; _id?: string }>(
        kind === "airline" ? "/airlines" : "/hotels",
        { method: "POST", body: JSON.stringify(body) },
      );
      setCreated({ kind, id: String(res.id ?? res._id ?? ""), name: String(body.name) });
      e.currentTarget.reset();
      setCity(null);
      setCountry(null);
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "Could not create the provider.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field id="provider-kind" label="Provider type">
        <select
          id="provider-kind"
          className={FIELD}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as Kind);
            setErrors({});
            setFormError(null);
            setCreated(null);
          }}
        >
          <option value="airline">Airline</option>
          <option value="hotel">Hotel</option>
        </select>
      </Field>

      <Field id="provider-name" label="Name" error={errors.name}>
        <Input id="provider-name" name="name" maxLength={100} />
      </Field>

      {kind === "airline" ? (
        <>
          <Field id="provider-code" label="Airline code (2-3 characters)" error={errors.code}>
            <Input id="provider-code" name="code" maxLength={3} />
          </Field>
          <Field id="provider-logo" label="Logo URL (optional)" error={errors.logoUrl}>
            <Input id="provider-logo" name="logoUrl" type="url" />
          </Field>
        </>
      ) : (
        <>
          <Field id="hotel-address" label="Address" error={errors.address}>
            <Input id="hotel-address" name="address" />
          </Field>
          <Field id="hotel-description" label="Description">
            <Input id="hotel-description" name="description" />
          </Field>
          <Field id="hotel-city" label="City" error={errors.city}>
            <PlacePicker inputId="hotel-city" value={city} onChange={setCity} inputClass={FIELD} />
          </Field>
          <Field id="hotel-country" label="Country" error={errors.country}>
            <PlacePicker inputId="hotel-country" value={country} onChange={setCountry} inputClass={FIELD} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="hotel-star" label="Star class (1-5)" error={errors.starClass}>
              <Input id="hotel-star" name="starClass" type="number" min={1} max={5} defaultValue={3} />
            </Field>
            <Field id="hotel-tz" label="Time zone" error={errors.timeZone}>
              <Input id="hotel-tz" name="timeZone" defaultValue="Africa/Cairo" />
            </Field>
            <Field id="hotel-in" label="Check-in time" error={errors.checkInTime}>
              <Input id="hotel-in" name="checkInTime" defaultValue="14:00" />
            </Field>
            <Field id="hotel-out" label="Check-out time" error={errors.checkOutTime}>
              <Input id="hotel-out" name="checkOutTime" defaultValue="12:00" />
            </Field>
          </div>
          <Field id="hotel-amenities" label="Amenities (comma separated)">
            <Input id="hotel-amenities" name="amenities" placeholder="wifi, pool" />
          </Field>
          <p className="text-xs text-muted-foreground">
            The hotel moderator sets photos and cancellation tiers afterwards.
          </p>
        </>
      )}

      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      {created && (
        <p role="status" className="rounded-md border border-green-600 p-3 text-sm">
          {created.name} created. {created.kind === "hotel" ? "Hotel" : "Airline"} ID:{" "}
          <code className="select-all font-mono">{created.id}</code>. Use it when creating its moderator.
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Creating..." : `Create ${kind}`}
      </Button>
    </form>
  );
}
