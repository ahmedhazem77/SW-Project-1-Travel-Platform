# Member 3 full peer integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every null Member 3 port with a real peer adapter so that, once peers are in `develop` and this branch is rebased, nothing is left to integrate.

**Architecture:** Adapters live in `backend/src/hotels/adapters/` and are bound in `hotel-dependencies.module.ts`. Photos keep the existing `photoIds` + `MediaPort` contract (WebP now allowed); Member 6 supplies an owner-checked `MediaLookupService` (prompt: `docs/superpowers/proposals/2026-11-19-member6-media-prompt.md`). Member 3 writes no upload code.

**Tech Stack:** NestJS 12, Mongoose 9, Jest 30 ESM, mongodb-memory-server, peers' `AuthModule`, `ReferenceModule`, `MediaLookupModule`, `ReviewsReadModule`, `PaymentReceiversModule`.

**Spec:** `docs/superpowers/specs/2026-11-19-member3-full-peer-integration-design.md` (image part superseded: no Member 3 upload; WebP allowed)

## Global Constraints

- Peer code exists only on `origin/feature/*` until merged. Tasks tagged **[now]** run in the main worktree (`/home/sico/Code/SW-Project-1-Travel-Platform`, branch `feature/HTL-member3-hotels`). Tasks tagged **[after peers]** run in `/home/sico/Code/SW-integration-check` (branch `tmp/member3-integration-check`, Member 3 + PAY-01 + BLG + ACC-01 merged), then are rebased/cherry-picked onto `develop` once peers land.
- No test doubles in application code; no peer-code edits; never use shared Atlas or `.env`; integration command `npm run test:member3:integration`.
- Photo rules enforced in `HotelsService`: max 5, MIME in `image/jpeg|png|webp`, bytes `1..5 * 1024 * 1024`, returned order equals request order.
- Peer-owned build errors (TS1272 in admin/auth/users controllers, missing Member 2 flights service) are reported, not fixed.
- Keep acyclic modules; peers never import a hotel module.

## Review Focus

- Suspended, deactivated, must-change-password, expired-session and airline-moderator users are denied.
- Moderator assigned to hotel A is denied on hotel B; inactive assignment denied.
- Photo IDs uploaded by another user, unknown, or soft-deleted are rejected (400) when attached; admin may attach any.
- A `.gif` (or any non-JPEG/PNG/WebP) asset resolved by Member 6 is rejected by Member 3.
- `KWD`/unsupported currency and city/country mismatch fail with 400, not 500.
- Redelivered hotel actions create one notification and no duplicate refund.

---

### Task 1: Actor-aware media port [now]

**Files:**
- Modify: `backend/src/hotels/hotel-dependencies.ts` (`MediaPort.resolvePhotos(ids, actor)`, `HotelDependencies.photos(ids, actor)`), `backend/src/hotels/hotels.service.ts` (`profile(input, actor)`, callers `create`/`update`), `backend/test/member3/member3-fixture.ts` (double accepts `(ids, actor)`)
- Test: `backend/test/member3/inventory-editing.integration.spec.ts`

**Interfaces:**
- Produces: `resolvePhotos(ids: readonly string[], actor: Actor): Promise<readonly MediaPhoto[]>`.

- [ ] **Step 1:** Add a fixture hook `f.mediaOwner` (id → owner map) so the double rejects (`BadRequestException`) ids owned by someone else unless actor is admin; write a failing test: moderator attaching an id owned by another user → 400; admin → ok.
- [ ] **Step 2:** Run `npm run test:member3:integration -- inventory-editing`; expect FAIL.
- [ ] **Step 3:** Thread `actor` through `profile` and `HotelDependencies.photos`; keep all existing checks.
- [ ] **Step 4:** Rerun all Member 3 integration and `npm test`; expect PASS; `npx tsc -p tsconfig.build.json --noEmit` clean.
- [ ] **Step 5:** Commit `feat(HTL-24): pass the actor to media lookups`.

### Task 2: Identity adapter [after peers]

**Files:**
- Create: `backend/src/hotels/adapters/auth-identity.adapter.ts`, `backend/test/member3/identity-adapter.integration.spec.ts`
- Modify: `backend/src/hotels/hotel-dependencies.module.ts`

**Interfaces:**
- Produces: `AuthIdentityAdapter implements IdentityPort` — `authenticate(request): Promise<Actor>`, `assertHotelAssignment(actor, hotelId): Promise<void>`.
- Consumes: `JwtAuthGuard` (exported by `AuthModule`), `ModeratorAssignmentsService.isAssigned(userId, ProviderType.HOTEL, hotelId)`, `AuthUser` on `req.user`.

- [ ] **Step 1:** Failing tests with real `AuthModule`, in-memory Mongo, seeded users/sessions and signed cookie: traveler cookie → `Actor{role:'traveler'}`; no cookie → 401; suspended → 403; deactivated → 401; mustChangePassword → 403; airline_moderator → 403; hotel moderator assigned to A passes for A and 403 for B; inactive assignment 403.
- [ ] **Step 2:** Run `npm run test:member3:integration -- identity-adapter`; expect FAIL.
- [ ] **Step 3:** Implement by running `JwtAuthGuard.canActivate` against a minimal `ExecutionContext` wrapping the request (no-op handler/class); map `req.user.role` to `traveler|hotel_moderator|admin` else `ForbiddenException`; `userId` to `Types.ObjectId`; assignment via `isAssigned`, else 403.
- [ ] **Step 4:** Bind `HOTEL_IDENTITY` with `useExisting: AuthIdentityAdapter`; rerun; expect PASS.
- [ ] **Step 5:** Commit `feat(HTL-24): authenticate hotel actors through Member 1`.

### Task 3: Reference adapter [after peers]

**Files:**
- Create: `backend/src/hotels/adapters/reference.adapter.ts`, `backend/test/member3/reference-adapter.integration.spec.ts`
- Modify: `hotel-dependencies.module.ts` (import `ReferenceModule`, bind `HOTEL_REFERENCE`)

**Interfaces:**
- Produces: `ReferenceAdapter implements ReferencePort` — `validateDestination(cityId, countryId)`, `currency(code): {code, minorUnitDigits}`.
- Consumes: `City`/`Country` models and `CurrencyService.isSupportedCurrency`.

- [ ] **Step 1:** Failing tests with seeded rows: valid pair passes; city in another country → 400; unknown ids → 400; `JPY → 0`, `USD`/`EGP → 2`; `KWD`, `foo` → 400.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement: city's `country` must equal `countryId`; digits from `Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits`.
- [ ] **Step 4:** Bind and rerun; expect PASS.
- [ ] **Step 5:** Commit `feat(HTL-24): validate hotel references through Member 6`.

### Task 4: Media adapter [after Member 6 delivers `MediaLookupService`]

**Files:**
- Create: `backend/src/hotels/adapters/media.adapter.ts`, `backend/test/member3/media-adapter.integration.spec.ts`
- Modify: `hotel-dependencies.module.ts` (import `MediaLookupModule`, bind `HOTEL_MEDIA`)

**Interfaces:**
- Consumes: `MediaLookupService.resolveOwned(ids, {userId, role})` returning `{id,url,mime,bytes}[]`.
- Produces: `MediaAdapter implements MediaPort` delegating to it.

- [ ] **Step 1:** Failing tests with real `MediaLookupModule` and seeded `media_assets`: JPEG, PNG and WebP attach and appear in the hotel `photos`; a `.gif` asset → 400; other user's, unknown, soft-deleted id → 400; admin attaches another user's asset; six ids → 400; order preserved.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement the one-line delegation; bind `HOTEL_MEDIA`.
- [ ] **Step 4:** Rerun; expect PASS. If Member 6 named the service differently, adapt the import only.
- [ ] **Step 5:** Commit `feat(HTL-24): resolve hotel photos through Member 6 media`.

### Task 5: Payments, notifications, reviews wiring and whole-system proof [after peers]

**Files:**
- Modify: `hotel-dependencies.module.ts` (imports `PaymentReceiversModule`, `ReviewsReadModule`; `HOTEL_PAYMENTS`→`BookingPaymentsReceiver`, `HOTEL_NOTIFICATIONS`→`BookingNotificationsReceiver`, `HOTEL_REVIEWS`→`ReviewReadService`; already on the integration branch)
- Create: `backend/test/member3/peer-wiring.integration.spec.ts`

- [ ] **Step 1:** Test boots `HotelDependenciesModule` with real peers: `readiness()` all true; unrated hotel summary `{average:null,count:0}`; `confirmation-notification` delivered twice creates one stored notification; `expiry-intent-cancellation` with no payment is accepted by the payments receiver.
- [ ] **Step 2:** Run; fix wiring only if it fails.
- [ ] **Step 3:** Run `npm test`, `npm run test:member3:integration`, `npm run lint`, `npx nest build` (report only peer-owned errors); record results.
- [ ] **Step 4:** Commit `test(HTL-24): prove hotel peer wiring`.

### Task 6: Docs and handoff [last]

**Files:**
- Modify: `docs/member3-implementation-report.md`, `docs/member3-swagger-checklist.md` (gates → "Implemented; joint review pending"), `docs/superpowers/proposals/2026-11-19-peer-replies.md`

- [ ] **Step 1:** Record evidence from Tasks 2–5 and the `resolvePhotos(ids, actor)` contract.
- [ ] **Step 2:** Write the rebase procedure: after peers land in `develop`, rebase this branch, run Task 5's commands, open the PR to `develop`.
- [ ] **Step 3:** Commit `docs(HTL-24): record full peer integration`.
