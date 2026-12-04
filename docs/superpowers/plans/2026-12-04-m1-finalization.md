# Milestone 1 Finalization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix every audit finding in other members' modules, wire remaining integrations, and build all 11 bonus requirements in one PR, with a green full suite.

**Architecture:** Parallel workstreams, each in its own worktree off `fix/m1-finalization` (`/home/sico/Code/wt-m1-final`), merged back one at a time after review. Existing NestJS module patterns, DI and ports are reused; no cross-module collection access.

**Tech Stack:** NestJS, Mongoose/MongoDB (in-memory for tests), Jest, `pdfkit` (present), `nodemailer` + `@types/nodemailer` (new), Stripe (doubles in tests).

**Spec:** `docs/superpowers/specs/2026-12-04-m1-finalization-design.md` (incl. "Builder-check answers"). Executors read both.

## Global Constraints

- Work under `/home/sico/Code/`; one worktree per workstream: `git worktree add ../wt-m1-<name> -b m1/<name> fix/m1-finalization`; `npm ci` inside (never symlink or commit `node_modules`).
- Test env: `. /tmp/opencode/env.sh` first (sets `MONGOMS_SYSTEM_BINARY`, unsets `MONGODB_URI`). Never touch Atlas.
- Commands from `backend/`: `npm run build`, `npm test`, `npm run test:member2:integration`, `npm run test:member3:integration`, `npm run test:blog`. `npm run lint` is unusable; use `npx tsc --noEmit -p tsconfig.json`.
- No `AI_PROMPTS.txt` entries for other members.
- DI only; module graph acyclic; fail closed; no public `paid` flag or manual confirm-payment endpoint; Swagger decorators on every new endpoint; Conventional Commits; merge not rebase.
- Money in integer minor units. Hotel guarantees (atomic holds, 10-min deadline, exclusive checkout, snapshots, 366-night limit) unchanged.
- Tests first; each task ends green and committed. Never disable or skip a test to get green.
- Do not merge PRs, push to `develop`/`main`, or post comments.

## Review Focus

- Reset/verify tokens replayed after use, expired, or superseded: 400, no account-existence leak (T6, T7).
- Two users selecting the same seat at once: exactly one wins (T9).
- Flight change when seats are gone or fare unchanged: no charge, no partial state (T10).
- Itinerary link/PDF/favourite by a non-owner or on a private itinerary: 403/404 (T11, T12, T13).
- Empty period or no bookings in analytics: zeros, not errors; inverted date range: 400 (T8).

---

### Task 0: Baseline and failing suites

**Files:** Test: `backend/src/itineraries/itineraries.persistence.spec.ts`, `backend/src/itineraries/itineraries-auth.integration.spec.ts`

**Interfaces:** Produces: a green `npm test` on the base branch.

- [ ] Step 1: In `wt-m1-final/backend`, `npm ci`, build, run full `npm test`; record failing suites.
- [ ] Step 2: Run each failing suite alone (`-t`/path) and on plain `origin/develop` (throwaway worktree) to classify: flaky/load, #44 regression, or pre-existing.
- [ ] Step 3: Fix the root cause in the owning module (deterministic setup, timeouts, shared-port or DB isolation, or code). No skips.
- [ ] Step 4: Full `npm test` green twice in a row. Commit `fix(itineraries): ...` or `test: ...`.

### Task 1: M4 and M2 defects

**Files:** Modify `backend/src/main.ts:12`, `backend/src/refunds/refunds.service.ts:267` and booking details (hotel-bookings and flight-bookings response DTOs), `backend/src/flight-bookings/flight-bookings.service.ts:115`; delete `backend/src/flights/schemas/airport.schema.ts` (use `backend/src/reference/schemas/airport.schema.ts`). Tests beside each.

**Interfaces:** Produces: `RefundsService.findByBooking(bookingId)` surfaced as `refundStatus` on booking details.

- [ ] Step 1: Tests: webhook receives raw body (`rawBody: true` set in bootstrap; unit test on a helper or e2e with `NestFactory.create(..., { rawBody: true })`); booking details include refund status; pending hold converts after airline deactivation (use inactive-aware lookup); flights use the reference `Airport` model.
- [ ] Step 2: Run, see them fail.
- [ ] Step 3: Implement; update all `Airport` imports; run `npm run build`.
- [ ] Step 4: Full affected suites + `test:member2:integration` green. Commit.

### Task 2: M5 defects

**Files:** Modify `backend/src/itineraries/itineraries.service.ts` (`addDay` ~395, `addBudgetEntry` ~813, country/city models), `backend/src/itineraries/dto/add-day.dto.ts`, `backend/src/itineraries/itineraries.module.ts`, `backend/.env.example`; `backend/src/activities/`, `backend/src/budgets/` (remove empty modules and their `app.module.ts` entries, or document why they exist); image-cap doc comment and Swagger text.

**Interfaces:** Consumes `CurrencyService.isSupportedCurrency(code: string): boolean`, and the `ReferenceModule` country/city lookup service (read `backend/src/reference/`).

- [ ] Step 1: Tests: two concurrent `addDay` at 59 days yield exactly 60 (atomic conditional update, no over-cap); unsupported-but-regex-valid currency rejected 400; notes over max length 400; city/country resolved via reference service (module imports it, no direct models).
- [ ] Step 2: Run, fail. Step 3: Implement (conditional `findOneAndUpdate` with `$expr` size < 60). Add `FXRATES_API_KEY=YOUR_FXRATES_API_KEY` to `.env.example`.
- [ ] Step 4: `npm test` itineraries suites green. Commit.

### Task 3: M6 defects, integration binding and TODOs

**Files:** Modify `backend/src/reports/notifications/notification-sender.module.ts` (bind `CommunityNotificationsSender`, import `NotificationsModule`), `backend/src/media/media.constants.ts:4-14` (JPG/PNG only, comment per-post cap 5; check blog cap in `backend/src/blog/`), `backend/src/common/user-directory.ts` (use M1 `User` schema fields: read `backend/src/users/`), `backend/src/blog/posts.service.ts:179`, `backend/src/tickets/member2.ports.ts:75-95` (bind `ETicketSource` to `FlightBookingsService`; role map uses `Role.TRAVELER`), `backend/src/reports/audit/audit-logger.ts` and the `moderation_audit_logs` schema (remove if unused after #44), `docs/integration/member6-status.md`.

**Interfaces:** Produces: no stand-in left for notifications/ETicket; unknown-author post fetch → 404.

- [ ] Step 1: Tests: webp upload rejected, jpg/png accepted; a blog post with >5 images rejected; comment on a post calls the real `NotificationsService` (notification row created); `GET /flight-bookings/:id/e-ticket/pdf` owner 200, other user 403; author lookup for unknown user 404.
- [ ] Step 2: Run, fail. Step 3: Implement; resolve every TODO by doing it or deleting it; rewrite status doc to current truth.
- [ ] Step 4: `npm test`, `npm run test:blog` (update expectations only where requirements changed, e.g. webp) green. Commit.

### Task 4: M1 polish and leftover placeholders

**Files:** Modify `backend/src/auth/auth.controller.ts`, `backend/src/users/users.controller.ts` (`@ApiOperation`, `@ApiResponse`); prettier on `backend/src/auth/**`; remove any remaining `x-user-id` placeholder guard use (grep `auth-placeholders`); bind hotel notifications port to `BookingNotificationsReceiver` if `HotelDependencies` lazily supports it (see `backend/src/hotels/adapters/platform.adapters.ts`).

- [ ] Step 1: Grep for placeholders/TODO/NotImplemented; tests for hotel notification delivery (existing `test/member3/` fixtures) now expecting delivery, not 503.
- [ ] Step 2: Implement, `npx prettier --write` on auth files, build.
- [ ] Step 3: `npm test` + `test:member3:integration` green. Commit.

### Task 5: Email service (GEN-01-B)

**Files:** Create `backend/src/notifications/mail.service.ts`, `mail.service.spec.ts`; modify `notifications.module.ts` (provide/export `MailService`), `notifications.service.ts` (send email after creating a notification when the user has an email), `backend/.env.example` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`), `package.json` (`nodemailer`, `@types/nodemailer`).

**Interfaces:** Produces: `MailService.send(to: string, subject: string, text: string): Promise<void>`; never throws to callers (logs on failure); no-op log when `SMTP_HOST` unset. Moderator invitation emails use it from admin moderator creation.

- [ ] Step 1: Tests with a stub transport: configured → `sendMail` called with from/to/subject; unset → no throw, no send; transport error → swallowed and logged; notification creation triggers a mail.
- [ ] Step 2: Run, fail. Step 3: Implement, `npm i nodemailer && npm i -D @types/nodemailer`. Step 4: green, commit.

### Task 6: Email verification (ACC-02)

**Files:** Modify user schema (`backend/src/users/`) add `emailVerified` (default `true` for existing docs), `emailVerificationTokenHash`, `emailVerificationExpiresAt`; `backend/src/auth/auth.service.ts` and registration path in `users.service.ts`/`auth.controller.ts`; add `GET /api/auth/verify-email?token=`; create shared check in `backend/src/auth/guards/` (e.g. `verified-user.guard.ts`) applied through `FLIGHT_IDENTITY` in `backend/src/app.module.ts`, hotel identity adapter, and payment creation.

**Interfaces:** Consumes `MailService.send`. Produces: registration sets `emailVerified=false`; seeded/admin/moderator-created users `true`; unverified → 403 `Email not verified` on booking creation and payments only.

- [ ] Step 1: Tests: register → mail with link; verify with valid token → verified; expired/used/garbage token 400; unverified user booking flight/hotel and creating payment → 403; verified and existing users unaffected; login still works unverified.
- [ ] Step 2–4: fail, implement (store only token hash, 24h expiry), green (`npm test`, member2/3 integration). Commit.

### Task 7: Password reset (ACC-07)

**Files:** Modify user schema (reset token hash and expiry), `auth.service.ts`, `auth.controller.ts`; DTOs `ForgotPasswordDto`, `ResetPasswordDto` (password rules same as registration).

**Interfaces:** `POST /api/auth/forgot-password {email}` → always 200 same body; `POST /api/auth/reset-password {token, password}`. Token expires 30 min, single use, newer request overwrites older. Reset also revokes sessions (use `SessionsService`).

- [ ] Step 1: Tests: known and unknown email → identical response; mail sent only for known; valid reset works and old password stops working; reuse 400; 31-minute-old token 400 (fake clock); older token after newer request 400; sessions revoked.
- [ ] Step 2–4: fail, implement, green. Commit. (ACC-07a admin reset untouched; its tests stay green.)

### Task 8: Admin analytics (BON-01)

**Files:** Create `backend/src/admin/analytics.service.ts`, `analytics.dto.ts`; modify `admin.controller.ts`, `admin.module.ts`; add exported read-only methods: `FlightBookingsService.revenueByAirline(from: Date, to: Date)`, hotel-bookings service `revenueByHotel(from, to)`, `RefundsService.refundedTotals(from, to)` (grouped per booking provider).

**Interfaces:** `GET /api/admin/analytics?from=&to=` → `{ period, flights: [{ airlineId, bookings, grossMinor, refundedMinor, netMinor }], hotels: [...] }`; Confirmed bookings by confirmation date; admin only; `from > to` → 400; no data → empty arrays/zeros.

- [ ] Step 1: Tests with seeded bookings and refunds: totals per provider, refunds subtracted, bookings outside the period excluded, non-admin 403.
- [ ] Step 2–4: fail, implement with aggregation inside each owning service, green. Commit.

### Task 9: Seat selection (FLT-28)

**Files:** Create `backend/src/flight-bookings/seat-map.ts` (derive rows/letters from cabin capacity), `seat-selection.service.ts`, DTO; modify booking and flight schemas (`seat` per passenger; `takenSeats` set per flight cabin or a `flight_seats` collection with unique index on `{flightId, cabin, seat}`), `flight-bookings.controller.ts`, release in expire/cancel paths (`expireBooking`, `cancelByUser`, `cancelConfirmed`, `onFlightCancelled`).

**Interfaces:** `GET /api/flights/:id/seats?cabin=` → seats with `taken`; `PATCH /api/flight-bookings/:id/seat {passengerIndex, seat}` owner only, booking Held or Confirmed; duplicate key → 409.

- [ ] Step 1: Tests: map size equals cabin capacity; choose a free seat OK; same seat twice (parallel `Promise.all`) → one 200, one 409; seat released on expiry/cancel; non-owner 403; invalid seat 400; changing seat frees the old one.
- [ ] Step 2–4: fail, implement (unique index + insert, no read-then-write), `test:member2:integration` green. Commit.

### Task 10: Change flight (FLT-27)

**Files:** Modify `flight-bookings.service.ts`, `.controller.ts`, flight-booking schema (`pendingChange {newFlightId, fareDiffMinor, createdAt}`), DTO `ChangeFlightDto {newFlightId}`; payments: extend minimal internal path in `backend/src/payments/` so a pending change can be paid through the existing payment flow (read `getPayable` and `confirmPayment` first); refunds via `RefundsService.requestRefund`.

**Interfaces:** `PATCH /api/flight-bookings/:id/change-flight`. Rules: owner, booking Confirmed, same route and cabin, seats available on the new flight (hold atomically), diff = new fare − old fare. diff > 0: booking stays on the old flight until the change payment is verified, then swap and release old seats; diff < 0: swap, release old, refund the difference; diff = 0: swap. Any failure leaves the booking unchanged and holds released. Previous seat selections cleared.

- [ ] Step 1: Tests (with payment/refund doubles): equal fare swaps; higher fare creates a pending change and does not swap until payment verified; lower fare swaps and requests refund of exactly the diff; no seats → 409 and no change; different route/cabin → 400; non-Confirmed → 400; non-owner 403; duplicate request does not double-charge or double-refund.
- [ ] Step 2–4: fail, implement, green incl. `test:member2:integration` and payments integrity spec. If a clean paid-change path is not possible, ship fail-closed with an explicit 501 and report to the user. Commit.

### Task 11: Itinerary booking links (ITN-27) and PDF (ITN-28)

**Files:** Modify `backend/src/itineraries/itinerary-flights.controller.ts` / `itinerary-hotels.controller.ts` or add `itinerary-bookings.controller.ts`, `itineraries.service.ts`; create `itinerary-pdf.service.ts` (`pdfkit`).

**Interfaces:** `POST /api/itineraries/:id/bookings {type: 'flight'|'hotel', bookingId, dayId}`: itinerary owner; booking owned by caller (via exported `findOwned` / hotel equivalent); adds a day entry and a budget entry with booking currency and amount. `GET /api/itineraries/:id/pdf` → `application/pdf`, owner only.

- [ ] Step 1: Tests: link own confirmed flight and hotel → entries plus budget grow; someone else's booking → 403/404; other user's itinerary → 403; duplicate link → 409; PDF response has `%PDF` header, correct content-type and non-owner 403; large itinerary with empty days does not throw.
- [ ] Step 2–4: fail, implement, green. Commit.

### Task 12: Blog attach itinerary (BLG-13)

**Files:** Modify `backend/src/blog/` controller, service, post schema (`itineraryId`), and an M5 lookup via exported `ItinerariesService` method (read visibility rules).

**Interfaces:** `PATCH /api/posts/:id/itinerary {itineraryId: string | null}`: post author only; itinerary must exist and be owned by the author; `null` detaches.

- [ ] Step 1: Tests: attach, detach, non-author 403, someone else's or missing itinerary 404/400, post response shows itinerary summary.
- [ ] Step 2–4: fail, implement, `npm run test:blog` green. Commit.

### Task 13: Favourites (BON-02)

**Files:** Create `backend/src/favorites/` (`favorites.module.ts`, `.controller.ts`, `.service.ts`, `schemas/favorite.schema.ts` with unique index `{userId, type, targetId}`, DTOs, spec); add to `app.module.ts`.

**Interfaces:** `POST /api/favorites {type: 'hotel'|'itinerary', targetId}` (idempotent), `DELETE /api/favorites/:id`, `GET /api/favorites?type=`. Existing hotel and public itinerary only; owner scoped.

- [ ] Step 1: Tests: save hotel and public itinerary; private or missing target rejected; duplicate save returns the same favourite; list returns only the caller's; delete other user's → 404.
- [ ] Step 2–4: fail, implement via exported services, green. Commit.

### Task 14: Hotel review reply (HTL-26)

**Files:** Modify `backend/src/reviews/` controller, service, review schema (`reply {text, moderatorId, at}`); DTO `ReplyReviewDto {text}` with `MaxLength`.

**Interfaces:** `POST /api/reviews/:id/reply`: hotel moderator assigned to the review's hotel (via the identity/assignment port from M3, not duplicated); one reply per review (second → 409); text non-empty.

- [ ] Step 1: Tests: assigned moderator replies; moderator of another hotel 403; traveler 403; second reply 409; empty/oversized text 400; reply shows in `GET /hotels/:id/reviews`.
- [ ] Step 2–4: fail, implement, green (`npm test`, `test:member3:integration`). Commit.

### Task 15: Integration, audit and PR

- [ ] Step 1: Merge each workstream branch into `fix/m1-finalization` in order T0, 1–4, 5, 6–7, 8–14; after each: `npm run build` and the touched suites; resolve `app.module.ts`, `package.json`, `.env.example` by hand.
- [ ] Step 2: Read the full branch diff against each requirement; fix issues found.
- [ ] Step 3: Full `npm test`, `test:member2:integration`, `test:member3:integration`, `test:blog`, `npm run build` all green (record outputs).
- [ ] Step 4: Run `audit-M1` (all six members, read-only); fix every defect; repeat Step 3.
- [ ] Step 5: Update `docs/integration/member6-status.md`, `docs/member3-swagger-checklist.md` as needed; push `fix/m1-finalization` and open one PR to `develop` with test evidence and open risks (FLT-27 path, SMTP not tested against a real server).
