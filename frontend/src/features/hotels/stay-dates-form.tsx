"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { todayIn, validateStay } from "@/lib/hotels/rules";
import { fieldClass } from "./search-form";

/** Date picker on the hotel page: reloads it with the stay in the URL (HTL-02, HTL-15). */
export function StayDatesForm({
  path,
  checkIn,
  checkOut,
  extra,
}: {
  path: string;
  checkIn: string;
  checkOut: string;
  extra: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState({ checkIn, checkOut });
  const [errors, setErrors] = useState<{ checkIn?: string; checkOut?: string }>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateStay(draft.checkIn, draft.checkOut, todayIn());
    setErrors(found);
    if (Object.keys(found).length) return;
    const q = new URLSearchParams({ ...extra, checkIn: draft.checkIn, checkOut: draft.checkOut });
    startTransition(() => router.push(`${path}?${q}`, { scroll: false }));
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-wrap items-start gap-3">
      <label className="text-sm font-medium">
        Check-in
        <input type="date" className={fieldClass} min={todayIn()} value={draft.checkIn} aria-invalid={!!errors.checkIn} onChange={(e) => setDraft({ ...draft, checkIn: e.target.value })} />
        {errors.checkIn && <span role="alert" className="mt-1 block text-xs text-destructive">{errors.checkIn}</span>}
      </label>
      <label className="text-sm font-medium">
        Check-out
        <input type="date" className={fieldClass} min={draft.checkIn || todayIn()} value={draft.checkOut} aria-invalid={!!errors.checkOut} onChange={(e) => setDraft({ ...draft, checkOut: e.target.value })} />
        {errors.checkOut && <span role="alert" className="mt-1 block text-xs text-destructive">{errors.checkOut}</span>}
      </label>
      <Button type="submit" size="lg" className="mt-6" disabled={pending}>
        {pending ? "Checking…" : "Check availability"}
      </Button>
    </form>
  );
}
