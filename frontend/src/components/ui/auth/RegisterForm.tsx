"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api";
import { passwordError } from "@/lib/validation";

type Errors = {
  name?: string;
  email?: string;
  password?: string;
  terms?: string;
  form?: string;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapError(error: ApiError): Errors {
  const msg = error.message.toLowerCase();
  if (error.status === 409 || msg.includes("email")) {
    return { email: error.message };
  }
  if (msg.includes("password")) return { password: error.message };
  if (msg.includes("terms")) return { terms: error.message };
  if (msg.includes("name")) return { name: error.message };
  return { form: error.message };
}

export function RegisterForm({ next }: { next?: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const nextErrors: Errors = {};

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      nextErrors.name = "Name must be between 2 and 100 characters";
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) nextErrors.email = "Email is invalid";
    const rule = passwordError(password);
    if (rule) nextErrors.password = rule;
    if (!accepted) {
      nextErrors.terms = "You must accept the terms and privacy policy";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await apiFetch("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          password,
          acceptTerms: true,
        }),
      });
      const params = new URLSearchParams({ registered: "1" });
      if (next) params.set("next", next);
      window.location.assign(`/login?${params.toString()}`);
    } catch (error) {
      setSubmitting(false);
      if (error instanceof ApiError) setErrors(mapError(error));
      else setErrors({ form: "Something went wrong. Please try again." });
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="reg-name">Name</Label>
        <Input
          id="reg-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "reg-name-error" : undefined}
        />
        {errors.name && (
          <p id="reg-name-error" role="alert" className="text-sm text-destructive">
            {errors.name}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="reg-email">Email</Label>
        <Input
          id="reg-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "reg-email-error" : undefined}
        />
        {errors.email && (
          <p id="reg-email-error" role="alert" className="text-sm text-destructive">
            {errors.email}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="reg-password">Password</Label>
        <Input
          id="reg-password"
          type={show ? "text" : "password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? "reg-password-error" : "reg-password-help"}
        />
        <p id="reg-password-help" className="text-xs text-muted-foreground">
          At least 8 characters, with at least one letter and one digit.
        </p>
        {errors.password && (
          <p
            id="reg-password-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {errors.password}
          </p>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={show}
          onChange={(e) => setShow(e.target.checked)}
        />
        Show password
      </label>

      <div className="space-y-1">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            aria-invalid={errors.terms ? true : undefined}
          />
          <span>I accept the terms and privacy policy.</span>
        </label>
        {errors.terms && (
          <p role="alert" className="text-sm text-destructive">
            {errors.terms}
          </p>
        )}
      </div>

      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? "Creating account..." : "Create account"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link href={loginHref} className="underline">
          Log in
        </Link>
      </p>
    </form>
  );
}