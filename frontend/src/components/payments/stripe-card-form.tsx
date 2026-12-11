"use client";

import { useState, type SubmitEvent } from "react";
import { CardElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { Lock } from "lucide-react";

import { Button } from "@/components/ui/button";

// PAY-01: the card form (Stripe Elements).
// The card number is typed into Stripe's own secure box (an iframe), so our
// code never sees it. Stripe turns the card into a token (pm_...), and only
// that token is sent to our backend.
// Must be rendered inside <Elements> (see checkout-flow.tsx).

type StripeCardFormProps = {
  payLabel: string; // e.g. "Pay $300.00"
  disabled: boolean; // true until the policies are accepted, or while paying
  onToken: (paymentMethodId: string) => void;
};

export function StripeCardForm({
  payLabel,
  disabled,
  onToken,
}: StripeCardFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [cardError, setCardError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements || disabled) return;

    const card = elements.getElement(CardElement);
    if (!card) return;

    setCreating(true);
    setCardError(null);

    // Ask Stripe (not our server) to turn the card into a token.
    const { paymentMethod, error } = await stripe.createPaymentMethod({
      type: "card",
      card,
    });

    setCreating(false);

    if (error || !paymentMethod) {
      // e.g. "Your card number is incomplete."
      setCardError(error?.message ?? "Please check your card details.");
      return;
    }

    onToken(paymentMethod.id); // only the pm_... token leaves this component
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label className="text-sm font-medium" htmlFor="card-element">
        Card details
      </label>
      <div
        id="card-element"
        className="rounded-lg border border-border bg-white px-3 py-3"
      >
        <CardElement
          options={{
            hidePostalCode: true,
            style: {
              base: {
                fontSize: "16px",
                color: "#0F172A",
                "::placeholder": { color: "#64748B" },
              },
              invalid: { color: "#DC2626" },
            },
          }}
          onChange={(e) => setCardError(e.error?.message ?? null)}
        />
      </div>

      {cardError && (
        <p role="alert" className="text-sm text-red-700">
          {cardError}
        </p>
      )}

      <Button
        type="submit"
        size="lg"
        disabled={!stripe || disabled || creating}
      >
        <Lock aria-hidden="true" />
        {creating ? "Checking card..." : payLabel}
      </Button>

      <p className="text-xs text-muted-foreground">
        Payments are processed securely by Stripe. Your card details never reach
        our servers.
      </p>
    </form>
  );
}
