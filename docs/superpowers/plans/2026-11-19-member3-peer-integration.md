# Member 3 peer-message integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `checkOut` to review eligibility, type booking terms in Swagger, pin the payment-vs-expiry race, verify the build/test gates, and document replies to peers.

**Architecture:** Extend `BookingLifecycleService`, `hotel-response.dto.ts` and `test/member3/*` in place. No peer modules imported; ports stay fail-closed.

**Tech Stack:** NestJS 12, Mongoose 9, Jest 30 (ESM), mongodb-memory-server, @nestjs/swagger.

**Spec:** `docs/superpowers/specs/2026-11-19-member3-peer-integration-design.md`

## Global Constraints

- Work in `backend/`. Do not import `ReviewsReadModule` / `PaymentReceiversModule`; they are absent on this branch.
- Never run legacy `test:e2e` or use shared Atlas. Integration command: `npm run test:member3:integration`.
- Hotel photos stay max 5, JPEG/PNG, 5 MiB, `{id,url,mime,bytes}`.
- Keep acyclic modules, original hold deadlines, exact integer minor units.

## Review Focus

- Eligibility `checkOut` returned also when ineligible (pending/cancelled) and equals stored string.
- Other owner still gets 404 (no `checkOut` leak).
- Payment arriving exactly at `holdExpiresAt` loses to expiry.
- Race leaves zero locks and exactly one terminal status.
- Swagger `terms` schema exposes `rooms[].roomId`, `tiers[].daysBefore`, no bare `object`.

---

### Task 1: `checkOut` in review eligibility

**Files:**
- Modify: `backend/src/hotel-bookings/booking-lifecycle.service.ts` (`reviewEligibility` return)
- Test: `backend/test/member3/booking-lifecycle.integration.spec.ts` (existing eligibility test, ~line 175)

**Interfaces:**
- Produces: `reviewEligibility(ownerId, id): Promise<{bookingId:string; hotelId:string; ownerId:string; checkOut:string; eligible:boolean}>`

- [ ] **Step 1:** In the existing eligibility test add `expect(first).toMatchObject({ checkOut: '2026-12-03', eligible: false })` on the pre-completion call and the same with `eligible: true` after (capture results into variables).
- [ ] **Step 2:** Run `npm run test:member3:integration -- booking-lifecycle`; expect FAIL on `checkOut`.
- [ ] **Step 3:** Add `checkOut: b.checkOut` to the returned object.
- [ ] **Step 4:** Rerun; expect PASS.
- [ ] **Step 5:** Commit `feat(HTL-24): return checkOut from review eligibility`.

### Task 2: Typed Swagger terms and snapshots

**Files:**
- Modify: `backend/src/hotels/dto/hotel-response.dto.ts` (replace `terms: object`)
- Test: `backend/test/member3/hotel-api.integration.spec.ts` (Swagger test, ~line 139)

**Interfaces:**
- Produces: `RoomSnapshotResponseDto` (fields of `RoomSnapshot`), `BookingTermsResponseDto` (fields of `BookingTerms`, `tiers: TierDto[]`, `rooms: RoomSnapshotResponseDto[]`), `BookingResponseDto.terms: BookingTermsResponseDto`.

- [ ] **Step 1:** In the Swagger test assert `schemas.BookingTermsResponseDto` has `properties.rooms` and `properties.tiers`, `schemas.RoomSnapshotResponseDto` has `properties.nightlyPrice`, and `schemas.BookingResponseDto.properties.terms.$ref` ends with `BookingTermsResponseDto`.
- [ ] **Step 2:** Run the hotel-api integration spec; expect FAIL.
- [ ] **Step 3:** Add the two DTO classes (`@ApiProperty` per field; `nightlyPrice` described "Integer minor units"; `childrenAges` `type: [Number]`; `timeZone` IANA example) and point `terms` at `BookingTermsResponseDto` with `type:`.
- [ ] **Step 4:** Rerun; expect PASS, plus `npx tsc -p tsconfig.build.json --noEmit` clean.
- [ ] **Step 5:** Commit `docs(HTL-24): type booking terms in Swagger`.

### Task 3: Payment vs expiry race test

**Files:**
- Test: `backend/test/member3/booking-lifecycle.integration.spec.ts` (new `it` before the final one)

**Interfaces:**
- Consumes: fixture helpers `seed`, `input()`, `outcome(id)`, `f.setNow`, `lifecycle.confirmPayment`, `lifecycle.expire`.

- [ ] **Step 1:** Add `it('resolves simultaneous payment and expiry to exactly one outcome')`: create + accept a booking; `f.setNow('2026-11-13T10:09:59Z')`; set clock to deadline exactly (`10:10:00Z`) then `Promise.allSettled([confirmPayment(outcome), expire(id)])`. Assert: booking status is `expired`, payment result disposition (if fulfilled) is `late-payment-requires-compensation`, `locks.countDocuments()` is 0, and exactly one `expiry-intent-cancellation` action exists.
- [ ] **Step 2:** Add a second case one second before deadline: `Promise.allSettled` ⇒ `expire` returns `false`, payment `confirmed`, 4 locks remain, status `confirmed`.
- [ ] **Step 3:** Run `npm run test:member3:integration -- booking-lifecycle`; expect PASS (behavior already exists). If it fails, fix `confirmPayment`/`expire` serialization in `InventoryTransactionService.run` and report.
- [ ] **Step 4:** Commit `test(HTL-24): cover payment and expiry race`.

### Task 4: Verification gates

- [ ] **Step 1:** `rm -rf dist && npm run build`; confirm `dist/main.js` exists.
- [ ] **Step 2:** Start `node dist/main` with an isolated `MONGODB_URI` only if the app boots without shared DB; otherwise record that production boot needs Mongo and verify entrypoint resolution with `node -e "require.resolve('./dist/main')"`. Never point at Atlas.
- [ ] **Step 3:** `npm test` and `npm run test:member3:integration`; all pass.
- [ ] **Step 4:** `npm run lint`.

### Task 5: Docs and peer replies

**Files:**
- Modify: `docs/member3-implementation-report.md`, `docs/member3-swagger-checklist.md`
- Create: `docs/superpowers/proposals/2026-11-19-peer-replies.md`

- [ ] **Step 1:** Report/checklist: record `checkOut` field, typed terms, race test, verification evidence, and that `HOTEL_REVIEWS`/`HOTEL_PAYMENTS`/`HOTEL_NOTIFICATIONS` swaps are pending until peer modules are on `develop`.
- [ ] **Step 2:** Replies file with: (a) Member 6 — `checkOut` done; ratings: bind `HOTEL_REVIEWS` via `ReviewsReadModule` after merge, no local rating field exists; photos: need `resolvePhotos(ids): {id,url,mime,bytes}` with `mime` ∈ jpeg/png (WebP rejected), ≤5 per hotel, bytes ≤ 5×1024×1024, map Member 6's `{url,filename,mimeType,size}` plus stable `id`, ownership check for attach; workbook link `https://docs.google.com/spreadsheets/d/17WYE0p9EHUn-GUDrtqtCAekhqecOX8H1/edit?gid=874030513`; merge: keep both sides in `package.json`, `jest.config.ts`, `tsconfig.json` (Member 3's `testPathIgnorePatterns` for `/test/member3/` stays, with its own integration command). (b) Team lead — status of each requested item and what is blocked on peers (real auth, Member 4 payments, reference/media).
- [ ] **Step 3:** Commit `docs(HTL-24): record peer integration status and replies`.
