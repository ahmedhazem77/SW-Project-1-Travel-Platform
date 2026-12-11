"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api";
import { CURRENCIES } from "@/lib/currencies";
import type { CurrentUser } from "@/lib/types";

type Errors = {
  name?: string;
  phone?: string;
  currency?: string;
  form?: string;
};

const PHONE_REGEX = /^\+?[0-9\s\-()]{7,20}$/;

const ROLE_LABELS: Record<CurrentUser["role"], string> = {
  traveler: "Traveler",
  hotel_moderator: "Hotel moderator",
  airline_moderator: "Airline moderator",
  admin: "Administrator",
};

export function ProfileForm({ user }: { user: CurrentUser }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [currency, setCurrency] = useState(user.preferredCurrency);
  const [errors, setErrors] = useState<Errors>({});
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const currencyOptions = CURRENCIES.includes(
    user.preferredCurrency as (typeof CURRENCIES)[number],
  )
    ? [...CURRENCIES]
    : [user.preferredCurrency, ...CURRENCIES];

  const trimmedName = name.trim();
  const trimmedPhone = phone.trim();
  const nameChanged = trimmedName !== user.name;
  const phoneChanged = trimmedPhone !== (user.phone ?? "");
  const currencyChanged = currency !== user.preferredCurrency;
  const dirty = nameChanged || phoneChanged || currencyChanged;

  // Warn before leaving the page with unsaved changes (GEN-14).
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !dirty) return;
    setSuccess(false);

    const next: Errors = {};
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      next.name = "Name must be between 2 and 100 characters";
    }
    if (trimmedPhone && !PHONE_REGEX.test(trimmedPhone)) {
      next.phone = "Phone number must be 7 to 20 digits and may start with +";
    }
    if (phoneChanged && !trimmedPhone && user.phone) {
      next.phone = "Phone number cannot be removed once saved";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const body: Record<string, string> = {};
    if (nameChanged) body.name = trimmedName;
    if (phoneChanged && trimmedPhone) body.phone = trimmedPhone;
    if (currencyChanged) body.preferredCurrency = currency;

    setSubmitting(true);
    try {
      await apiFetch("/users/me", {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setSuccess(true);
      // Reload server data so the saved values become the new baseline.
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          window.location.assign("/login?next=/account/profile");
          return;
        }
        const msg = error.message.toLowerCase();
        if (msg.includes("currency")) setErrors({ currency: error.message });
        else if (msg.includes("phone")) setErrors({ phone: error.message });
        else if (msg.includes("name")) setErrors({ name: error.message });
        else setErrors({ form: error.message });
      } else {
        setErrors({ form: "Something went wrong. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" value={user.email} readOnly disabled />
      </div>

      <div className="space-y-2">
        <Label htmlFor="role">Role</Label>
        <Input id="role" value={ROLE_LABELS[user.role]} readOnly disabled />
      </div>

      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input
          id="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setSuccess(false);
          }}
          autoComplete="name"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "name-error" : undefined}
        />
        {errors.name && (
          <p id="name-error" role="alert" className="text-sm text-destructive">
            {errors.name}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="phone">Phone number</Label>
        <Input
          id="phone"
          type="tel"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setSuccess(false);
          }}
          placeholder="+201001234567"
          autoComplete="tel"
          aria-invalid={errors.phone ? true : undefined}
          aria-describedby={errors.phone ? "phone-error" : undefined}
        />
        {errors.phone && (
          <p id="phone-error" role="alert" className="text-sm text-destructive">
            {errors.phone}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="currency">Preferred currency</Label>
        <select
          id="currency"
          value={currency}
          onChange={(e) => {
            setCurrency(e.target.value);
            setSuccess(false);
          }}
          className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-invalid={errors.currency ? true : undefined}
          aria-describedby={errors.currency ? "currency-error" : undefined}
        >
          {currencyOptions.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
        {errors.currency && (
          <p
            id="currency-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {errors.currency}
          </p>
        )}
      </div>

      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm text-green-700">
          Profile updated.
        </p>
      )}

      <Button
        type="submit"
        className="w-full"
        disabled={submitting || !dirty}
      >
        {submitting ? "Saving..." : "Save changes"}
      </Button>
    </form>
  );
}