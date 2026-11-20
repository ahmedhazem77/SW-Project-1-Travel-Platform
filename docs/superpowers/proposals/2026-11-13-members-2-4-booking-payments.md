# Proposal to Members 2 + 4: booking and payment boundaries

**Status:** Proposed for team agreement; not an agreed or implemented contract. Prepared by Member 3 for discussion, not sent.

**Basis:** [Approved hotel design](../specs/2026-11-13-member3-hotels-milestone1-design.md) and [implementation plan, Tasks 5–8 and 10](../plans/2026-11-13-member3-hotels-milestone1.md).

Member 3 will own hotel inventory and hotel reservation state. We need a narrow handoff to Payments that can be tested with both hotel and flight bookings, while each booking module retains its own rules.

## Ownership

| Owner | Responsibility |
| --- | --- |
| Member 3 | Hotel room-night allocations, hotel hold deadline, price/policy snapshots, hotel state transitions, cancellation decision and hotel review eligibility |
| Member 2 | Flight inventory and flight reservation rules/transitions; please provide the flight-specific interface and timing rules |
| Member 4 | Stripe verification, payment records/intents, retries, preventing duplicate successful charges, refund execution/status, and notification handoff |
| Member 1 | Real cookie identity, account status, roles and provider assignment; Administration calls Member 3's provider-state operation |

Use exported NestJS services in the existing backend. Neither Payments nor flight code writes Member 3's booking/allocation collections. We do not need a shared generic booking engine or internal HTTP between these modules.

## Requirements and proposed interpretations

The requirements establish hotel holds of **exactly 10 minutes**, verified payment before confirmation, policy acceptance, the booking lifecycle, whole-reservation cancellation/refund, and in-app notifications. That duration is a **hotel** rule; it does not define flight holds.

Hotel stored states will be `pending`, `confirmed`, `expired`, `cancelled`, `completed`. Failed payment leaves `pending` unchanged until its original deadline. No `payment-failed` booking state is introduced. Upcoming/Past/Cancelled are display groups, not additional states.

The approved Member 3 design proposes these interpretations for agreement across modules:

- Confirmation must win before the original hold deadline; equality is too late. Late success cannot revive an expired booking or take replacement inventory.
- Cancellation computes days using the booking's snapshotted IANA hotel zone and local dates; fractional minor-unit refunds round down.
- Pre-existing pending hotel holds survive provider deactivation until their original deadline; deactivation prevents new holds and preserves confirmed stays.
- Completed means the local date in the snapshot zone is later than checkout, following the workbook's literal date rule; checkout time is preserved but does not advance that transition.

## Proposed Member 3 service contract

Internal IDs below are `Types.ObjectId`; timestamps are UTC. `MinorUnits` is a nonnegative safe integer, `Currency` a validated currency code. Public DTOs serialize ObjectIds as strings.

```ts
acceptPolicy(ownerId: Types.ObjectId, bookingId: Types.ObjectId,
  policyVersion: number): Promise<BookingView>;

confirmPayment(outcome: {
  bookingId: Types.ObjectId; ownerId: Types.ObjectId;
  paymentId: string; amount: MinorUnits; currency: Currency;
}): Promise<{
  booking: BookingView;
  disposition: 'confirmed' | 'already-confirmed'
    | 'late-payment-requires-compensation';
}>;
```

`paymentId` is the stable **Payments-owned payment record identifier**, not a Stripe PaymentIntent ID or webhook event ID. Payments owns the mapping to Stripe and verifies that record's booking/owner/amount/currency binding. Replayed callbacks keep the same record ID; a different successful payment record on an already paid booking is a conflict requiring Payments reconciliation.

Member 4's authenticated policy endpoint reads the owner's `BookingView` through `HotelBookingsService.get(actor, bookingId)`, displays its stored policy/price/currency, then delegates acceptance to `acceptPolicy`. Member 3 records server acceptance time against that snapshot version. Reading the live hotel policy is insufficient. No payment attempt or confirmation proceeds without accepted snapshot terms; retries never extend the hold.

Only trusted Payments code calls `confirmPayment`; there is no public `paid:true` or hotel confirmation endpoint. Member 3 checks ownership, exact total/currency, acceptance, deadline and every allocation. Duplicate matching success returns the original reference and creates no second notification. Wrong terms fail with a conflict. Payments owns the durable response to late successful charges and ambiguous successful-payment outcomes.

## Cancellation and durable actions

Member 3 offers an owner-only quote, then cancellation with `{quoteId,confirm:true}`. It recomputes at cancellation time and rejects changed terms. The transaction records cancellation, releases inventory and stores its external actions; a refund delivery problem never reoccupies rooms.

```ts
type BookingAction = {
  id: string; bookingId: string; ownerId: string;
  kind: 'confirmation-notification' | 'expiry-intent-cancellation'
    | 'cancellation-notification' | 'refund-request';
  paymentId?: string; amount?: MinorUnits;
  currency: Currency; reference?: string;
};
// Proposed receiving ports; only the relevant action kinds go to each.
PaymentsPort.deliver(action: BookingAction): Promise<void>;
NotificationsPort.deliver(action: BookingAction): Promise<void>;
```

Action IDs are `hotel:<bookingId>:<kind>`, with the hotel namespace preventing collisions with another booking type at shared receivers. Refund requests require the saved paymentId and positive refund amount; zero refund sends no refund request. Expiry may occur before a payment record exists, so Payments resolves/cancels outstanding hotel intents by booking ID when paymentId is absent. Confirmation notifications carry the saved reference.

Member 3 persists actions and retries after restart, always outside database transactions. Receivers must durably deduplicate the action ID: a timeout can occur after successful processing. Returning success means **durable acceptance**, not “Stripe has refunded the customer.” Member 4 owns refund progress and must provide its agreed read/status mechanism for the UI; Member 3 shows pending/delivered handoff status honestly.

## Acceptance tests to run together

- Exact original amount/currency and accepted snapshot confirm once; wrong owner/terms fail; the live hotel can change without changing purchased terms.
- Failed payment can retry within the same hold; `deadline-1ms` may confirm, equality cannot. Race payment against expiry and assert one valid outcome.
- Expire a multi-room hold, rebook its nights, then deliver old successful payment: replacement inventory stays untouched and Payments initiates the agreed compensation.
- Duplicate successful callback preserves reference; a different payment record for the same paid booking is reconciled by Payments without double booking.
- Crash after refund/notification acceptance but before Member 3 acknowledgement; replay the same ID and produce one receiver effect.
- Quote becomes stale at local midnight; cancellation rejects it. Repeat a successful cancellation and issue only one positive refund request.

## Decisions requested

1. Members 2 + 4: agree on lifecycle names and routing by booking type; supply flight-specific hold/expiry rules without borrowing the hotel duration.
2. Member 4: confirm payment-record ID semantics, policy acceptance delegation, late-charge compensation ownership, durable receiver deduplication and refund-status reads.
3. Members 1 + 4: confirm pending holds surviving provider deactivation; Members 2 + 4: review local-date/rounding choices where a common convention helps.
4. All: nominate the real adapter names and a shared Stripe test-mode session for the tests above.

Auth/Payments contracts are currently missing in the inspected backend. Member 3 can test explicit doubles, but unavailable runtime dependencies must fail closed and pending actions must remain visible. Real integration remains pending until these checks pass.
