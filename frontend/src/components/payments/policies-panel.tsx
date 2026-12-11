"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/components/payments/refund-status-badge";
import type {
  CancellationTier,
  Policies,
} from "@/components/payments/payments-api";

// PAY-02: show the provider's policies and ask the user to accept them.
// Hotel: cancellation policy + check-in/check-out times.
// Flight: cancellation + baggage policies (per flight).

function TierList({ tiers, unit }: { tiers: CancellationTier[]; unit: string }) {
  if (tiers.length === 0) {
    return <p>No refund if you cancel.</p>;
  }
  return (
    <ul className="list-disc pl-5">
      {tiers.map((t) => (
        <li key={t.days}>
          Cancel {t.days}+ days before {unit}: {t.refundPercent}% refund
        </li>
      ))}
      <li>Later than that: no refund</li>
    </ul>
  );
}

type PoliciesPanelProps = {
  policies: Policies;
  currency: string;
  accepted: boolean;
  accepting: boolean;
  disabled: boolean;
  onAccept: () => void;
};

export function PoliciesPanel({
  policies,
  currency,
  accepted,
  accepting,
  disabled,
  onAccept,
}: PoliciesPanelProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Policies</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {policies.kind === "hotel" ? (
          <>
            <div>
              <p className="font-medium">Check-in and check-out</p>
              <p className="text-muted-foreground">
                Check-in from {policies.checkInTime}, check-out until{" "}
                {policies.checkOutTime}.
              </p>
            </div>
            <div>
              <p className="font-medium">Cancellation policy</p>
              <div className="text-muted-foreground">
                <TierList tiers={policies.tiers} unit="check-in" />
              </div>
            </div>
          </>
        ) : (
          policies.legs.map((leg) => (
            <div key={leg.flightNumber} className="flex flex-col gap-2">
              <p className="font-medium">
                {leg.airlineName} {leg.flightNumber}
              </p>
              <div className="text-muted-foreground">
                <p className="font-medium text-foreground">Baggage policy</p>
                <p>
                  {leg.freeBags} free bag{leg.freeBags === 1 ? "" : "s"} per
                  passenger, up to {leg.maxBagKg} kg each. Extra bags:{" "}
                  {formatMoney(leg.extraBagPriceMinor, currency)} each, up to{" "}
                  {leg.maxExtraBags} per passenger.
                </p>
              </div>
              <div className="text-muted-foreground">
                <p className="font-medium text-foreground">
                  Cancellation policy
                </p>
                <TierList tiers={leg.tiers} unit="departure" />
              </div>
            </div>
          ))
        )}

        {/* The acceptance checkbox. Once accepted it is saved with a
            timestamp in the backend, so it cannot be unticked. */}
        <label className="flex items-start gap-3 rounded-lg border border-border p-3">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={accepted}
            disabled={accepted || accepting || disabled}
            onChange={(e) => {
              if (e.target.checked) onAccept();
            }}
          />
          <span>
            I have read and accept the{" "}
            {policies.kind === "hotel"
              ? "cancellation policy and check-in/check-out times"
              : "baggage and cancellation policies"}
            .
            {accepting && (
              <span className="block text-muted-foreground">Saving...</span>
            )}
            {accepted && (
              <span className="block text-green-700">Accepted</span>
            )}
          </span>
        </label>
      </CardContent>
    </Card>
  );
}
