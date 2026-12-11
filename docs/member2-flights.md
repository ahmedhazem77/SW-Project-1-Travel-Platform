# Member 2: flights and flight bookings

Mohannd. Airlines, flights, flight holds and flight bookings (FLT-01 to FLT-30,
the flight side of PAY-02). Swagger tags: Airlines, Airports, Flights, Flight Bookings.

## How a booking goes

1. `GET /api/flights/search`
2. `POST /api/flight-bookings/hold` holds the seats for 10 minutes (FLT-22). Send a new
   `idempotencyKey` per attempt; the same key returns the same hold.
3. `POST /api/flight-bookings` adds passengers and extra baggage and creates a
   `pending_payment` booking. The price and the airline's policy versions are saved on it.
4. Payments confirms through the flight gateway after Stripe is verified. Nothing else can confirm.
5. If nobody pays, the worker (every 30 s) expires the booking and gives the seats back.

Statuses: booking `pending_payment | confirmed | cancelled | expired`, flight
`scheduled | cancelled | departed`.

## Wiring into the app

My module never imports another member's code, so it merges in any order. It has three
ports. A port that is not bound answers 503, it never pretends. They are looked up when first
used (not injected at start-up), because Member 1's users code needs flight bookings and the
login adapter needs Member 1's guard, which would otherwise be a loop.

| Token | Bound to | Used for |
| --- | --- | --- |
| `FLIGHT_IDENTITY` | Member 1's `JwtAuthGuard` + `ModeratorAssignmentsService` | who is calling, and which airline a moderator may manage |
| `FLIGHT_PAYMENTS` | Member 4's `BookingPaymentsReceiver` | `refund-request`, `expiry-intent-cancellation` |
| `FLIGHT_NOTIFICATIONS` | Member 4's `BookingNotificationsReceiver` | confirmation, cancellation, expiry, schedule change |

The worker hands the saved actions to both receivers. Action ids are stable
(`flight:<bookingId>:<kind>`; schedule changes add `:<flightId>:<revision>`), so a repeated delivery is ignored by
the receiver. The id is saved as the notification `sourceKey`, so its format is visible to Member 4.

Per `docs/MERGING.md` this is done in `integ/flights-*` PRs after all six branches are on `develop`.

**Status of `integ/flights-payments`.** `AppModule` imports `PaymentReceiversModule` and binds both tokens with
`useExisting` (next to `FLIGHT_IDENTITY`), instead of the `flight-dependencies.module.ts` form suggested below: that module is
loaded by every host that includes flights (tickets, itineraries, the blog test apps), and importing the receivers there
makes all of them need `STRIPE_SECRET_KEY` (7 blog e2e suites failed to start). The lookup is lazy, so the binding
works from `AppModule`. Notifications reach
`BookingNotificationsReceiver`; `expiry-intent-cancellation` reaches `BookingPaymentsReceiver`.
`refund-request` is **enabled** (`REFUND_PAYMENT_CHECKED_BY_PROVIDER = true` in
`flight-dependencies.ts`) following the refund integrity safeguards merged in PR #23.
The payment receiver requires booking ID, owner, currency and payment details.
`RefundsService.requestRefund` validates booking type, booking ID, user and currency
against the stored payment before reserving money or calling Stripe.
Repeated requests with matching details are idempotent; mismatched requests are rejected.
Integration tests verify successful refund delivery, duplicate prevention and rejection
of incorrect booking, user and currency details. A delivery failure never fails the original request: the status change and the
action are saved in one transaction and the worker delivers later.

**`integ/flights-payments` (reviewer: Member 4).** Member 4 suggested binding these two directly
in `src/flights/flight-dependencies.module.ts`. **Not used** (see the status paragraph below: it makes every host
that includes flights need `STRIPE_SECRET_KEY`); the bindings are in `AppModule` instead:

```ts
@Module({
  imports: [PaymentReceiversModule],
  providers: [
    FlightDependencies,
    { provide: FLIGHT_PAYMENTS, useExisting: BookingPaymentsReceiver },
    { provide: FLIGHT_NOTIFICATIONS, useExisting: BookingNotificationsReceiver },
  ],
  exports: [FlightDependencies, FLIGHT_PAYMENTS, FLIGHT_NOTIFICATIONS],
})
export class FlightDependenciesModule {}
```

**`integ/flights-auth` (reviewer: Member 1).** Add `src/integration/flights-integration.module.ts`
and import it in `app.module.ts`:

```ts
@Injectable()
export class AuthFlightIdentity implements FlightIdentityPort {
  constructor(private readonly jwtGuard: JwtAuthGuard, private readonly assignments: ModeratorAssignmentsService) {}

  async authenticate(context: ExecutionContext): Promise<FlightActor> {
    await this.jwtGuard.canActivate(context); // cookie, session, suspended or deactivated account
    const user = context.switchToHttp().getRequest<{ user: AuthUser }>().user;
    const role = FLIGHT_ROLES[user.role]; // traveler, airline_moderator, admin
    if (!role) throw new ForbiddenException('This account has no access to flights');
    return { userId: new Types.ObjectId(user.userId), role };
  }

  async assertAirlineAssignment(actor: FlightActor, airlineId: Types.ObjectId): Promise<void> {
    const ok = await this.assignments.isAssigned(String(actor.userId), ProviderType.AIRLINE, String(airlineId));
    if (!ok) throw new ForbiddenException('You can only manage your assigned airline');
  }
}

@Global()
@Module({
  providers: [AuthFlightIdentity, { provide: FLIGHT_IDENTITY, useExisting: AuthFlightIdentity }],
  exports: [FLIGHT_IDENTITY],
})
export class FlightsIntegrationModule {}
```

`FLIGHT_ROLES` maps Member 1's `Role.TRAVELER`, `Role.AIRLINE_MODERATOR` and `Role.ADMIN` to
`'traveler'`, `'airline_moderator'`, `'admin'`. Hotel moderators get a 403 on flight routes.

**Member 4:** nothing to change for bookings. Their `payments/gateways/flight-booking.gateway.ts`
registers `'flight'` and calls `getPolicies`, `acceptPolicies`, `getPayable` and `confirmPayment`
on `FlightBookingsService`, which match my current signatures.

**Member 6:** in `tickets.module.ts` import `FlightBookingsModule` and bind
`{ provide: ETicketSource, useExisting: FlightBookingsService }` instead of the 503 placeholder.

**Member 1:** fill the `TODO(Member 2)` stubs from my services. `AdminModule` imports
`AirlinesModule` and `FlightBookingsModule`, `UsersModule` imports `FlightBookingsModule`, and:

| Their stub | Call |
| --- | --- |
| `providerExists('airline', id)` | `AirlinesService.findById(id)`, false on `NotFoundException` |
| `setProviderStatus('airline', id, status)` | `AirlinesService.setStatus(id, AirlineStatus.ACTIVE / INACTIVE)` |
| `listBookings({ type: 'flight', status, from, to, page })` | `FlightBookingsService.listForAdmin({ status, from, to, page })` |
| `hasUpcomingConfirmedFlightBookings(userId)` | `FlightBookingsService.hasUpcomingConfirmedBookings(userId)` |

Hotels stay `NotImplemented` until Member 3's equivalents are filled in.

## Checked on a local merge of all branches

I merged Members 1, 3, 4, 5, 6 and mine locally (nothing pushed), applied the wiring, and ran:
the build, `npm run start:prod` (no startup errors, 113 routes), and an end-to-end test with real
cookie logins and Member 6's real reference seed. It covers: 401 without a real login, moderators
limited to their own airline, booking and ownership, the PDF e-ticket, one notification and one
refund even when an action is delivered twice, the admin booking list, airline deactivation,
blocking account deletion with an upcoming flight, and 12 signed-in travelers racing for 3 seats
(exactly 3 holds, 9 conflicts). Stripe was replaced by a stub. In that run all three ports were
bound in one global module; Member 4's form above resolves the same tokens but was not run as written.

Member 4's real flight gateway (their commit `b863f6e`) was run separately against my current
service: it type-checks and its flow passes (register as `flight`, policies, accept, payable, confirm,
repeat, a different payment id, a late payment answering "compensation", another user refused).
Not checked: real Stripe, and the other members' hotel code beyond starting together.

### Found in the combination (not in my module)

- **Member 1:** `auth.controller.ts`, `admin.controller.ts` and `users.controller.ts` import
  `AuthUser` and express `Request`/`Response` without `import type`. With the locked TypeScript 6.0.3
  and `isolatedModules` this is `TS1272` and `npm run build` fails (20 errors).
- **Member 1:** `AuthModule` provides `IdentityService` but does not export it, so `JwtAuthGuard`
  cannot be created inside `UsersModule` or `AdminModule` and the app does not start
  (`UnknownDependenciesException`). Add `IdentityService` to the `exports` of `AuthModule`.
- **Member 5:** `itineraries-local-test.guard.ts` sets `request.user = { userId }`, which does not
  fit Member 1's `AuthUser` (`TS2322`). Their `*.spec.ts` files use the global `jest`, which does not
  exist under Member 3's ESM Jest config (`ReferenceError: jest is not defined`); they need
  `import { jest } from '@jest/globals'`.

## Other things the other members use

- **Member 5:** `FlightSearchService.search(FlightSearchQueryDto)`, exported by `FlightsModule`.
  Result: `{ tripType, outbound: { items, meta }, inbound? }`. Origin and destination accept an
  airport id or an IATA code.
- **Member 6:** airports are read from the `airports` collection through a read-only schema
  (`src/flights/schemas/airport.schema.ts`, fields `iataCode, name, city, country, timezone`), which
  matches your seeded data. The CSV passenger export is `FlightBookingsService.passengerCsv`.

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

`npm run test:member2:integration` runs my unit and integration tests from `test/jest-member2-integration.json` (in-memory
MongoDB replica set, first run downloads the binary). It does not depend on the shared Jest or
TypeScript config. My `*.spec.ts` unit tests also run under the shared `npm test`. Never run against Atlas.
