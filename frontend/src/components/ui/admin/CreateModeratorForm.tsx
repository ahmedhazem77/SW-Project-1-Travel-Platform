"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CopyButton,
  TempPasswordField,
} from "@/components/ui/admin/TempPasswordField";
import { ApiError, apiFetch } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/format";
import { passwordError } from "@/lib/validation";

type ModeratorRole = "hotel_moderator" | "airline_moderator";

type Errors = {
  name?: string;
  email?: string;
  provider?: string;
  password?: string;
  form?: string;
};

type Created = {
  name: string;
  email: string;
  role: ModeratorRole;
  password: string;
};

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

function mapError(err: ApiError): Errors {
  const msg = err.message.toLowerCase();
  if (err.status === 409 || msg.includes("email")) return { email: err.message };
  if (err.status === 404 || msg.includes("not found") || msg.includes("provider")) {
    return { provider: err.message };
  }
  if (msg.includes("password")) return { password: err.message };
  if (msg.includes("name")) return { name: err.message };
  return { form: err.message };
}

export function CreateModeratorForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ModeratorRole>("hotel_moderator");
  const [providerId, setProviderId] = useState("");
  const [password, setPassword] = useState("");

  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  const providerLabel = role === "hotel_moderator" ? "Hotel" : "Airline";

  function reset() {
    setName("");
    setEmail("");
    setProviderId("");
    setPassword("");
    setErrors({});
    setCreated(null);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedProvider = providerId.trim();
    const next: Errors = {};

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      next.name = "Name must be between 2 and 100 characters";
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) next.email = "Email is invalid";
    if (!OBJECT_ID_REGEX.test(trimmedProvider)) {
      next.provider = `Enter the ${providerLabel.toLowerCase()} ID (24 characters)`;
    }
    const rule = passwordError(password);
    if (rule) next.password = rule;

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      await apiFetch("/admin/moderators", {
        method: "POST",
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          role,
          providerId: trimmedProvider,
          temporaryPassword: password,
        }),
      });
      setCreated({ name: trimmedName, email: trimmedEmail, role, password });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          window.location.assign("/login?next=/admin/moderators/new");
          return;
        }
        setErrors(mapError(err));
      } else {
        setErrors({ form: "Something went wrong. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <div className="space-y-4">
        <div role="status" className="space-y-3 rounded-md border p-4">
          <p className="font-medium">Moderator account created.</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Name</dt>
            <dd>{created.name}</dd>
            <dt className="text-muted-foreground">Email</dt>
            <dd>{created.email}</dd>
            <dt className="text-muted-foreground">Role</dt>
            <dd>{ROLE_LABELS[created.role]}</dd>
            <dt className="text-muted-foreground">Temporary password</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-muted px-2 py-1 font-mono">
                {created.password}
              </code>
              <CopyButton value={created.password} />
            </dd>
          </dl>
          <p className="text-sm text-muted-foreground">
            Share this password with the moderator now. It is not shown again,
            and they must change it at their first login.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={reset}>
            Create another
          </Button>
          <Link
            href="/admin/accounts"
            className="inline-flex h-9 items-center rounded-md border px-4 text-sm hover:bg-muted"
          >
            Back to accounts
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="mod-name">Name</Label>
        <Input
          id="mod-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "mod-name-error" : undefined}
        />
        {errors.name && (
          <p id="mod-name-error" role="alert" className="text-sm text-destructive">
            {errors.name}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="mod-email">Email</Label>
        <Input
          id="mod-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="off"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "mod-email-error" : undefined}
        />
        {errors.email && (
          <p id="mod-email-error" role="alert" className="text-sm text-destructive">
            {errors.email}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="mod-role">Moderator type</Label>
        <select
          id="mod-role"
          className={SELECT_CLASS}
          value={role}
          onChange={(e) => {
            setRole(e.target.value as ModeratorRole);
            setErrors((prev) => ({ ...prev, provider: undefined }));
          }}
        >
          <option value="hotel_moderator">{ROLE_LABELS.hotel_moderator}</option>
          <option value="airline_moderator">
            {ROLE_LABELS.airline_moderator}
          </option>
        </select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="mod-provider">{providerLabel} ID</Label>
        <Input
          id="mod-provider"
          value={providerId}
          onChange={(e) => setProviderId(e.target.value)}
          placeholder="24-character ID"
          autoComplete="off"
          className="font-mono"
          aria-invalid={errors.provider ? true : undefined}
          aria-describedby="mod-provider-help"
        />
        <p id="mod-provider-help" className="text-xs text-muted-foreground">
          The ID returned when the {providerLabel.toLowerCase()} was created.
        </p>
        {errors.provider && (
          <p role="alert" className="text-sm text-destructive">
            {errors.provider}
          </p>
        )}
      </div>

      <TempPasswordField
        id="mod-password"
        value={password}
        onChange={setPassword}
        error={errors.password}
      />
      <p className="text-xs text-muted-foreground">
        At least 8 characters, with at least one letter and one digit. The
        moderator must change it at first login.
      </p>

      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? "Creating..." : "Create moderator"}
      </Button>
    </form>
  );
}