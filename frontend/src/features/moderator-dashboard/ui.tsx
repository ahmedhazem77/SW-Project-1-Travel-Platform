"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { NO_ERRORS, parseError, type FormErrors } from "./errors";

export const PAGE_SIZE = 10;

export const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

/** Runs a mutation, surfaces per-field backend errors, then refreshes server data. */
export function useAction(known: string[] = []) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [done, setDone] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, success = "Saved."): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setErrors(NO_ERRORS);
    setDone(null);
    try {
      await action();
      setDone(success);
      router.refresh();
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.push("/login");
        return false;
      }
      setErrors(parseError(error, known));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function fail(fields: Record<string, string>) {
    setDone(null);
    setErrors({ fields, general: null });
  }

  return { busy, errors, done, run, fail, clear: () => setErrors(NO_ERRORS) };
}

export function Field({
  label,
  error,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p id={`${htmlFor}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormStatus({ errors, done }: { errors: FormErrors; done?: string | null }) {
  return (
    <>
      {errors.general && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {errors.general}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-green-700">
          {done}
        </p>
      )}
    </>
  );
}

/** Button that asks for confirmation before a destructive action (GEN-03). */
export function ConfirmButton({
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  size = "sm",
  disabled,
}: {
  label: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<boolean>;
  size?: "sm" | "default";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const ok = await onConfirm();
    setBusy(false);
    if (ok) setOpen(false);
  }

  return (
    <>
      <Button type="button" size={size} variant="destructive" disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={confirm}>
              {busy ? "Working..." : confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Client-side pagination for lists that arrive whole (GEN-05). */
export function usePaged<T>(items: T[]) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  return {
    rows: items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
    pager:
      totalPages > 1 ? <Pager page={current} totalPages={totalPages} onChange={setPage} /> : null,
  };
}

export function Pager({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-2">
      <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span className="text-sm text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      <Button type="button" size="sm" variant="outline" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </nav>
  );
}
