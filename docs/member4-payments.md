# Member 4: payments, refunds, notifications

Integration contracts for `backend/src/payments`, `refunds` and `notifications`.
Read the code for the full behaviour; this page lists what other modules rely on.

## Payment flow

1. The user accepts the booking's policies (`POST /api/bookings/:type/:id/accept-policies`, requires a verified email).
2. `POST /api/payments` with `{ bookingType, bookingId, paymentMethodId }` (verified email required). Payments asks the booking module's gateway whether the booking is payable, then charges through Stripe (test mode).
3. The booking is confirmed only after Stripe reports success (webhook, `GET /api/payments/:id` or the reconciler job). There is no public "paid" flag and no manual confirm endpoint.
4. `POST /api/payments/:id/retry` retries a `FAILED` payment while the hold is still open.

Money is an integer in minor units (`amountMinor`, e.g. cents). One active payment per booking (unique index).

## Booking gateway

`BookingGateway` in `backend/src/payments/gateways/booking-gateway.ts`. One adapter per booking type, registered in `BookingGatewayRegistry` (`flight`: Member 2, `hotel`: Member 3).

| Method | Contract |
| --- | --- |
| `getPolicies(bookingId, userId)` | Policies saved on the booking. |
| `acceptPolicies(bookingId, userId)` | Stores acceptance with a timestamp. |
| `getPayable(bookingId, userId)` | Returns `{ bookingId, userId, amountMinor, currency, paymentDeadline, reference? }`. Must throw if not pending, hold expired, or policies not accepted. |
| `confirmPayment({ bookingId, userId, paymentId, amountMinor, currency })` | Returns `'confirmed'`, `'already-confirmed'` or `'late-payment-requires-compensation'` (Payments then refunds in full). |

A missing gateway fails closed with 503.

## Booking actions (Members 2 and 3 to Payments and Notifications)

Booking modules deliver `IncomingBookingAction` (`backend/src/payments/receivers/booking-action.ts`) to `BookingPaymentsReceiver.deliver` and `BookingNotificationsReceiver.deliver`.

```ts
{ id, bookingId, kind, userId?, ownerId?, reference?, paymentId?, amountMinor?, amount?, currency? }
```

- Flights send `userId` + `amountMinor`; hotels send `ownerId` + `amount` (minor units). Both are accepted.
- `id` is the stable **sourceActionId**, formatted `<flight|hotel>:<bookingId>:<kind-suffix>`, e.g. `flight:<bookingId>:refund-request`. A `hotel:` prefix selects the hotel gateway, anything else is a flight. Receivers deduplicate on it, so resending is safe. Payments stores it as `sourceActionId` on the refund; Notifications stores it as `sourceKey`.
- Late-payment compensation refunds use `late:<paymentId>`.

Action kinds:

| Receiver | Kind | Effect |
| --- | --- | --- |
| Payments | `refund-request` | Refund of `amountMinor` against `paymentId`, checked against the stored payment before Stripe is called. |
| Payments | `expiry-intent-cancellation` | Cancels open Stripe intents for the expired booking. |
| Notifications | `confirmation-notification` | `BOOKING_CONFIRMED` |
| Notifications | `cancellation-notification` | `BOOKING_CANCELLED` |
| Notifications | `expiry-notification` | `BOOKING_EXPIRED` |
| Notifications | `schedule-change-notification` | `FLIGHT_SCHEDULE_CHANGED` |

Unknown kinds are rejected with 400. Accepting a delivery does not prove a refund completed: read the refund status (`GET /api/refunds/:id`, PENDING / REFUNDED / FAILED).

## NotificationsService

- `create(input)`: with `sourceKey`, a duplicate returns the existing notification; a duplicate key without `sourceKey` is a 409.
- `createForMany(userIds, input)`: with `sourceKey`, each recipient gets the key `<sourceKey>:<userId>`; recipients already notified are skipped. Returns the number created.
- Email is sent best-effort when SMTP is configured.

## Stripe webhook

`POST /api/payments/webhook`, called by Stripe only. The signature is verified over the exact bytes, so the app must run with `rawBody: true` (`backend/src/app.options.ts`, used by `main.ts`). Missing body or signature gives 400; the response is `{ received: true }`. Events may arrive late, twice or out of order: Payments always re-reads the latest PaymentIntent from Stripe. If the booking module is down the webhook answers 503 so Stripe retries.

## Reconciler

`PaymentsReconciler` re-checks stuck payments every `PAYMENTS_RECONCILE_MS`. After `MAX_SETTLE_ATTEMPTS` (20) failed attempts to confirm a succeeded payment it stops retrying, logs an error and sets `reconcileGaveUpAt` on the payment. Find them with `{ status: 'SUCCEEDED', bookingSettled: false, reconcileGaveUpAt: { $ne: null } }`; a person must settle or refund them.

## Environment variables

| Variable | Notes |
| --- | --- |
| `STRIPE_SECRET_KEY` | Required; the app does not start without it. Use a test key. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook endpoint. |
| `PAYMENTS_RECONCILE_MS` | Optional, default 60000, `0` turns the job off. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional email; unset `SMTP_HOST` skips mail. |

## Tests

`npm test -- src/payments src/refunds src/notifications` (in-memory fakes, no Stripe, no database).
