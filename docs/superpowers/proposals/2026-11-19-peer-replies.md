# Replies to peer messages (2026-11-19)

**Status:** drafts from Member 3 for sending. Not team agreement.

## To Member 6

1. **Eligibility:** done. `BookingLifecycleService.reviewEligibility(ownerId, bookingId)` now returns `{ bookingId, hotelId, ownerId, checkOut, eligible }`; `checkOut` is the stored `YYYY-MM-DD` string. Other owners still get 404.
2. **Ratings:** Member 3 keeps no rating field; ratings come only from `HOTEL_REVIEWS`. Once `ReviewsReadModule` is on `develop` we import it in `hotel-dependencies.module.ts` and bind `HOTEL_REVIEWS` with `useExisting: ReviewReadService`. Please confirm `summaries(ids)` returns a map keyed by canonical hotel-ID string, with `{average:null,count:0}` for unrated hotels (we reject `average` outside 1–5 or non-integer `count`), and `list(hotelId, page, limit)` returns `{items,total}` (send the public item DTO).
3. **Photos.** We need `resolvePhotos(ids: string[]): Promise<{ id: string; url: string; mime: 'image/jpeg' | 'image/png'; bytes: number }[]>`:
   - `id`: stable identifier of an uploaded file (your `filename` or a record id); returned in the same order as requested.
   - `mime`/`bytes`: from your validated upload (`mimeType`, `size`).
   - Hotel rules: max 5 photos per hotel, JPEG/PNG only (WebP is rejected on our side unless the workbook says otherwise), `bytes <= 5 * 1024 * 1024`.
   - Unknown, deleted or unattachable IDs must reject or be omitted (we fail on any missing one); please also say how attach permission is checked for the acting moderator/admin.
4. **Workbook:** https://docs.google.com/spreadsheets/d/17WYE0p9EHUn-GUDrtqtCAekhqecOX8H1/edit?gid=874030513 (mandatory sheet).
5. **Merging:** agreed, keep both sides in `package.json`, `jest.config.ts`, `tsconfig.json`. Keep Member 3's `testPathIgnorePatterns: ['/test/member3/']` in `jest.config.ts` (integration suite runs via `npm run test:member3:integration`) and `tsconfig.build.json` `rootDir: ./src`.

## To the team leader

| Request | State |
| --- | --- |
| Payments/notifications wiring | Pending: `PaymentReceiversModule` not on this branch. After merge: `imports: [PaymentReceiversModule]`, `{ provide: HOTEL_PAYMENTS, useExisting: BookingPaymentsReceiver }`, `{ provide: HOTEL_NOTIFICATIONS, useExisting: BookingNotificationsReceiver }`; then joint test with Member 4 |
| `npm run build` and `start:prod` | Verified: clean build writes `dist/main.js`; app loads to MongoDB connect |
| Unit and integration tests | Verified: 12/12 and 43/43; lint clean |
| Shared Jest config | Member 3 integration suite is excluded from `npm test` by design and has its own command; Member 2 please confirm this is acceptable for the shared config |
| Payment-vs-expiry race test | Added and passing |
| Overbooking under concurrency | Existing test (`booking-creation.integration.spec.ts`) passes; one winner for overlapping holds |
| Swagger terms/snapshots | Typed DTOs added |
| Member 1 auth/assignment, Member 6 reference/media/reviews | Pending real adapters and joint tests |
