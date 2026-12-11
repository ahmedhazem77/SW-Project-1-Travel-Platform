"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api";

type ProviderType = "hotel" | "airline";
type Action = "deactivate" | "reactivate";

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;

export function ProviderStatusForm() {
  const [type, setType] = useState<ProviderType>("hotel");
  const [providerId, setProviderId] = useState("");
  const [idError, setIdError] = useState<string | null>(null);

  const [pending, setPending] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const label = type === "hotel" ? "Hotel" : "Airline";

  function request(action: Action, e?: FormEvent) {
    e?.preventDefault();
    setSuccess(null);
    if (!OBJECT_ID_REGEX.test(providerId.trim())) {
      setIdError(`Enter the ${label.toLowerCase()} ID (24 characters)`);
      return;
    }
    setIdError(null);
    setDialogError(null);
    setPending(action);
  }

  function onOpenChange(open: boolean) {
    if (busy) return;
    if (!open) {
      setPending(null);
      setDialogError(null);
    }
  }

  async function confirm() {
    if (!pending || busy) return;
    setBusy(true);
    setDialogError(null);
    try {
      await apiFetch<{ message: string }>(
        `/admin/providers/${type}/${providerId.trim()}/${pending}`,
        { method: "PATCH" },
      );
      setSuccess(
        `${label} ${providerId.trim().slice(-6)} ${
          pending === "deactivate" ? "deactivated" : "reactivated"
        }.`,
      );
      setPending(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign("/login?next=/admin/providers");
        return;
      }
      setDialogError(
        err instanceof ApiError
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form
        onSubmit={(e) => request("deactivate", e)}
        noValidate
        className="space-y-4"
      >
        <div className="space-y-2">
          <Label htmlFor="provider-type">Provider type</Label>
          <select
            id="provider-type"
            className={SELECT_CLASS}
            value={type}
            onChange={(e) => {
              setType(e.target.value as ProviderType);
              setIdError(null);
              setSuccess(null);
            }}
          >
            <option value="hotel">Hotel</option>
            <option value="airline">Airline</option>
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="provider-id">{label} ID</Label>
          <Input
            id="provider-id"
            value={providerId}
            onChange={(e) => {
              setProviderId(e.target.value);
              setSuccess(null);
            }}
            placeholder="24-character ID"
            autoComplete="off"
            className="font-mono"
            aria-invalid={idError ? true : undefined}
            aria-describedby={idError ? "provider-id-error" : undefined}
          />
          {idError && (
            <p
              id="provider-id-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {idError}
            </p>
          )}
        </div>

        {success && (
          <p role="status" className="text-sm text-green-700">
            {success}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="destructive">
            Deactivate
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => request("reactivate")}
          >
            Reactivate
          </Button>
        </div>
      </form>

      <Dialog open={pending !== null} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pending === "deactivate" ? "Deactivate" : "Reactivate"} this{" "}
              {label.toLowerCase()}?
            </DialogTitle>
            <DialogDescription>
              {pending === "deactivate"
                ? `It will be hidden from search and cannot be booked. Existing confirmed bookings stay valid. Its moderators are notified.`
                : `It will appear in search again and can be booked. Its moderators are notified.`}
            </DialogDescription>
          </DialogHeader>

          <p className="break-all font-mono text-sm text-muted-foreground">
            {providerId.trim()}
          </p>

          {dialogError && (
            <p role="alert" className="text-sm text-destructive">
              {dialogError}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={pending === "deactivate" ? "destructive" : "default"}
              onClick={confirm}
              disabled={busy}
            >
              {busy
                ? "Saving..."
                : pending === "deactivate"
                  ? "Yes, deactivate"
                  : "Yes, reactivate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}