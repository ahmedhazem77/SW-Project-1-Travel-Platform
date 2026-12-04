# Milestone 1 finalization: design

Date: 2026-12-04 · Branch `fix/m1-finalization` → `develop` · Requested by Member 3 (Xart3mis)

## Intent

Close Milestone 1 so Milestone 2 (frontend) can start on a complete, green backend. One PR fixes every audit-M1 finding in other members' modules, wires every remaining integration, and builds all 11 optional bonus requirements.

## Goals

1. Every defect found by the six audit-M1 runs is fixed (list below).
2. Every stand-in port or TODO that has a real provider on `develop` is bound to it. Where no provider exists, it still fails closed.
3. All 11 bonus requirements are implemented: ACC-02, ACC-07, GEN-01-B, FLT-27, FLT-28, HTL-26, ITN-27, ITN-28, BLG-13, BON-01, BON-02.
4. Full `npm test`, each module integration suite, `npm run build` and `tsc` pass. `audit-M1` re-run for all members reports no open defects.

## Non-goals / anti-goals

- No `AI_PROMPTS.txt` entries for other members (user instruction). Member 3's entry already exists (#42).
- No merging PRs, pushing to `develop`/`main`, or posting comments.
- No test doubles moved into application code. No weakened auth, ownership, payment or eligibility checks.
- No tests against Atlas or any shared database.
- A green suite matters more than a feature: if a bonus cannot be made to pass, report it, do not disable tests.

## Constraints

- AGENTS.md: DI only, acyclic module graph, fail closed, payments internal, Swagger on every endpoint, Conventional Commits, merge not rebase.
- Test env: `. /tmp/opencode/env.sh`; `npm ci` in each worktree (no symlinked `node_modules`, and never commit it).
- Existing dependencies: `pdfkit` is already present. New: `nodemailer` and `@types/nodemailer` (approved).
- Money is integer minor units. Hotel guarantees in AGENTS.md must not break.

## Approaches (picked: B)

- A: one sequential branch. Simple, slow, one huge context.
- **B (picked): parallel workstreams, each in its own worktree off the base, reviewed and merged into one integration branch.** Cost: manual conflict resolution in shared files.
- C: one PR per member. Contradicts "one PR".

## Base

`fix/m1-finalization` = `origin/develop` + #42 (hotel ports) + #44 (admin findings). #43 is skipped: #42 binds the same payments port lazily. The PR diff includes #42/#44 commits until they land on `develop`.

## Workstreams

Each is test-first, owns its files, and ends with a diff review and its suites green before merging into the integration branch.

**W0 Baseline.** Run the full suite on the base. Investigate the two failing itinerary suites (`itineraries.persistence.spec.ts`, `itineraries-auth.integration.spec.ts`, 9 tests): flaky under load, or broken by #44? Fix the root cause, or make the test deterministic.

**W1 Defects and wiring (M2, M4, M5, M6).**
- M4: `NestFactory.create(AppModule, { rawBody: true })` in `backend/src/main.ts` (a test proves the webhook gets the raw body); expose `RefundsService.findByBooking` refund status on booking details.
- M5: atomic 60-day cap in `addDay`; budget currency via `CurrencyService.isSupportedCurrency`; reference lookups via `ReferenceModule` service instead of direct country/city models; `@MaxLength` on day notes; document the 5-image cap; remove or populate the empty `activities`/`budgets` modules; `FXRATES_API_KEY` in `.env.example`.
- M6: bind M4's `CommunityNotificationsSender` in `notification-sender.module.ts`; image types JPG/PNG only (GEN-08); per-post cap 5, verified against blog code; replace `common/user-directory.ts` guesses with M1's `User` schema fields; bind `ETicketSource` to `FlightBookingsService` and fix the role mapping (`Role.TRAVELER`); resolve each remaining TODO or delete it; remove the now-unused `moderation_audit_logs` schema and `MongoAuditLogger`; refresh `docs/integration/member6-status.md`.
- M2: delete the duplicate `Airport` schema in favour of the reference one; a pending hold must still convert after airline deactivation (`flight-bookings.service.ts:115`).
- M1: `ApiOperation` on auth and users controllers; prettier on auth files.
- Replace any remaining test-header auth placeholder with the real guard if present.
- Hotel notifications port bound to M4's receiver if one exists, else fail closed and documented.

**W2 Email (GEN-01-B).** A mail service in `backend/src/notifications/` using `nodemailer`, SMTP settings from env (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`; all optional). With no SMTP configured it logs and skips, so dev and tests never fail. GEN-01 notifications and moderator invitations also go by email. Tests use a stub transport.

**W3 Auth bonus (M1; depends on W2).**
- ACC-02: verification token (hashed, expiry) emailed on registration; `GET /api/auth/verify-email`; booking endpoints blocked for unverified users with 403 (a guard or the existing identity ports, not duplicated checks).
- ACC-07: `POST /api/auth/forgot-password` (always the same response, email never revealed) and `POST /api/auth/reset-password`; token expires in 30 minutes, is single-use, and a newer request invalidates the old one; the existing admin reset (ACC-07a) is untouched.
- BON-01: `GET /api/admin/analytics?from&to` returns bookings and revenue per provider, reading through exported services of M2, M3 and M4, not their collections.

**W4 Flights (M2).**
- FLT-28: seat selection, with per-flight seat map and no double allocation (atomic update).
- FLT-27: `PATCH /api/flight-bookings/:id/change-flight` for a Confirmed booking, same route and cabin, seat availability checked, fare difference charged through payments or refunded through refunds, using M4's internal interfaces only.

**W5 Itineraries and community (M5, M6, M3).**
- ITN-27: `POST /api/itineraries/:id/bookings` links booked flights and hotels to days and feeds the budget; owner only; booking must belong to the user.
- ITN-28: `GET /api/itineraries/:id/pdf` with `pdfkit`, owner only.
- BLG-13: `PATCH /api/posts/:id/itinerary`: author only; itinerary looked up through M5's service, and it must be visible to the author.
- BON-02: favourites for hotels and public itineraries (save, remove, list), a small module owned by this branch since it is unassigned; only public itineraries may be saved.

**W6 Reviews (M6).** HTL-26: `POST /api/reviews/:id/reply`, only a hotel moderator assigned to that hotel (M3's assignment check via the port); one reply per review.

## Order and review gates

W0 first. Then W1, W2, W4, W5 and W6 run in parallel. W3 starts after W2 merges. After each merge into the branch: build, the touched suites, then a read-through of the diff against the requirement. At the end: full suite, `test:member2:integration`, `test:member3:integration`, `test:blog`, `audit-M1` for each member, and the findings go back to workstreams until clean.

## Left to the builder

File layout inside each module; exact DTO names; seat-map schema shape; PDF layout. Follow each module's existing patterns.

## Risks

- Suite flakiness under load is addressed in W0, not skipped.
- FLT-27 payment paths cannot be proven against real Stripe; they are tested with the receiver doubles and reported as such.
- The branch is large; shared-file conflicts (`app.module.ts`, `.env.example`, `package.json`) are resolved by hand at each merge.

## Builder-check answers (calls made; override any)

1. **FLT-27 money.** The user authorised edits across members' modules in this one PR, so M4 may be extended minimally. A fare increase becomes a pending "change" on the booking, paid through the existing payments flow (no public paid flag, no manual confirm). A fare decrease goes through `RefundsService.requestRefund` for the difference. The booking changes only after the payment is verified or the refund is requested. Duplicate-charge and late-charge rules stay. If a clean path cannot be built, this fails closed, and I report it.
2. **ACC-02 scope.** New self-registered users start unverified. Existing, seeded, admin-created and moderator accounts count as verified (schema default `emailVerified: true` for documents without the field; registration sets `false`). Blocked: creating flight and hotel bookings and payments (403). Browsing and everything else stays open. The check lives in one guard/helper used by the identity ports, not copied per module.
3. **BON-02.** New top-level `favorites` module, `/api/favorites` (save, remove, list), importing the exported hotel and itinerary services. Only public itineraries and existing hotels can be saved. Owner is the signed-in user.
4. **W0.** If the failures are real regressions, fix the root cause in whichever module owns it, and keep the fix in this PR.
5. **ITN-27.** Ownership is checked through the exported booking services (booking owner equals the caller). The budget entry stores the booking's currency and amount, and the existing budget conversion path (`CurrencyService`) shows it in the itinerary currency, like manual entries.
6. **BON-01.** Provider = airline for flights, hotel for hotels. Counts Confirmed bookings in the period (by confirmation date). Reports gross revenue, refunded amount and net. Needs read-only aggregate methods exported from M2, M3 and M4 services.
7. **FLT-28.** Seat maps are derived per flight and cabin from capacity (rows and letters). Seat choice is optional, after the booking is held or confirmed. A seat is unique per flight and cabin, taken with an atomic conditional update, and released when the booking expires, is cancelled or changes flights.
