import { ApiError, apiFetch } from "@/lib/api";

// All backend calls used by the checkout (PAY-01, PAY-02, PAY-04).
// Money is always in MINOR units (cents): 30000 = $300.00.

export type BookingType = "hotel" | "flight";

export function isBookingType(value: string): value is BookingType {
  return value === "hotel" || value === "flight";
}

// ---------------------------------------------------------------- booking

// Hotel and flight bookings use different field names in the backend.
// toCheckoutBooking() turns both into this one shape.
export type CheckoutBooking = {
  id: string;
  type: BookingType;
  title: string; // "Nile Grand Hotel" or "EgyptAir MS777"
  details: string[]; // short lines for the summary
  amountMinor: number;
  currency: string;
  status: "pending" | "confirmed" | "expired" | "cancelled" | "completed";
  expiresAt: string | null; // end of the 10-minute hold
  reference: string | null;
  policiesAccepted: boolean;
  detailsId?: string; // booking to open afterwards, when id is a flight change
};

type HotelBookingResponse = {
  id: string;
  checkIn: string;
  checkOut: string;
  guestCount: number;
  total: number;
  currency: string;
  status: string;
  holdExpiresAt?: string | null;
  reference?: string | null;
  acceptedAt?: string | null;
  terms?: {
    hotelName?: string;
    checkInTime?: string;
    checkOutTime?: string;
    rooms?: { roomNumber: string; type: string }[];
  };
};

type FlightBookingResponse = {
  id: string;
  bookingReference?: string | null;
  status: string;
  tripType?: string;
  legs?: {
    airlineName: string;
    flightNumber: string;
    cabinClass: string;
    origin: { iataCode: string };
    destination: { iataCode: string };
    departureLocal: string;
    policy?: { freeBags: number; maxBagKg: number };
  }[];
  passengers?: { fullName: string; type?: string }[];
  baggage?: { passengerIndex: number; legIndex: number; extraBags: number }[];
  totalPriceMinor: number;
  currency: string;
  paymentDeadline?: string | null;
  acceptedPolicy?: unknown;
};

type FlightChangeResponse = {
  id: string;
  status: string;
  bookingId: string;
  quote: {
    flightNumber: string;
    airlineName: string;
    departureUtc: string;
    cabinClass: string;
    differenceMinor: number;
    currency: string;
  };
  paymentDeadline: string;
  policiesAccepted: boolean;
};

// A flight change that costs more is paid like a booking (FLT-27).
function flightChangeToCheckout(c: FlightChangeResponse): CheckoutBooking {
  return {
    id: c.id,
    type: "flight",
    title: `Change to ${c.quote.airlineName} ${c.quote.flightNumber}`,
    details: [
      `Departs ${c.quote.departureUtc.slice(0, 16).replace("T", " ")} UTC (${c.quote.cabinClass.replace("_", " ")})`,
      "Fare difference for changing your flight",
    ],
    amountMinor: c.quote.differenceMinor,
    currency: c.quote.currency,
    status: normaliseStatus(c.status),
    expiresAt: c.paymentDeadline,
    reference: null,
    policiesAccepted: c.policiesAccepted,
    detailsId: c.bookingId,
  };
}

// "pending_payment" (flight) and "pending" (hotel) mean the same thing.
function normaliseStatus(status: string): CheckoutBooking["status"] {
  if (status === "pending_payment") return "pending";
  if (status === "applied") return "confirmed";
  if (
    status === "pending" ||
    status === "confirmed" ||
    status === "expired" ||
    status === "cancelled" ||
    status === "completed"
  ) {
    return status;
  }
  return "cancelled";
}

function hotelToCheckout(b: HotelBookingResponse): CheckoutBooking {
  const nights = Math.round(
    (new Date(b.checkOut).getTime() - new Date(b.checkIn).getTime()) /
      86_400_000,
  );
  const rooms = b.terms?.rooms ?? [];
  return {
    id: b.id,
    type: "hotel",
    title: b.terms?.hotelName ?? "Hotel reservation",
    details: [
      `${b.checkIn} → ${b.checkOut} (${nights} night${nights === 1 ? "" : "s"})`,
      ...(b.terms?.checkInTime && b.terms?.checkOutTime
        ? [`Check-in from ${b.terms.checkInTime}, check-out by ${b.terms.checkOutTime}`]
        : []),
      `${rooms.length} room${rooms.length === 1 ? "" : "s"}: ${rooms
        .map((r) => `${r.roomNumber} (${r.type})`)
        .join(", ")}`,
      `${b.guestCount} guest${b.guestCount === 1 ? "" : "s"}`,
    ],
    amountMinor: b.total,
    currency: b.currency,
    status: normaliseStatus(b.status),
    expiresAt: b.holdExpiresAt ?? null,
    reference: b.reference ?? null,
    policiesAccepted: Boolean(b.acceptedAt),
  };
}

function flightToCheckout(b: FlightBookingResponse): CheckoutBooking {
  const legs = b.legs ?? [];
  const passengers = b.passengers ?? [];
  const extraBags = (b.baggage ?? []).reduce((n, x) => n + x.extraBags, 0);
  return {
    id: b.id,
    type: "flight",
    title: legs.map((l) => `${l.airlineName} ${l.flightNumber}`).join(" + ") ||
      "Flight booking",
    details: [
      ...legs.map(
        (l) =>
          `${l.origin.iataCode} → ${l.destination.iataCode}, ${l.departureLocal.slice(0, 16).replace("T", " ")} (${l.cabinClass.replace("_", " ")})`,
      ),
      ...legs
        .filter((l) => l.policy)
        .map(
          (l) =>
            `${l.flightNumber} baggage: ${l.policy!.freeBags} free bag${l.policy!.freeBags === 1 ? "" : "s"} (${l.policy!.maxBagKg} kg each) per passenger`,
        ),
      ...(extraBags ? [`Extra bags: ${extraBags}`] : []),
      `${passengers.length} passenger${passengers.length === 1 ? "" : "s"}: ${passengers.map((p) => p.fullName).join(", ")}`,
    ],
    amountMinor: b.totalPriceMinor,
    currency: b.currency,
    status: normaliseStatus(b.status),
    expiresAt: b.paymentDeadline ?? null,
    reference: b.bookingReference ?? null,
    policiesAccepted: Boolean(b.acceptedPolicy),
  };
}

export async function getCheckoutBooking(
  type: BookingType,
  id: string,
): Promise<CheckoutBooking> {
  if (type === "hotel") {
    return hotelToCheckout(
      await apiFetch<HotelBookingResponse>(`/hotel-bookings/${id}`),
    );
  }
  try {
    return flightToCheckout(
      await apiFetch<FlightBookingResponse>(`/flight-bookings/${id}`),
    );
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
    return flightChangeToCheckout(
      await apiFetch<FlightChangeResponse>(`/flight-bookings/changes/${id}`),
    );
  }
}

// --------------------------------------------------------------- policies

export type CancellationTier = { days: number; refundPercent: number };

export type HotelPolicies = {
  kind: "hotel";
  acceptedAt: string | null;
  hotelName: string;
  checkInTime: string;
  checkOutTime: string;
  tiers: CancellationTier[];
};

export type FlightPolicies = {
  kind: "flight";
  acceptedAt: string | null;
  legs: {
    flightNumber: string;
    airlineName: string;
    tiers: CancellationTier[];
    freeBags: number;
    maxBagKg: number;
    extraBagPriceMinor: number;
    maxExtraBags: number;
  }[];
};

export type Policies = HotelPolicies | FlightPolicies;

type RawTier = {
  daysBefore?: number;
  daysBeforeDeparture?: number;
  refundPercent: number;
};

function toTiers(raw: RawTier[] | undefined): CancellationTier[] {
  return (raw ?? [])
    .map((t) => ({
      days: t.daysBefore ?? t.daysBeforeDeparture ?? 0,
      refundPercent: t.refundPercent,
    }))
    .sort((a, b) => b.days - a.days);
}

// GET /bookings/:type/:id/policies (PAY-02)
export async function getPolicies(
  type: BookingType,
  id: string,
): Promise<Policies> {
  if (type === "hotel") {
    const p = await apiFetch<{
      acceptedAt: string | null;
      hotelName: string;
      checkInTime: string;
      checkOutTime: string;
      cancellationTiers: RawTier[];
    }>(`/bookings/hotel/${id}/policies`);
    return {
      kind: "hotel",
      acceptedAt: p.acceptedAt,
      hotelName: p.hotelName,
      checkInTime: p.checkInTime,
      checkOutTime: p.checkOutTime,
      tiers: toTiers(p.cancellationTiers),
    };
  }
  const p = await apiFetch<{
    acceptedAt: string | null;
    legs: (Omit<FlightPolicies["legs"][number], "tiers"> & {
      cancellationTiers: RawTier[];
    })[];
  }>(`/bookings/flight/${id}/policies`);
  return {
    kind: "flight",
    acceptedAt: p.acceptedAt,
    legs: p.legs.map(({ cancellationTiers, ...leg }) => ({
      ...leg,
      tiers: toTiers(cancellationTiers),
    })),
  };
}

// POST /bookings/:type/:id/accept-policies (PAY-02, stored with a timestamp)
export function acceptPolicies(type: BookingType, id: string) {
  return apiFetch<{ bookingId: string; acceptedAt: string }>(
    `/bookings/${type}/${id}/accept-policies`,
    { method: "POST" },
  );
}

// --------------------------------------------------------------- payments

export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "CANCELLED";

export type Payment = {
  id: string;
  status: PaymentStatus;
  failureMessage: string | null;
  amountMinor: number;
  currency: string;
  bookingSettled: boolean;
};

// The backend answers with a paymentId when a payment already exists (409)
// or when the card was declined (402).
export function paymentIdFromError(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  const details = err.details as { paymentId?: unknown } | undefined;
  return typeof details?.paymentId === "string" ? details.paymentId : null;
}

// POST /payments – paymentMethodId is the pm_... token from Stripe.
// The card number itself never comes here (PAY-01).
export function createPayment(
  type: BookingType,
  bookingId: string,
  paymentMethodId: string,
) {
  return apiFetch<Payment>("/payments", {
    method: "POST",
    body: JSON.stringify({ bookingType: type, bookingId, paymentMethodId }),
  });
}

// POST /payments/:id/retry – only for a FAILED payment, before the hold ends.
export function retryPayment(paymentId: string, paymentMethodId: string) {
  return apiFetch<Payment>(`/payments/${paymentId}/retry`, {
    method: "POST",
    body: JSON.stringify({ paymentMethodId }),
  });
}

// GET /payments/:id
export function getPayment(paymentId: string) {
  return apiFetch<Payment>(`/payments/${paymentId}`);
}
