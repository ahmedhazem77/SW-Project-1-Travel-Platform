"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loadStripe } from "@stripe/stripe-js";
import { Elements } from "@stripe/react-stripe-js";
import { CircleAlert, Clock, LoaderCircle } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError } from "@/lib/api";
import { BookingSummary } from "@/components/payments/booking-summary";
import { HoldCountdown } from "@/components/payments/hold-countdown";
import { PoliciesPanel } from "@/components/payments/policies-panel";
import { formatMoney } from "@/components/payments/refund-status-badge";
import { StripeCardForm } from "@/components/payments/stripe-card-form";
import {
  acceptPolicies,
  createPayment,
  getCheckoutBooking,
  getPayment,
  getPolicies,
  paymentIdFromError,
  retryPayment,
  type BookingType,
  type CheckoutBooking,
  type Payment,
  type Policies,
} from "@/components/payments/payments-api";

// PAY-01, PAY-02, PAY-04: the shared hotel / flight checkout.
// Steps: load booking + policies -> accept policies -> pay with Stripe ->
// wait for the backend to verify the payment -> confirmation page.

// Loaded once for the whole app. The publishable key is safe in the browser.
const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

type Phase =
  | "loading" // reading the booking
  | "ready" // waiting for the user (accept + card)
  | "processing" // payment sent, waiting for Stripe / backend
  | "verifying" // still PENDING (or paid but booking not settled yet): no retry
  | "failed" // card declined -> user can retry
  | "expired" // the 10-minute hold ended
  | "closed" // booking cancelled / not payable
  | "error"; // could not load the page

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A payment is finished when it FAILED, was CANCELLED, or SUCCEEDED and the
// backend has also confirmed the booking (bookingSettled).
function isFinished(payment: Payment): boolean {
  if (payment.status === "SUCCEEDED") return payment.bookingSettled;
  return payment.status === "FAILED" || payment.status === "CANCELLED";
}

// After paying, the backend confirms the booking only after Stripe verifies
// the payment, so we ask for the status every 2 seconds (up to ~40 s).
async function waitForResult(paymentId: string): Promise<Payment> {
  let payment = await getPayment(paymentId);
  for (let i = 0; i < 20 && !isFinished(payment); i++) {
    await sleep(2000);
    payment = await getPayment(paymentId);
  }
  return payment;
}

type CheckoutFlowProps = {
  type: BookingType;
  bookingId: string;
};

export function CheckoutFlow({ type, bookingId }: CheckoutFlowProps) {
  const router = useRouter();
  const confirmationUrl = `/checkout/${type}/${bookingId}/confirmation`;

  const [phase, setPhase] = useState<Phase>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [booking, setBooking] = useState<CheckoutBooking | null>(null);
  const [policies, setPolicies] = useState<Policies | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [paymentId, setPaymentId] = useState<string | null>(null);

  // 1) Load the booking and its policies when the page opens.
  //    State is only changed in .then(), after the backend answers.
  useEffect(() => {
    let active = true;
    Promise.all([
      getCheckoutBooking(type, bookingId),
      getPolicies(type, bookingId),
    ])
      .then(([b, p]) => {
        if (!active) return;
        if (b.status === "confirmed" || b.status === "completed") {
          router.replace(confirmationUrl); // already paid
          return;
        }
        setBooking(b);
        setPolicies(p);
        setAccepted(Boolean(p.acceptedAt));
        if (b.status === "expired") setPhase("expired");
        else if (b.status !== "pending") setPhase("closed");
        else setPhase("ready");
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          setMessage("Please log in to pay for this booking.");
        } else if (err instanceof ApiError && err.status === 404) {
          setMessage("Booking not found.");
        } else {
          setMessage(
            err instanceof ApiError ? err.message : "Could not load the booking.",
          );
        }
        setPhase("error");
      });
    return () => {
      active = false;
    };
  }, [type, bookingId, router, confirmationUrl]);

  // 2) The user ticks the checkbox -> save the acceptance (PAY-02).
  async function handleAccept() {
    setAccepting(true);
    setMessage(null);
    try {
      await acceptPolicies(type, bookingId);
      setAccepted(true);
    } catch (err) {
      setMessage(
        err instanceof ApiError ? err.message : "Could not save your acceptance.",
      );
    } finally {
      setAccepting(false);
    }
  }

  // Show the result of a payment.
  function showResult(payment: Payment) {
    setPaymentId(payment.id);
    if (payment.status === "SUCCEEDED" && payment.bookingSettled) {
      // Paid AND the booking is confirmed -> confirmation page.
      router.push(confirmationUrl);
    } else if (payment.status === "CANCELLED") {
      setPhase("expired");
    } else if (payment.status === "FAILED") {
      // Only a payment the backend marked FAILED can be retried.
      setMessage(payment.failureMessage ?? "The payment failed.");
      setPhase("failed");
    } else {
      // Still PENDING, or SUCCEEDED but the booking is not settled yet:
      // not a failure, so no retry. The user can check again.
      setMessage(null);
      setPhase("verifying");
    }
  }

  // "Check status" button on the verifying screen.
  async function handleCheckStatus() {
    if (!paymentId) return;
    setPhase("processing");
    try {
      showResult(await waitForResult(paymentId));
    } catch {
      setPhase("verifying"); // keep waiting; never offer a retry here
    }
  }

  // 3) Stripe gave us a card token -> pay (or retry a failed payment).
  async function handleToken(paymentMethodId: string) {
    setPhase("processing");
    setMessage(null);
    try {
      const payment = paymentId
        ? await retryPayment(paymentId, paymentMethodId)
        : await createPayment(type, bookingId, paymentMethodId);
      setPaymentId(payment.id);
      showResult(await waitForResult(payment.id));
    } catch (err) {
      let failure: unknown = err;
      const existingId = paymentIdFromError(err);

      // 402 = card declined. The backend saved a FAILED payment -> retry later.
      if (err instanceof ApiError && err.status === 402 && existingId) {
        setPaymentId(existingId);
        setMessage(err.message.replace(/^\[req_[^\]]*\]\s*/, ""));
        setPhase("failed");
        return;
      }

      // 409 = a payment already exists for this booking (e.g. page reloaded).
      if (err instanceof ApiError && err.status === 409 && existingId) {
        try {
          const existing = await getPayment(existingId);
          if (existing.status === "FAILED") {
            // Retry it with the card the user just entered.
            const retried = await retryPayment(existingId, paymentMethodId);
            setPaymentId(retried.id);
            showResult(await waitForResult(retried.id));
          } else {
            showResult(await waitForResult(existingId));
          }
          return;
        } catch (inner) {
          failure = inner;
        }
      }

      const text =
        failure instanceof ApiError
          ? failure.message
          : "The payment could not be sent.";
      if (/expired|hold|not pending|CANCELLED/i.test(text)) {
        setPhase("expired");
      } else {
        setMessage(text);
        setPhase("failed");
      }
    }
  }

  // The countdown reached 0 -> block paying (unless already paying).
  const handleExpire = useCallback(() => {
    setPhase((current) =>
      current === "ready" || current === "failed" ? "expired" : current,
    );
  }, []);

  // ------------------------------------------------------------- render

  if (phase === "loading") {
    return (
      <p className="flex items-center gap-2 text-muted-foreground">
        <LoaderCircle className="size-4" aria-hidden="true" />
        Loading your booking...
      </p>
    );
  }

  if (phase === "error" || !booking || !policies) {
    return (
      <StatusCard
        title="Cannot open checkout"
        text={message ?? "Something went wrong."}
      />
    );
  }

  if (phase === "expired") {
    return (
      <StatusCard
        icon="clock"
        title="Time's up"
        text="The 10-minute hold on this booking has ended, so it can no longer be paid. Your card was not charged. Please search again and make a new booking."
      />
    );
  }

  if (phase === "closed") {
    return (
      <StatusCard
        title="This booking cannot be paid"
        text={`This booking is ${booking.status}.`}
      />
    );
  }

  if (!stripePromise) {
    return (
      <StatusCard
        title="Payments are not configured"
        text="NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is missing in frontend/.env.local."
      />
    );
  }

  const processing = phase === "processing";
  const payLabel = `${paymentId ? "Retry payment" : "Pay"} ${formatMoney(
    booking.amountMinor,
    booking.currency,
  )}`;

  return (
    <div className="flex flex-col gap-6">
      {booking.expiresAt && (
        <HoldCountdown expiresAt={booking.expiresAt} onExpire={handleExpire} />
      )}

      <BookingSummary booking={booking} />

      <PoliciesPanel
        policies={policies}
        currency={booking.currency}
        accepted={accepted}
        accepting={accepting}
        disabled={processing || phase === "verifying"}
        onAccept={handleAccept}
      />

      <Card>
        <CardHeader>
          <CardTitle>Payment</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!accepted && (
            <p className="text-sm text-muted-foreground">
              Accept the policies above to continue.
            </p>
          )}

          {message && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                {message}
                {phase === "failed" && " Please check your card or try another one."}
              </span>
            </div>
          )}

          {processing ? (
            <p className="flex items-center gap-2 text-sm">
              <LoaderCircle className="size-4" aria-hidden="true" />
              Processing your payment... please don&apos;t close this page.
            </p>
          ) : phase === "verifying" ? (
            <div
              role="status"
              className="flex flex-col items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm text-amber-900"
            >
              <p className="flex items-start gap-2">
                <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  Your payment is still being verified by Stripe. Please do not
                  pay again. Your booking will be confirmed as soon as the
                  payment is verified.
                </span>
              </p>
              <Button variant="outline" size="sm" onClick={handleCheckStatus}>
                Check status
              </Button>
            </div>
          ) : (
            <Elements stripe={stripePromise}>
              <StripeCardForm
                payLabel={payLabel}
                disabled={!accepted}
                onToken={handleToken}
              />
            </Elements>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatusCard({
  title,
  text,
  icon = "alert",
}: {
  title: string;
  text: string;
  icon?: "alert" | "clock";
}) {
  const Icon = icon === "clock" ? Clock : CircleAlert;
  return (
    <Card>
      <CardContent className="flex flex-col items-start gap-3 py-6">
        <Icon className="size-6 text-amber-600" aria-hidden="true" />
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{text}</p>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Back to home
        </Link>
      </CardContent>
    </Card>
  );
}
