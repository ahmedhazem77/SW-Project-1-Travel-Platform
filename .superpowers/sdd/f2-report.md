# f2 report (branch m1/f2)

All 14 findings addressed (M2 1-6, M3 7-14).

## Commands (in-memory Mongo, from backend/)
- npm test: 36 suites / 234 tests passed
- test:member2:integration: 13 suites / 180 tests passed
- test:member3:integration: 11 suites / 59 tests passed
- test:blog: 17 suites / 326 tests passed
- npx tsc --noEmit: clean; npm run build: ok
- npm run lint: tool output unparseable (ESLint JSON parse failed), not verified

## Concerns
- backend/src/payments/gateways/hotel-booking.gateway.ts:85 (Member 4 file) changed: uses `userId` instead of `b.ownerId`, because owner/moderator views no longer expose ownerId.
- Hold cap = 5 active pending holds, returns 429.
- Flight actions: backoff 1min*2^n (max 1h), MAX_ATTEMPTS=12, new BookingAction.nextAttemptAt.
- Search (flights) Swagger: 400/404 already matched thrown errors; nothing added.
- Room calendar already capped at 366 nights; documented + tested 400.
- cancellation-quote is now POST (breaking for any frontend using GET); quote on pending booking returns 409.
- OptionalHotelAccessGuard swallows 401 and 503 (unbound identity) so public hotel detail stays public.
- Favorites list response shape is now {items,total,page,limit} (breaking for consumers).
- Idempotency-Key now optional on hotel booking create (server generates UUID; no dedupe without the header).
