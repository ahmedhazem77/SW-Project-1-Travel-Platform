# Member 3 implementation report

Owner: Yassin Diab. Date: November 14, 2026.

## Status and scope

Member 3's scoped backend is implemented on `feature/HTL-member3-hotels`. It is ready for peer integration, not a declaration that the entire milestone is complete. Whole-branch review is pending at this report's initial commit; its outcome will be recorded below.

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

Fresh whole-branch review pending. Final fixes, decisions and any deferred minors will be appended here before handoff.

