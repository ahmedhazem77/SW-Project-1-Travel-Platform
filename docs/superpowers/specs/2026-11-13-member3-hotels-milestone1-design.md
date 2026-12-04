# Member 3: Hotels and Hotel Bookings - Milestone 1

Status: approved by the user on November 13, 2026; scoped backend implemented November 14. Isolated verification passed; real peer integration remains pending. See the [implementation report](../../member3-implementation-report.md).

November 14 user-approved safeguard: bookings, searches, dated details, public availability and moderator calendar requests accept at most 366 nights. Longer stored moderator availability ranges are allowed and validated without expanding dates.

## Intent and scope

Deliver Member 3's mandatory NestJS backend for the November 20, 2026 Swagger evaluation: hotels, individually bookable rooms, availability, policies, search, reservations, safe inventory allocation, cancellations, and completed-stay eligibility. Member 3 is Yassin Diab; his scope is Member 3 only.

The user selected transactional room-night records. No shared interfaces have been agreed with the other members. Integration boundaries below describe what this design needs; method names and payloads remain subject to coordination.

Requested document order: this spec, its approval, the implementation plan, then separate coordination proposals for Members 2 + 4, Members 2 + 5, and Member 6. Do not write or send those proposals before the implementation plan exists.

## Sources and existing backend

- `/home/sico/Downloads/DB design.pdf`: nine-page team draft, especially pages 6-9. Its schemas and statuses are starting points, not final acceptance criteria.
- `/home/sico/Downloads/GIU_2617_70_35615_2026-11-03T10_05_28.pdf`: fourteen-page university specification, especially sections 6.3, 6.4, 7.1, 8.5, 8.6, 10, 11, and 13.
- [Official requirements workbook](https://docs.google.com/spreadsheets/d/17WYE0p9EHUn-GUDrtqtCAekhqecOX8H1/edit?gid=874030513), accessed November 13, 2026. The mandatory sheet supplies the exact rules below and overrides the team's draft.
- Freshly fetched `origin/develop`: one NestJS backend, Mongoose/Atlas configured through `MONGODB_URI`, Swagger at `/api/docs`, and `/api` prefix. `HotelsModule`, `RoomsModule`, and `HotelBookingsModule` already exist but are empty. Authentication and Payments are also empty. The main branch contains only a README.

Extend those three existing modules. Do not create another NestJS project. Preserve unrelated files, including the existing untracked `.serena/` directory. Develop on a feature branch from current `develop`; PRs target `develop` and require the team leader's review.

## Goals, non-goals, and failure conditions

Goals:

- Cover all mandatory Member 3 hotel and reservation behaviors with validated, authorized, documented endpoints.
- Keep booking and inventory state correct under concurrent requests, process restarts, retries, and repeated payment callbacks.
- Preserve the price and cancellation terms applicable to each reservation.
- Provide narrow integration operations for the responsible module owners.
- Produce meaningful automated proofs, a Swagger demonstration checklist, setup documentation, and an accurate `AI_PROMPTS.txt` entry.

Outside Member 3's implementation: authentication/session management; administrator account management; flight functionality; Stripe SDK/webhooks/payment retries/refund execution; notification UI/storage; itineraries; review CRUD/ratings aggregation; reference-data seeding; the shared upload infrastructure; frontend and deployment. Member 3 consumes their outputs and implements hotel-specific validation and business rules.

Optional hotel review replies are excluded. No partial reservation cancellation, room-type inventory pools, dynamic nightly pricing, or speculative generic booking engine. Per-night price overrides in the team draft are unnecessary for the mandatory fixed nightly-price calculation.

Failure conditions include double booking, partially held multi-room reservations, trusting a client-supplied payment result or price, unauthorized provider access, silently bypassed dependencies, and claiming cross-module integration is finished when only mocks have been tested.

## Approaches

1. **Selected by the user: transactional room-night allocations.** A unique `(roomId, localDate)` index prevents duplicate active allocations. One MongoDB transaction covers all rooms, nights, and the booking. This matches the draft and gives a direct correctness guarantee. It requires a transaction-capable MongoDB replica set, which Atlas supplies; automated integration tests need an equivalent environment.
2. **Considered: range reservations with shared serialization.** Overlap queries are protected by a locking mechanism across booking and availability changes. This can work but requires more locking/recovery logic and is harder to demonstrate than unique room-night allocations. An unprotected check-then-insert is not a valid alternative.

## Ownership inside Member 3

- **Hotels:** profiles, provider state changes requested by Administration, check-in/out times and cancellation policy, public details, hotel search, and hotel review-summary composition using Member 6's read operations.
- **Rooms:** individual room definitions, bookable/blocked ranges, room status, and moderator availability views.
- **Hotel Bookings:** room-night allocation ownership; pending holds, confirmed/expired/cancelled/completed transitions; price/policy snapshots; expiry/completion reconciliation; cancellation quotation; review eligibility; durable handoffs for booking-related external actions.

Keep controllers thin. Put validation and state transitions in the responsible services, using one shared transaction/session for a multi-document operation. Do not let Payments, Administration, or Reviews directly mutate hotel booking or allocation collections.

## Required behavior and traceability

| Requirement | Member 3 behavior |
| --- | --- |
| HTL-01, HTL-02 | Admin creates hotel; assigned hotel moderator edits it. Profile includes name, address, city/country, description, photos, star class and amenities. Public details include policies, times, ratings/reviews and dated availability when requested. |
| HTL-03 | Individually bookable room: hotel-unique number/name, type, beds, occupancy at least 1, positive nightly price. |
| HTL-04, HTL-05 | Define non-overlapping bookable ranges; edit room details and availability. Price changes leave reservation snapshots unchanged. Availability changes preserve confirmed reservations; this design also protects unexpired pending holds. |
| HTL-06 | Block ranges, deactivate or delete rooms. Reject interference with confirmed reservations or unexpired pending holds. Delete only rooms that have never been reserved; otherwise deactivate when allowed. |
| HTL-08 | Moderator's dated room view shows Available, Booked with reservation reference, or Blocked; include pending-hold state separately so it cannot appear available. |
| HTL-09, HTL-10 | Store standard check-in/out times and cancellation tiers. Thresholds are unique nonnegative integer days, percentages 0-100. Choose the highest threshold not exceeding days remaining; no matching tier means 0%. |
| HTL-11 | Search by city or country, dates, guest count, room count (default 1). Only active hotels with a feasible selection of the requested number of rooms, free for the entire stay and with enough combined occupancy, qualify. |
| HTL-12 | Inclusive nightly-price bounds using cheapest qualifying room; minimum average rating 1-5; exclude unrated hotels when rating-filtered; sort by price or rating. Paginate with deterministic tie-breaks. |
| HTL-15 | List all available rooms for the dates, including type, beds, occupancy, nightly price and total stay price. |
| HTL-16 | One reservation holds distinct rooms in one hotel for identical dates. Assign adults and children aged 0-17 per room; at least one adult in the reservation; respect each room's capacity. Total is the sum of nights times each room's booking-time nightly price. |
| HTL-17, HTL-18 | Hold all selected rooms together for exactly 10 minutes. Reject the whole request on any conflict. Confirm only from verified payment; generate unique reference and request in-app notification. Expire and release when payment has not succeeded within the allowed hold. |
| HTL-20, HTL-22 | Owner can list/group and inspect reservations; assigned moderator can view their hotel's reservations; admin can inspect through the admin integration. |
| HTL-21 | Owner can preview refund then confirm whole-reservation cancellation before check-in date. Cancel booking and release all nights atomically; request Stripe refund only when amount is positive. |
| HTL-23 | Transition eligible stays to Completed; provide authoritative owner/completion eligibility to Member 6. One review per completed reservation regardless of room count is enforced by Member 6's unique booking index. |
| HTL-24 | Read review summary/list from Member 6 for public hotel details and rating-based search; Member 6 owns review endpoints and aggregation updates. |
| PAY-01/02/03, GEN-01/08/11/12, ACC-11/15 | Integrate verified payment, accepted policies, refunds, notifications, shared validated image uploads, exact lifecycle, official reference IDs, ownership, and provider status. |

## Data model and invariants

Use MongoDB ObjectIds for internal relationships and the agreed reference-data mapping for official cities/countries. Do not invent seed records. Snapshot historical display fields needed for booking details so later profile changes do not rewrite purchased terms.

| Collection | Principal fields and safeguards |
| --- | --- |
| `hotels` | Profile, city/country references, IANA time zone, active/inactive state, standard check-in/out times, cancellation policy/version, currency, inventory revision, timestamps. |
| `rooms` | `hotelId`, unique room number/name, type, beds, maximum occupancy, positive integer nightly price, active state, inventory revision, `everReserved`, timestamps. Unique `(hotelId, roomNumber)`. |
| `roomAvailability` | Room, half-open start/end local dates, kind `bookable` or `blocked`. Index room/date boundaries; service enforces non-overlapping ranges of each kind under room serialization. Every occupied night must be bookable and unblocked. |
| `roomNightLocks` | Room, local night date, booking ID. Unique `(roomId, localDate)`. Contains allocations for pending/confirmed stays only; released records are deleted. Booking history stays in `hotelBookings`. No TTL index controls these allocations. |
| `hotelBookings` | Owner/hotel/room references; room/guest snapshots; dates; currency and per-room nightly-price snapshots; total minor units; policy/version and time-zone/check-in/out snapshots; policy acceptance timestamp; status; hold deadline; verified payment identity; unique confirmed reference; cancellation/refund decision; bounded durable integration actions; timestamps. |

Index booking owner/date, hotel/date, pending expiry and confirmed checkout for their actual queries. Make confirmed reference unique where present. A caller's idempotency key is unique per owner; retries with identical normalized input return the original reservation, and changed input with the same key conflicts. Retrying an expired reservation never creates a new hold under its old key.

Dates are validated `YYYY-MM-DD` hotel-local calendar dates. A stay consumes `[checkIn, checkOut)`; adjacent stays may share checkout/check-in date. Reject invalid dates, check-in in the hotel's past, duplicate room IDs, mixed hotels, unavailable nights, or insufficient per-room occupancy. Calculate night counts with calendar arithmetic, unaffected by daylight-saving changes. Store real timestamps in UTC.

All rooms in a hotel use the hotel's currency. Monetary values are nonnegative safe integers in that currency's minor units; account for currencies with zero or three decimal places. Reject overflow. Server computes totals; clients cannot set them.

Photo metadata accepts only URLs/identifiers produced by the team's validated upload mechanism, with at most five hotel JPG/PNG images, 5 MB each (GEN-08). Reuse Member 6's shared media implementation; do not trust arbitrary remote URLs as proof that a file passed validation.

## Transactions and concurrent inventory changes

A unique room-night index is necessary but does not alone serialize booking against room blocking or provider deactivation. Use write conflicts on existing parent documents as serialization points:

1. Inventory-affecting hotel operations increment the hotel's inventory revision; operations concerning selected rooms increment room revisions in stable ID order within the transaction.
2. Booking creation and moderator changes re-read active state, room state, availability, pricing and policy within that transaction after acquiring those writes. Provider state transitions from Administration must use the Hotels-owned operation that participates in this protocol.
3. Insert the pending booking and every requested room-night allocation in one transaction, and set each selected room's `everReserved`. A failed allocation aborts everything. Map genuine inventory conflicts to 409; retry supported transient transaction errors with a bounded policy.
4. Expired overlapping holds are reclaimed through the booking owner's conditional expiry operation, including every room in that old booking. Never delete a lock solely because its timestamp is old while leaving its booking pending.
5. Cancellation, expiry and completion conditionally update the booking and remove its allocations in the same transaction. Delete by booking ID so a repeated release cannot remove a later reservation's locks.

The invariant is: every active allocation belongs to its single pending or confirmed booking, and every required night of that booking is allocated. Operations that lose a status race make no changes. Tests must cover moderator changes racing with booking creation, not only two booking requests racing.

## Booking lifecycle, reconciliation and payments

Only GEN-11 transitions are allowed:

| From | To | Condition |
| --- | --- | --- |
| Pending Payment | Confirmed | Trusted payment outcome matches booking owner/reference, amount and currency, accepted policy is recorded, deadline has not passed, and all allocations remain owned by this booking. |
| Pending Payment | Expired | Deadline reached; conditional transition wins against confirmation; all allocations released and payment-intent cancellation requested. |
| Confirmed | Cancelled | Authorized whole-booking cancellation before check-in; snapshot-based refund decision and inventory release committed together. |
| Confirmed | Completed | Hotel-local checkout date has passed. |

Persist internal status names consistently, including `completed`; labels in Swagger may use the workbook's names. No payment-failed booking status. A failed payment leaves the hold intact for retries until its original deadline. It never extends the hold. A confirmed booking cannot expire.

Run a periodic, restart-safe reconciliation routine and also reconcile relevant overdue bookings before availability or eligibility decisions. Multiple application instances may run it: conditional transactions make actions idempotent. Use actual current time inside retries; never let a stale transaction retry reuse a deadline check indefinitely. TTL deletion is not the expiry mechanism.

Payments owns Stripe signature verification, intent ownership, retries, and avoiding duplicate successful charges. Hotel Bookings receives trusted server-side outcomes and owns state changes. No public endpoint accepts `paid: true`. Replayed successful callbacks return the existing result without regenerating references or notifications.

Assistant-proposed deadline rule: confirmation must win while the hold is still valid; a late webhook must never revive an expired reservation or displace a new allocation. Member 4 handles cancellation/refund of a late successful charge. This rule and its failure/retry tests require agreement with Members 2 + 4 before integration.

Persist bounded integration actions alongside booking transitions (confirmation notification, expiry intent cancellation, cancellation notification/refund request). Dispatch only after commit, retry unfinished actions after restart, and use stable action IDs. External Stripe/network calls never occur inside a transaction callback. Receiving modules must deduplicate action IDs; a delivery timeout must not cause duplicate refund or notification. This small durable handoff avoids a separate general event bus or new external infrastructure. Member 3 implements delivery of its actions, not the receiving payment or notification functionality.

If dependencies are absent, expose integration readiness honestly and test with explicit test doubles. Never ship bypass authentication, fake payment verification, pretend refunds succeeded, or silently discard notification requests.

## Policies, cancellation and completion

Snapshot the hotel's current cancellation tiers, check-in/out times, time zone, room prices and currency when the pending reservation is created. Payment-facing policy display/acceptance uses that same snapshot, even if the live hotel changes later. Member 4's acceptance endpoint delegates timestamped recording to the booking owner. Block payment/confirmation until accepted.

Provide an owner-only cancellation quotation operation in addition to the university's cancellation endpoint. Compute days remaining using hotel-local calendar dates and the snapshotted tiers; choose the highest applicable threshold. Propose integer division rounding down for any fractional minor-unit refund, with the calculation visible in the quote. Zero refund does not create a Stripe refund request.

Cancellation requires explicit confirmation and the quotation identifier. Recompute at cancellation time; reject a changed quotation rather than silently accepting a different refund. Atomically record cancellation, release allocations and record the durable external actions. Repeated cancellation returns the same cancellation decision without another refund. Failure to deliver a refund request leaves a visible pending action; it does not reverse cancellation or reoccupy rooms. Member 4 remains responsible for refund status and retries.

Completion uses the workbook's literal date rule: the hotel's current local date must be later than the snapshotted checkout date. Reconcile on scheduled runs and eligibility reads. Member 6 receives the owner, booking/hotel IDs and completed eligibility from Hotel Bookings; the review write and unique booking index remain with Member 6.

## Search behavior

One Hotels-owned search service serves public endpoints and Member 5's itinerary integration. It returns availability from the same room/booking rules, not a second itinerary implementation. Search is advisory: booking creation revalidates inside its transaction.

Find rooms free on every requested night, within bookable ranges and outside blocks and live allocations. Expired holds are not treated as live inventory. A hotel qualifies only if a selection of the requested room count can accommodate the guests. Report the cheapest room that can participate in such a qualifying selection; do not label an unusable cheap room as the matching price.

Public results include hotel ID/profile summary, rating count/average when available, price and currency, qualifying room availability, search dates and pagination. Detailed room results include per-room occupancy, nightly price and stay total. Stable sorting uses an ID tie-break. Unrated hotels are excluded by minimum-rating filters; when sorting ratings without a filter, place unrated hotels last.

Assistant-proposed currency rule: monetary filtering or sorting requires a currency and searches that currency's hotel inventory. Do not compare raw amounts across currencies or silently reuse budget FX conversion. Cross-currency hotel search would be a separate team decision. Unfiltered search can return currencies explicitly.

## API and authorization coverage

Implement the university's expected hotel and reservation routes (minor consistent naming differences are allowed):

- Hotels: `POST /api/hotels`, `GET /api/hotels/search`, `GET/PATCH /api/hotels/:id`.
- Rooms: `POST /api/hotels/:id/rooms`, `PATCH/DELETE /api/hotels/:id/rooms/:roomId`, `GET /api/hotels/:id/rooms/available`.
- Availability: `POST/PATCH /api/hotels/:id/rooms/:roomId/availability`, `GET /api/hotels/:id/availability`.
- Policies and moderator bookings: `PUT /api/hotels/:id/policies`, `GET /api/hotels/:id/reservations`.
- Reservations: `POST/GET /api/hotel-bookings`, `GET /api/hotel-bookings/:id`, `POST /api/hotel-bookings/:id/cancellation-quote`, `POST /api/hotel-bookings/:id/cancel`.

Member 6 implements review routes, including `/api/hotel-bookings/:id/review` and `/api/hotels/:id/reviews`. Member 4 implements the generic booking-policy acceptance, payment and refund routes. Administration implements admin routes and calls Hotels for provider changes. No Member 3 public booking-confirmation endpoint.

Guests can search and inspect public details. Admin creates hotels. Assigned hotel moderators edit their hotel's profile, rooms, availability/policies, and inspect that hotel's reservations. Authenticated travelers create and access their own bookings; admins may inspect all bookings. Enforce account status and provider assignment through Member 1's real guards/request-user context. Do not assume a role label alone authorizes an arbitrary hotel ID.

Validate DTOs and allowlist mutable fields. Reject malformed IDs, unsupported currency/reference IDs, bad dates/ranges, invalid tiers and pagination, and invalid guest allocations. Return consistent 400 validation errors, 401 unauthenticated, 403/404 unauthorized or inaccessible resources, and 409 inventory/state conflicts. Swagger documents request/response schemas, requirement IDs, authentication, success examples and error cases. Cookie authentication must follow the university requirement; coordinate any shared Swagger/global-validation wiring rather than introducing a competing convention.

## Integration decisions requiring team coordination

These are dependencies, not agreements or work assigned to Member 3:

- Member 1: request-user identity/roles, provider assignment guards, cookie authentication, account-status checks; provider deactivation delegates to the Hotels inventory protocol. Deactivated hotels disappear from search and reject new holds; existing confirmed bookings remain valid.
- Members 2 + 4: lifecycle names including completed, original hold deadline, trusted confirmation payload, policy acceptance ownership, late payments, retries, action deduplication and cancellation/refund responsibilities.
- Members 2 + 5: reusable hotel/flight search conventions, destination/reference IDs, local dates, guest/room inputs, currency handling and pagination. Member 3 supplies hotel search only.
- Member 6: reference-data identifiers, validated media integration, review eligibility, one-review-per-booking uniqueness, review-summary reads and rating updates for search.
- Member 4: real refund/notification handoffs and visibility of unfinished actions.

Assistant-proposed provider rule: holds created before hotel deactivation retain their original deadline and may complete payment; deactivation stops new holds and never cancels confirmed bookings. Coordinate this interpretation with Members 1 + 4 before integration.

## Verification and delivery

Use the smallest meaningful suite that proves the invariants:

- Unit tests for calendar nights/local-date boundaries, validation, guest assignment, immutable pricing/policies, cancellation tiers/rounding, lifecycle permissions, and review eligibility.
- Integration tests on a transaction-capable MongoDB instance: two competing bookings produce at most one allocation; overlapping multi-room failure leaves no partial booking/locks; adjacent stays succeed; blocking/deactivation/deletion races serialize safely; payment-vs-expiry yields exactly one allowed terminal transition; repeated cancellation/expiry cannot release another booking's locks.
- Test failed-payment retries inside the same hold, overdue-hold reclamation, server restart reconciliation, duplicate callbacks/actions, late payment rejection, durable external handoff retry, unique room/reference/idempotency keys, and room deletion after any reservation history.
- API tests for owner/moderator/admin boundaries, public search, full-stay/multi-room occupancy matching, price/rating filters, missing real dependencies, request validation and documented error responses.
- Swagger walkthrough of hotel creation, moderator setup, rooms/ranges/policies, search, reservation, accepted policies, real Stripe test-mode confirmation with Member 4, cancellation/refund, expiry, and completed-stay eligibility/review integration with Member 6. Automated requests are required to prove concurrent behavior; sequential Swagger clicks cannot prove it.

Run project build, lint and relevant tests. Record separate results for isolated Member 3 tests and real cross-module integration. A module can be ready for integration while team end-to-end checks remain pending; do not call the milestone complete until mandatory integrations are demonstrated.

Update setup/API documentation and `AI_PROMPTS.txt` with significant design and implementation assistance. Keep credentials in local `.env` only. Commit meaningful requirement-linked changes on the feature branch; open a scoped PR to `develop` for the team leader. Do not deploy, merge or send team messages as part of this design task.

## Decisions and work left to the builder

User-decided: Member 3 only; transactional room-night allocations; spec then implementation plan then coordination proposals.

Assistant-proposed for approval: extend the existing three modules; active-only allocation records with transactional deletion; parent inventory revisions for competing edits; booking-owned state transitions and bounded durable integration actions; snapshotted policies/prices; explicit hotel time zones; literal next-local-day completion; currency-scoped money filters/sorts; floor minor-unit refund rounding; previously created holds surviving provider deactivation within their original deadline.

The builder may choose class/DTO names, exact file layout within the three modules, query/index optimizations, timer mechanism, test fixtures and standard transaction retry limits. Choose installed/platform mechanisms where suitable. Do not introduce general-purpose frameworks or implement another member's module. Confirm the exact test MongoDB setup and agreed external interfaces during planning/integration; uncertainty must not become a runtime bypass.
