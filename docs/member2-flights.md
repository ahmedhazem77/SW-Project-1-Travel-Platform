# Member 2: flights and flight bookings

Mohannd. Airlines, flights, flight holds and flight bookings (FLT-01 to FLT-30,
the flight side of PAY-02). Swagger tags: Airlines, Airports, Flights, Flight Bookings.

## How a booking goes

1. `GET /api/flights/search`
2. `POST /api/flight-bookings/hold` holds the seats for 10 minutes (FLT-22). Send a new
   `idempotencyKey` per attempt; the same key returns the same hold.
3. `POST /api/flight-bookings` adds passengers and extra baggage and creates a
   `pending_payment` booking. The price and the airline's policy versions are saved on it.
4. Payments calls `confirmPayment` after Stripe is verified. Nothing else can confirm.
5. If nobody pays, the worker (every 30 s) expires the booking and gives the seats back.

Statuses: booking `pending_payment | confirmed | cancelled | expired`, flight
`scheduled | cancelled | departed`.

## What the other members call

All of this is `FlightBookingsService` (exported by `FlightBookingsModule`), by dependency
injection, never over HTTP.

**Member 4 (payments)**

| Method | Use |
| --- | --- |
| `getPolicies(bookingId, userId)` / `acceptPolicies(...)` | PAY-02. Acceptance is stored with a time. |
| `getPayable(bookingId, userId)` | Before creating the Stripe payment. Gives amount and currency, and throws if the booking is not pending, past its deadline or policies are not accepted. |
| `confirmPayment({bookingId, ownerId, paymentId, amountMinor, currency})` | After Stripe is verified. Safe to repeat. Returns `confirmed`, `already-confirmed` or `late-payment-requires-compensation` (money was taken but the booking can't be confirmed, so Payments must refund it). |

Refunds and notifications are saved on the booking as actions (`booking.actions`) in the same
update as the status change, then delivered by the worker through two adapters:
`FLIGHT_PAYMENTS` (`refund-request`, `expiry-intent-cancellation`) and `FLIGHT_NOTIFICATIONS`
(`confirmation-`, `cancellation-`, `expiry-`, `schedule-change-notification`). Bind them in
`src/flights/flight-dependencies.module.ts`. Until then they are `null` and actions stay
pending. Action ids are stable (`flight:<bookingId>:<kind>`), so the receiver must ignore an
id it has already handled. A refund request carries `paymentId` and `amountMinor`.

**Member 1 (auth)**: bind `FLIGHT_IDENTITY` (`authenticate(request)` returning
`{userId: ObjectId, role: 'traveler' | 'airline_moderator' | 'admin'}`, and
`assertAirlineAssignment(actor, airlineId)`). Without it every protected route answers 503.
For ACC-15 use `AirlinesService.setStatus(id, 'active' | 'inactive')`; for ACC-17 use
`FlightBookingsService.listForAdmin(...)`.

**Member 5 (itineraries)**: `FlightSearchService.search(FlightSearchQueryDto)`, exported by
`FlightsModule`. Result: `{tripType, outbound: {items, meta}, inbound?}`.

**Member 6 (reference data, exports)**: airports are read from the `airports` collection
(`src/flights/schemas/airport.schema.ts`, read-only: `iataCode, name, city, country, timezone`).
Replace it with your schema and tell me if the field names differ. The e-ticket route returns
data only (`getETicket`); the PDF is yours. The passenger export already returns CSV
(`passengerCsv`).

## Choices to confirm

- **Platform currency (PAY-04)**: not named in the workbook rows I had. `PLATFORM_CURRENCY`,
  default `USD`.
- Days remaining for a refund = whole 24 h periods until departure. Tier percentages are whole numbers.
- Round trips use the outbound flight's tiers and departure for the whole booking (FLT-12).
- Passenger type (adult, child, infant) is worked out on the outbound departure date.
- A flight number can't repeat for the same airline on the same local departure date.
- Moderators type local times (`2026-12-20T10:30`). A time the clock skips (spring forward) or shows
  twice (clocks go back) is refused with a 400 instead of guessed. For the repeated hour, add the UTC
  offset: `2026-10-25T01:30+01:00` (first) or `+00:00` (second).
- If a seat counter update fails inside a transaction, the whole change rolls back and the request
  fails with a 500. The 30 s worker logs it and carries on with the other records.
- Cabin prices are per adult or child; infants pay 10%, rounded down.

## Tests

`npm test` (unit) and `npm run test:member2:integration` (in-memory MongoDB replica set,
first run downloads the binary). Never run against Atlas.
