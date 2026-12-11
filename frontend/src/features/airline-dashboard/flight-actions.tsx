"use client";

import { apiFetch } from "@/lib/api";
import { ConfirmButton, FormStatus, useAction } from "../moderator-dashboard/ui";

export function CancelFlightButton({ flightId, flightNumber }: { flightId: string; flightNumber: string }) {
  const { errors, run } = useAction();
  return (
    <div className="space-y-1">
      <ConfirmButton
        label="Cancel flight"
        title={`Cancel flight ${flightNumber}?`}
        description="The flight is hidden from search. Unpaid bookings expire and all confirmed bookings are cancelled with a full refund. This cannot be undone."
        confirmLabel="Cancel flight"
        onConfirm={() => run(() => apiFetch(`/flights/${flightId}/cancel`, { method: "POST", body: JSON.stringify({}) }), "Flight cancelled.")}
      />
      <FormStatus errors={errors} />
    </div>
  );
}
