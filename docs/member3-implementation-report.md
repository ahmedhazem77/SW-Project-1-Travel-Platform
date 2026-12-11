# Member 3 implementation report

Owner: Yassin Diab. Date: November 14, 2026.

## Status and scope

Member 3's scoped backend is implemented on `feature/HTL-member3-hotels`. It is ready for peer integration, not a declaration that the entire milestone is complete. Fresh whole-branch Astra review found no Critical or Important issues and two deferred minors, detailed below.

Implemented hotel/room/profile/policy management, bookable/blocked intervals, assigned-moderator access, transactional room-night inventory, atomic idempotent 10-minute holds, immutable purchase snapshots, verified-payment lifecycle boundary, expiry/completion reconciliation, cancellation quotes and durable handoffs, feasible full-stay search, calendar/detail views, owner grouping and documented HTTP APIs. Booking/search/calendar spans are limited to 366 nights as approved by Yassin; stored moderator availability may be longer. Completed history never consumes current availability and active calendar allocations take priority after a live zone change.

No authentication service, Stripe/refund execution, in-app notification infrastructure, review CRUD, reference seeding, shared uploads or frontend was implemented. No proposals were sent and no branch was pushed, merged or deployed. Unrelated `.serena/` files are preserved.

## Verification

Commands run from `backend/` on November 14:

| Command | Result |
| --- | --- |
| `npm test -- --runInBand` | 6 suites, 12 tests passed |
| `npm run test:member3:integration` | 8 suites, 42 tests passed |
| `npm run build` | Exit 0 |
| `npm run lint` | Exit 0 |
| `npx tsc --noEmit -p tsconfig.json` | Exit 0; source and tests checked |

The 54 tests cover real isolated replica-set transactions, unique indexes, write races/rollback, access and DTO rejection, HTTP and Swagger paths, idempotency, deadline equality/retry clocks, lifecycle, quotes/refunds, worker leases/acknowledgements and search/calendar semantics. Safety-index startup failure, slow-peer scheduling, fractional policy percentages, timezone history and oversized dates have regressions. Important behavior changes were checked RED→GREEN during implementation. Test fixture typing was also corrected rather than relying solely on isolated transpilation.

Tests use loopback MongoDB 8.0.17 and random databases; they ignore ambient Atlas configuration. Sandbox initially denied local ports, so replica-set checks ran with local-port permission. No shared database was accessed. The old AppModule-based `test:e2e` command was deliberately not run against ambient Atlas. Node 26.13.0/npm 12.2.1 were used; Jest emits the expected experimental VM-modules notice.

## Peer acceptance still pending

See the [Swagger and integration checklist](member3-swagger-checklist.md) for owners and demonstration steps. Real cookie identity/account status and hotel assignment, reference/currency/media validation, policy acceptance UI/payment orchestration, Stripe test-mode success/failure/late compensation, refund/notification receiver deduplication and status, itinerary search reuse, and review CRUD/unique eligibility/fresh ratings all need joint evidence. Unregistered adapters return 503. Test doubles exist only in tests and do not establish these integrations.

When wiring real adapters, keep dependencies directed toward exported service contracts. Do not make the shared dependency module import Payments or Reviews feature modules that already consume Hotel Bookings. Put token bindings in an application composition module (or a small adapter module depending on the owning peer's lower-level provider) and verify Nest's module graph during the joint integration. The exact adapter arrangement depends on those members' implementation and is not a team agreement.

Existing data must satisfy the new unique indexes before startup. Startup refuses conflicts and does not delete or repair records. Inspect/back up conflicting data with its owners before any cleanup. No speculative data migration was performed.

## Rulings I made

These are the execution ledger's rulings, retained verbatim in ledger order so they survive scratch cleanup. Each includes its reason and practical consequence or cost.

- Ruling: Work in the dedicated feature branch in the existing checkout rather than create a new worktree — preserves the shared workspace and unrelated .serena files without another permission question — no concurrent product writer may use this checkout.
Task 10: Ruling: The workbook makes day thresholds integer but does not restrict percentages to integers — accept finite 0–100 percentages and calculate exact decimal ratios with BigInt before flooring minor units — valid fractional policies now work without floating-point money.
Task 10: Ruling: Room range edits required IDs that no HTTP read returned — return range IDs and add assigned-moderator GET on the existing availability resource — one extra read route makes mandatory editing/removal usable.
Task 10: Ruling: Mongoose may build indexes asynchronously after model creation — await actual index creation during persistence bootstrap and refuse conflicting data — startup can fail on invalid existing data rather than serve unsafe inventory; no data is deleted.
Task 10: Ruling: A slow action batch prevented later expiry sweeps — schedule delivery independently after each lifecycle sweep and stop new claims on shutdown — retries may overlap a new sweep but only committed actions are delivered.
Task 6: Ruling: Uppercase ObjectIds pass validation but broke snapshot lookup and semantic idempotency — canonicalize IDs before duplicate checks and hashing — no contract change, valid IDs retain their identity.
Task 6: Ruling: Shared booking serialization was extracted to booking-view.ts to keep lifecycle/creation dependencies acyclic; durable action construction is in booking-actions.ts — focused shared ownership, no new public endpoint.
Task 5: Ruling: Competing idempotent holds exposed three immediate write-conflict retries exhausting before the winner committed — add bounded 25/50 ms transaction backoff, retaining fresh deadline checks — at most 75 ms contention delay before the existing retriable failure.
Task 5: Ruling: Host has 21 GB swap in use and Mongo's default 10-second launch budget expires before tests start — cap test-server WiredTiger cache at 0.25 GB and allow 60 seconds for launch only — test assertions and business deadlines remain unchanged.
Task 2: Ruling: MongoMemoryServer works in standalone Node but its nested Mongo driver loses handshake metadata through Jest ESM/CJS realms — load only the external fixture through native createRequire — test-only module loading adjustment, production driver unchanged.
Task 2/3: Ruling: Mongo test binary download blocks database verification — overlap independent authorization unit work while download runs, but do not claim database task complete before actual replica-set checks — no product dependency or test gate removed.
Task 1: Ruling: Existing tests fail before running with TypeScript 6 TS5011 — explicitly set test rootDir to backend and build rootDir to src, preserving dist/main layout — limited build configuration change required for the existing toolchain.
Task 1: Ruling: Nest 12 dependencies are ESM and old Jest configuration fails before baseline tests — use ts-jest ESM mode and Node VM modules rather than migrate dependencies — test scripts require the documented Node flag.
Task 8: Ruling: Receiver calls get a fixed 10-second delivery timeout so a hanging peer cannot indefinitely stop lifecycle reconciliation; error summaries are fixed safe text rather than storing possible secrets — retries still require receiver deduplication after ambiguous delivery.
Task 9: Ruling: Review summary validation belongs at the shared peer boundary, not in one read path — normalize/validate every requested entry centrally; missing summaries report 503 rather than false 404/unrated data — incomplete peer output prevents hotel detail/search until corrected.
Task 10: Ruling: Completed history can overlap today's dates after a hotel-zone change — active availability excludes completed bookings and calendar cells prefer current allocations — historical records remain visible when no current allocation occupies that cell.
Task 10: Ruling: Unbounded night expansion can exhaust the server — user approved a 366-night limit for bookings/search/calendar on November 14; validate stored moderator ranges without expanding them — stays longer than 366 nights require separate requests or a future contract change.

## Final review and deferred minors

Fresh reviewer: `gpt-6-astra`, high reasoning, fresh context, read-only review of `9b8006f..d3ebbf7`. The reviewer inspected product services, schemas, controllers, DTOs, tests, the spec/plan and every execution ruling. Small database-free probes were performed; the reviewer relied on the recorded replica-set results rather than rerunning them. Assessment: suitable for scoped peer integration, with no Critical/Important finding. Author inspected both Minor findings and retained their grades: neither establishes a current correctness or authorization defect. No fix pass or second review was needed.

Deferred minors:

1. `backend/src/hotels/dto/hotel-response.dto.ts:86`: `BookingResponseDto.terms` was an arbitrary object in Swagger. The runtime immutable snapshot is present, but schema-driven clients cannot discover its room/guest/price/policy/zone fields. Explicit booking-terms/room-snapshot response schemas were follow-up work at review time; added 2026-11-19 (typed `BookingTermsResponseDto`/`RoomSnapshotResponseDto`).
2. `backend/test/member3/booking-lifecycle.integration.spec.ts:117`: there was no direct simultaneous `confirmPayment` versus `expire` regression. Deadline equality, retry freshness, parallel reconcilers, revision serialization and replacement-lock cases pass, and the reviewer found the code safe. The exact Task 6 contention test was a coverage omission and that race was not directly exercised at review time; added 2026-11-19 (see follow-up below).

The reviewer declined external behaviors below. The author accepts each scope boundary and records what remains unproved and its cost here; none is silently treated as passed.

- Final: Ruling: Real cookie authentication, suspension and assignment implementation — Member 1 owns these unavailable adapters; Member 3 checks their trusted identity and assignment result — protected operations remain unavailable until joint evidence exists.
- Final: Ruling: Stripe verification, payment-record ownership across bookings, duplicate-charge prevention and late-charge compensation — Member 4 must supply verified payment records and compensation; Member 3 checks booking terms and never revives expired inventory — incorrect peer verification can misallocate charges or leave compensation outstanding.
- Final: Ruling: Actual refunds and refund progress — Member 4 owns execution; a delivered hotel action means receiver acceptance only — a refund may remain outstanding despite a delivered request.
- Final: Ruling: Receiver deduplication after ambiguous delivery — require durable receiver handling of the stable action ID before acceptance — replay may duplicate money or notifications if the receiver ignores the contract.
- Final: Ruling: Notification rendering and delayed confirmation/cancellation ordering — retain committed action facts; Member 4 must agree presentation/current-state handling — delayed messages may mislead users until integration is tested.
- Final: Ruling: Official destination/currency data and media provenance/ownership — Member 6 supplies trusted reference/media adapters; do not seed substitutes in Member 3 — dependent operations remain unavailable or unsafe if peer validation is falsely trusted.
- Final: Ruling: Review CRUD, one-review-per-booking uniqueness and rating freshness — Member 6 owns these; Member 3 exports completed-owner eligibility and validates consumed summaries — duplicate or stale reviews remain possible in the peer until its gates pass.
- Final: Ruling: Actual itinerary search consumption — Member 5 must verify use of the exported search service/query semantics — service tests alone cannot establish itinerary integration.
- Final: Ruling: Production-scale throughput/query performance — accept the plan's coursework-dataset scope without a load claim; requests have the user-approved date bound — large datasets may need query/algorithm optimization before production use.
- Final: Ruling: Shared-database cleanup/migration execution — no shared database changes were authorized or necessary for isolated proof; startup refuses conflicting unique indexes — pre-existing conflicts can block application startup until owners resolve them safely.
- Final: Ruling: Frontend, flights, deployment and team-leader acceptance — preserve Member 3-only scope and the required team review — this branch does not establish those deliverables or permission to merge.

Disposition: keep the local feature branch and shared checkout. No push, PR, merge or deployment was performed. All pending real peer gates remain listed in the checklist.


## Peer-message follow-up (2026-11-19)

- `BookingLifecycleService.reviewEligibility` now also returns `checkOut` (`YYYY-MM-DD`, stored booking value; other owners still get 404).
- Swagger documents `terms` and room snapshots with typed DTOs.
- New concurrency test: payment and expiry at the deadline resolve to `expired` + `late-payment-requires-compensation`, no locks, one expiry action; one second earlier the payment wins and `expire` returns `false`.
- Evidence: clean `rm -rf dist && npm run build` produces `dist/main.js` (`tsconfig.build.json` sets `rootDir: ./src`, so `start:prod` matches; a bare `tsc -p tsconfig.json` would emit `dist/src/`); `npm test` 12/12; `npm run test:member3:integration` 43/43; `npm run lint` clean. `node dist/main` loads all modules and stops only at MongoDB connection (no database available locally; Atlas not used).
- Not done, blocked on peers: binding `HOTEL_REVIEWS`, `HOTEL_PAYMENTS`, `HOTEL_NOTIFICATIONS` to `ReviewsReadModule` / `PaymentReceiversModule` adapters (absent on this branch); real Member 1 auth; reference/media adapters. Replies: [peer replies](superpowers/proposals/2026-11-19-peer-replies.md).

## Full peer integration (2026-11-19, branch `tmp/member3-integration-check`)

Built and verified on a throwaway branch that merges Member 3 with `feature/PAY-01-payments-notifications` (Member 4), `feature/BLG-blog-community` (Member 6) and `feature/ACC-01-auth-and-admin` (Member 1). It is not on `feature/HTL-member3-hotels` because those modules are not in `develop` yet. After they merge, rebase or cherry-pick the three feature commits (not the `LOCAL-ONLY` ones) and re-run the gates below.

- `HOTEL_IDENTITY` → `AuthIdentityAdapter`: runs Member 1's `JwtAuthGuard` (cookie, session, suspended/deactivated, must-change-password) and maps roles; assignment via `ModeratorAssignmentsService.isAssigned`. Airline moderators are denied. Tests: `identity-adapter.integration.spec.ts` (real Member 1 services, without their controllers).
- `HOTEL_REFERENCE` → `ReferenceAdapter`: city must belong to country; currency must be one of Member 6's supported currencies; digits from `Intl` (JPY 0, others 2). Tests: `reference-adapter.integration.spec.ts`.
- `HOTEL_REVIEWS` → `ReviewReadService`, `HOTEL_PAYMENTS` → `BookingPaymentsReceiver`, `HOTEL_NOTIFICATIONS` → `BookingNotificationsReceiver`. Tests: `peer-wiring.integration.spec.ts` (readiness, unrated summary `{average:null,count:0}`, one notification on redelivery, expiry cancellation accepted with no payment).
- Evidence on the integration branch: unit 31/31, Member 3 integration 57/57 (with media), lint clean, `tsc` only reports Member 2's missing `flight-bookings.service`.

### Hotels–media integration (2026-11-20)

- `HOTEL_MEDIA` → `MediaAdapter` over Member 6's `MediaLookupService.resolveOwned` (on `develop` since Member 6's merge; branch `integ/hotels-media`, HTL-01, GEN-08). Photo IDs are the `id` returned by `POST /api/media/images`. Tests: `media-adapter.integration.spec.ts` against the real `MediaLookupModule` and local in-memory MongoDB, including images stored through the real `MediaService.saveImages`: JPEG and PNG attach in request order; WebP, GIF, files over 5 MiB, empty files, another user's, ownerless (non-admin), deleted, unknown, malformed, upper-case and duplicate ids, and six photos all fail with 400 before any hotel is written; an admin may attach another user's or an ownerless JPEG/PNG; five photos succeed. Hotels keeps the JPEG/PNG, 1 byte to 5 MiB, five-photo and returned-order checks because the lookup does not filter by type or size (Member 6 stores WebP too). `resolvePhotos(ids, actor)` already takes the actor on `develop`. Provider notes for Member 6, not changed here: `MediaService.toOwnerId` uses `/^[a-fd]{24}$/i`, which rejects any string owner id containing a digit (the controller passes an `ObjectId`, so uploads are unaffected); the lookup lowercases ids, so Hotels rejects upper-case hex ids with 400 rather than normalising them.

On `integ/hotels-media`, build and lint passed; the Member 3 integration suite passed 50 tests in 9 suites against local MongoDB. The authenticated HTTP upload-to-attach check with Member 6 remains pending.

### Defects found in peer branches (not fixed by Member 3)
1. **Member 1:** `AuthModule` does not export `IdentityService`, so `JwtAuthGuard` (used by `UsersController`) cannot be instantiated when `AuthModule` is imported elsewhere. Add `IdentityService` to `AuthModule.exports`.
2. **Member 1:** `auth.controller.ts`, `admin.controller.ts`, `users.controller.ts` import `AuthUser`, `Request`, `Response` without `import type`; TS1272 under the shared `isolatedModules` config and a link-time error in Jest ESM. Use `import type`.
3. **Member 2:** `payments/gateways/flight-booking.gateway.ts` imports a flights service that is not on any merged branch.
4. **Member 1/main app:** the HTTP app must register `cookie-parser`; the hotel tests set no cookie parser, so only the guard's missing-cookie path is exercised over HTTP.

### Pending (blocked on peers)
- Member 6's own suite (`npm run test:blog`) could not be run here: its fixture downloads a MongoDB binary that is not cached offline. Not verified by Member 3.
- Joint tests with real Stripe, refund progress and receiver deduplication across restarts (Member 4), real cookie login end to end over HTTP (Member 1), real review writes using `reviewEligibility` (Member 6).

## Reviews connection (integ/hotels-reviews, HTL-24)

- `HOTEL_REVIEWS` → `ReviewReadService` through `ReviewsReadModule` (`useExisting`); the other ports stay stand-ins on this branch. The port matches the provider's exports (`summaries`, `list`).
- Tests: `reviews-wiring.integration.spec.ts` (real provider, in-memory MongoDB) covers the readiness flag, unrated and rated summaries in one call, and newest-first lists that exclude hidden reviews. `hotel-api.integration.spec.ts` now expects `GET /api/hotels/:id` to return 200 with an unrated rating, while identity stays fail-closed (503).

Final review (integration branch): no Critical findings. Addressed: all seven supported currency exponents are now tested. Accepted: `Intl` cannot throw for the regex-validated three-letter codes, so no extra guard; the adapter's fake execution context fails closed (500) if Member 1's guard starts reading other context members. Not covered by any test: a real signed-cookie HTTP request through `cookie-parser` (listed above as pending joint verification with Member 1).
