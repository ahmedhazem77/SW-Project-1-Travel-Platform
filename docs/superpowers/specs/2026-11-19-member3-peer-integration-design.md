# Member 3 peer-message integration (short design)

**Status:** approved by user 2026-11-19. Size: small change.

## Intent
Answer Member 6 and team-lead messages inside Member 3's lane without faking peer modules that are not yet merged.

## Goals
- `BookingLifecycleService.reviewEligibility` also returns `checkOut` ("YYYY-MM-DD").
- Typed Swagger DTOs for booking `terms` and room snapshots (no generic objects).
- Test: concurrent `confirmPayment` vs `expire` yields exactly one outcome; late payment returns `late-payment-requires-compensation`; no lock leak.
- Verify clean `npm run build`, `start:prod` entrypoint (`dist/main.js`), unit tests, Member 3 integration tests.
- Update implementation report and checklist; draft replies to Member 6 (photo contract, workbook link, merge advice) and wiring instructions for after merge.

## Non-goals / anti-goals
- No import of `ReviewsReadModule` or `PaymentReceiversModule` until they exist on `develop`; no doubles in application code.
- No second rating field; no copied review/media logic.
- No change to hotel photo rules: max 5, JPEG/PNG, 5 MiB, `{id,url,mime,bytes}` via `MediaPort.resolvePhotos` (my call; WebP stays out unless the workbook allows it).

## Approaches
Only one fits: extend existing service/DTOs/tests in place. Alternatives (stub peer modules, new rating field) violate AGENTS.md.

## Left to builder
Exact DTO class names, test harness reuse from `test/member3`.
