# Member 3: Swagger demonstration and integration checklist

Owner: Yassin Diab (Member 3).

This covers Hotels, Rooms and Hotel Bookings only. Isolated local tests do not verify the real peer integrations below. Do not call the whole milestone complete until those gates have evidence.

## Setup

1. Use the existing `backend/` project and lockfile: `npm ci`. Verified environment: Node 26.13.0, npm 12.2.1. Installed dependencies require Node 20.19 or newer.
2. Obtain the team's actual Atlas connection securely and configure local `.env`. Never commit credentials.
3. Register agreed real providers in `src/hotels/hotel-dependencies.module.ts`. Defaults deliberately fail closed. Never copy `test/member3` identity/payment doubles into application code.
4. Run `npm run start:dev`; Swagger is `/api/docs`. Application startup awaits safety indexes and fails on conflicting data rather than deleting records or serving unprotected inventory.
5. Align the real cookie name, session/account-status adapter and Swagger security configuration with Member 1. The pre-existing bearer Swagger setting is not an authentication implementation for these routes; it was not replaced with a guessed cookie scheme.

`HotelDependencies.readiness()` reports provider registration, not live health. Missing dependencies produce 503 on dependent operations. Cookies or client-supplied role headers cannot substitute for the missing identity provider.

## Real integration gates

| Gate | Owner | Required evidence | State |
| --- | --- | --- | --- |
| Cookie identity, roles, suspension | Member 1 + 3 | Real sessions; disabled accounts denied; agreed IDs and roles; `guestNames(userIds)` returns each user's display name for HTL-22 | Adapter built and tested on integration branch; needs Member 1 fixes (IdentityService export, `import type`) and joint HTTP test |
| Hotel assignment | Member 1 + 3 | Own hotel succeeds; substituted hotel denied | Adapter tested with real assignment service on integration branch |
| Provider deactivation | Members 1 + 3 + 4 | Hide search/new holds; retain confirmed stays and original pending deadlines; notify affected parties | Pending |
| Reference data | Member 6 + 3 | Official ID mapping, city/country relationship, supported currencies/exponents | Adapter tested on integration branch |
| Validated images | Member 6 + 3 | Trusted upload IDs, ownership, JPG/PNG only (GEN-08), five photos, shared 5 MB interpretation | Adapter over Member 6 `MediaLookupService` bound on `integ/hotels-media` and tested against the real lookup (ownership, JPG/PNG, 5 MiB, five photos); implemented, joint review pending: Member 6 and Member 3 still run the upload-to-attach check via `POST /api/media/images` |
| Policy acceptance | Member 4 + 3 | Display saved snapshot and delegate timestamped acceptance | Pending |
| Stripe test payments | Member 4 + 3 | Verified webhook success, failures/retries, original amount/currency/deadline, no card storage | Pending |
| Late/duplicate charges | Member 4 + 3 | Isolated payment-vs-expiry race test passes; real compensation still needed: compensation without reviving expired inventory or accepting duplicate payment records | Pending |
| Refunds/notifications | Member 4 + 3 | Durable receiver deduplication, timeout replay, real refund progress and in-app notification | Receivers bound; one-notification-on-redelivery tested; refund progress pending joint test |
| Itinerary reuse | Members 2 + 5 + 3 | Identical normalized hotel queries through the exported search service | Pending real itinerary consumer |
| Reviews/ratings | Member 6 + 3 | Owner/completed eligibility (now includes `checkOut`), unique hotelBookingId, CRUD and fresh rating summaries; bind `HOTEL_REVIEWS` to `ReviewsReadModule` after it reaches `develop` | `HOTEL_REVIEWS` bound to `ReviewReadService` on `integ/hotels-reviews`; summaries and visible-review lists tested against in-memory MongoDB (`reviews-wiring.integration.spec.ts`). Joint check with Member 6 pending; review CRUD and eligibility still Member 6's |

The [coordination proposals](superpowers/proposals/) are drafts, not evidence of agreement. The hotel code currently treats 5 MB as `5 * 1024 * 1024` bytes; align this with Member 6 before wiring uploads.

## Demonstration

Use actual returned IDs from the official reference records and API responses. Example dates must still be future dates in the hotel's local calendar.

Bookings, searches, dated details, room availability and calendar requests accept at most 366 nights. Oversized requests return 400 before dates are expanded. Stored moderator availability ranges may span longer periods.

- [ ] Authenticate as a real administrator. Create a hotel using `POST /api/hotels`, official city/country IDs, IANA zone (prices use the platform currency `PLATFORM_CURRENCY`, PAY-04), check-in/out times and cancellation tiers (HTL-01).
- [ ] As the assigned hotel moderator, edit the profile and policies. A different hotel must be denied (HTL-01, ACC-11).
- [ ] Create individual rooms through `POST /api/hotels/:id/rooms`. Duplicate numbers, nonpositive capacity/price and fractional prices fail (HTL-03).
- [ ] Add bookable dates through `POST /api/hotels/:id/rooms/:roomId/availability`, e.g. `{ "kind": "bookable", "start": "2026-12-01", "end": "2027-01-01" }`. Record the returned range ID (HTL-04).
- [ ] `GET` that room availability resource lists editable ranges. `PATCH` with `rangeId`, `kind`, `start`, `end` replaces one; `{ "rangeId": "<returned ID>", "remove": true }` removes it. This additional read route makes editing usable without database access.
- [ ] Verify blocked ranges, adjacent bookable ranges and rejection of edits/deactivation/deletion affecting unexpired pending or confirmed reservations. Never-reserved rooms alone can be deleted (HTL-05/06).
- [ ] Browse public details and `GET /api/hotels/search` using destination, dates, guests and room count. A hotel needs a feasible room selection for every night (HTL-02/11/12).
- [ ] Verify inclusive price bounds, rating filters, pagination and stable sorting. Default page size is 10 (GEN-05). All prices are in the platform currency (PAY-04). `matchingNightlyPrice` is the cheapest room participating in a feasible selection, not a reservation total.
- [ ] `GET /api/hotels/:id/rooms/available` shows type, beds, occupancy, nightly price and stay total, paginated with `page`/`limit` (default 10, GEN-05). Checkout is exclusive; searching does not hold inventory (HTL-15).
- [ ] As a traveler, create an atomic 10-minute hold using `POST /api/hotel-bookings`, an optional `Idempotency-Key` header (the server generates one when it is missing, so only a sent key makes retries safe), and the body below. Repeating identical normalized input/key returns the same reservation (HTL-16/18).

```json
{
  "hotelId": "<returned hotel ID>",
  "checkIn": "2026-12-01",
  "checkOut": "2026-12-03",
  "rooms": [
    { "roomId": "<returned room ID>", "adults": 1, "childrenAges": [8] }
  ]
}
```

- [ ] Check child ages 0-17, at least one adult overall, per-room occupancy, distinct rooms and one hotel. Client `ownerId`, `total`, `paid` or `status` fields fail.
- [ ] Use Member 4's policy and payment endpoints. Policy acceptance refers to the stored booking snapshot, even after a live price/policy change. Payment failure may retry only until the original hold deadline (PAY-01/02).
- [ ] Real verified Stripe success calls `BookingLifecycleService.confirmPayment`. `paymentId` means Payments' stable record ID. One confirmation produces one reference and durable notification action; there is no public hotel-confirmation route (HTL-17).
- [ ] Race payment and expiry; at deadline equality confirmation is too late. A late charge requires Member 4 compensation and cannot recover replaced inventory. Background sweeps run every 30 seconds and dependent reads/writes also reconcile overdue holds.
- [ ] Inspect owned reservations and details. Another traveler is denied; assigned moderators can view their hotel's reservations with guest name, dates and status, paginated (default 10); admins may inspect individual bookings (HTL-20/22).
- [ ] Inspect `GET /api/hotels/:id/availability?checkIn=...&checkOut=...`: Held is distinct from Available; Booked includes references. Completed stays retain historical calendar visibility (HTL-08).
- [ ] Before check-in, obtain `POST /api/hotel-bookings/:id/cancellation-quote`, review its refund, then `POST /api/hotel-bookings/:id/cancel` with `{ "quoteId": "<returned UUID>", "confirm": true }`. A changed quote is rejected (HTL-21).
- [ ] Verify whole-reservation release, one positive refund request, no refund request for zero amount, and repeat cancellation preserving replacement inventory.
- [ ] Inspect Member 4's actual refund progress and notification. Action `delivered` means durable receiver acceptance, not Stripe refund completion.
- [ ] After checkout date has passed in the snapshotted zone, the stay becomes Completed. Checkout day is ineligible. Member 6 calls `reviewEligibility` and enforces one review per completed booking, regardless of room count (HTL-23/24).

Display groups: Upcoming contains live pending and still-confirmed stays, including in-progress/checkout-day stays; Past contains completed and expired reservations, including expired holds with future dates; Cancelled contains cancelled reservations only. Filter groups before pagination. Counts precede the group filter. These display semantics remain a team coordination proposal.

## Automated local proof

From `backend/`:

```sh
npm test -- --runInBand
npm run test:member3:integration
npm run build
npm run lint
npx tsc --noEmit -p tsconfig.json
```

Integration fixtures create a loopback-only replica set and random `member3_test_*` database. They ignore `MONGODB_URI`, never read `.env` and never import `AppModule`. First run downloads MongoDB 8.0.17 and needs network/local-port permission. On Arch the fixture dependency uses its Ubuntu fallback. Shared Atlas is never a fallback for test failure.

The older `npm run test:e2e` smoke suite imports `AppModule`; do not run it against ambient/shared Atlas. The dedicated Member 3 suite supplies isolated HTTP/concurrency coverage instead.

Automated tests cover boundaries that sequential Swagger clicks cannot prove. Explicit peer test doubles do not establish real cookie authentication, Stripe processing, receiver deduplication, uploaded-file validation or rating integration. No production clock-advance, fake-admin or manual-payment-confirmation route exists.

Attach final test/build/lint evidence and complete the pending peer gates before PR acceptance. Target `develop`; the team leader reviews before merge. Do not present incomplete integration as a completed milestone.
