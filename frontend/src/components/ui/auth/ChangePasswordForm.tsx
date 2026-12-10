"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api";
import { passwordError } from "@/lib/validation";

type Errors = {
  current?: string;
  next?: string;
  confirm?: string;
  form?: string;
};

type Props = {
  /** Forced change after an admin reset or account creation (ACC-07a). */
  forced?: boolean;
  /** Where to go after a forced change succeeds. */
  redirectTo?: string;
};

function Field({
  id,
  label,
  value,
  onChange,
  error,
  show,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  show: boolean;
  autoComplete: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function ChangePasswordForm({ forced = false, redirectTo = "/" }: Props) {
  const [current, setCurrent] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    setSuccess(false);

    const next: Errors = {};
    if (!current) next.current = "Enter your current password";
    const rule = passwordError(newPassword);
    if (rule) next.next = rule;
    else if (newPassword === current) {
      next.next = "New password must be different from the current one";
    }
    if (confirm !== newPassword) next.confirm = "Passwords do not match";

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      await apiFetch("/auth/change-password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword: current, newPassword }),
      });

      if (forced) {
        // Full reload so the proxy and server layouts see the cleared flag.
        window.location.assign(redirectTo);
        return;
      }

      setCurrent("");
      setNewPassword("");
      setConfirm("");
      setSuccess(true);
      setSubmitting(false);
    } catch (error) {
      setSubmitting(false);
      if (error instanceof ApiError) {
        if (error.status === 401) {
          const back = encodeURIComponent(window.location.pathname);
          window.location.assign(`/login?next=${back}`);
          return;
        }
        if (error.message.toLowerCase().includes("current password")) {
          setErrors({ current: error.message });
        } else if (error.message.toLowerCase().includes("password must")) {
          setErrors({ next: error.message });
        } else {
          setErrors({ form: error.message });
        }
        return;
      }
      setErrors({ form: "Something went wrong. Please try again." });
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <Field
        id="current-password"
        label={forced ? "Temporary password" : "Current password"}
        value={current}
        onChange={setCurrent}
        error={errors.current}
        show={show}
        autoComplete="current-password"
      />
      <Field
        id="new-password"
        label="New password"
        value={newPassword}
        onChange={setNewPassword}
        error={errors.next}
        show={show}
        autoComplete="new-password"
      />
      <p className="text-xs text-muted-foreground">
        At least 8 characters, with at least one letter and one digit.
      </p>
      <Field
        id="confirm-password"
        label="Confirm new password"
        value={confirm}
        onChange={setConfirm}
        error={errors.confirm}
        show={show}
        autoComplete="new-password"
      />

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={show}
          onChange={(e) => setShow(e.target.checked)}
        />
        Show passwords
      </label>

      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm text-green-700">
          Password changed successfully.
        </p>
      )}

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? "Saving..." : "Change password"}
      </Button>
    </form>
  );
}