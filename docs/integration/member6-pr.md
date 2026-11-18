# PR: feature/BLG-blog-community → develop

**Title:** `feat: Member 6 blog, community, reports, hotel reviews, e-ticket PDF, media and reference data`

> ⚠️ **Base branch must be `develop`.** Merging into `main` would skip the team's integration branch.

---

## Summary

Member 6's part of Milestone 1, backend only:

- the travel blog: posts, drafts, comments, likes, tags, author pages and post images;
- content reporting, plus a `ModerationService` that Member 1's admin routes call;
- hotel reviews, with rating totals for Member 3;
- the flight e-ticket as a PDF, built from Member 2's booking data;
- a shared image upload module for every member;
- reference data: countries, cities, airports and attractions (seed, read endpoints, supported currencies).

Setup, the seed command and every rule value are in `docs/member6.md`. Live status per endpoint is in `docs/integration/member6-status.md`.

## Requirements covered

| Requirement | What | Status |
|---|---|---|
| BLG-01, 02, 03, 04, 09 | Post create, list, search, filter, sort, my posts, edit, delete, drafts | Done |
| BLG-05, 07 | Comments: add, list, edit, delete; post author notified of new comments | Done |
| BLG-06 | Likes: one per user (unique index), atomic counter, `likedByMe` | Done |
| BLG-08 | Tags: normalised, tag pages, popular tags | Done |
| BLG-10, GEN-08 | Post images and the shared upload validator (real file type, 5 MB, 10 per post) | Done |
| BLG-12 | Public author pages | Done; 404 for unknown authors needs Member 1's User model |
| GEN-09 | Reporting posts, comments and reviews; my reports | Done |
| GEN-10 | Dismiss, hide, unhide, delete through `ModerationService` | Service done; HTTP admin routes are Member 1's |
| GEN-07 | Audit entry for every moderation action | Temporary collection until Member 1's audit-log service |
| HTL-23 | Write, edit, delete a review of a completed stay (one per booking) | Done; eligibility through a temporary adapter |
| HTL-24 | Public hotel reviews list; average rating and count for Member 3 | Done |
| FLT-23 | E-ticket PDF with each airport's local time | Done; returns 503 until Member 2's branch is merged |
| Reference data | `npm run seed:reference`: all 4 official CSVs (8 countries, 8 cities, 8 airports, 8 attractions), re-runnable with stable `_id`s; `GET /countries`, `/cities`, `/attractions`, `/currencies`; currency helper for Member 5 | Done; seeded on Atlas |

Not in this PR: BLG-13 and HTL-26 (optional bonuses). FLT-29 and the e-ticket JSON are Member 2's endpoints by agreement.

## Endpoints (all under `/api`)

| Area | Endpoints |
|---|---|
| Posts | `POST /posts`, `GET /posts`, `GET /posts/mine`, `GET /posts/:id`, `PATCH /posts/:id`, `DELETE /posts/:id` |
| Images and media | `POST /posts/:id/images`, `DELETE /posts/:id/images/:imageId`, `GET /media/:filename` |
| Tags and authors | `GET /tags`, `GET /tags/:tag/posts`, `GET /authors/:id` |
| Comments | `POST /posts/:id/comments`, `GET /posts/:id/comments`, `PATCH /comments/:id`, `DELETE /comments/:id` |
| Likes | `POST /posts/:id/like`, `DELETE /posts/:id/like` |
| Reports | `POST /reports`, `GET /reports/mine` |
| Hotel reviews | `POST /hotel-bookings/:id/review`, `PATCH /reviews/:id`, `DELETE /reviews/:id`, `GET /hotels/:id/reviews` |
| Flight e-ticket | `GET /flight-bookings/:id/e-ticket/pdf` |
| Reference data | `GET /countries`, `GET /cities`, `GET /attractions`, `GET /currencies` |

All 29 routes appear in Swagger with a tag, documented error responses and example values. The 25 feature routes name their requirement ID in the summary; the 4 reference-data routes say "Reference data" (the PDF gives them no ID).

## Testing evidence (2026-11-18, after the reference data)

| Check | Result |
|---|---|
| `npm run build` | ✅ passes, 0 TypeScript errors |
| `npm run lint` (oxlint) | ✅ 0 warnings, 0 errors (117 files, 96 rules) |
| `npm run test:blog` | ✅ **265 / 265 tests, 12 / 12 suites** (in-memory MongoDB replica set) |

| Test suite | Tests |
|---|---|
| `posts.e2e-spec.ts` | 25 / 25 |
| `search-tags-authors.e2e-spec.ts` | 12 / 12 |
| `post-images.e2e-spec.ts` | 16 / 16 |
| `likes.e2e-spec.ts` | 16 / 16 |
| `comments.e2e-spec.ts` | 23 / 23 |
| `reports.e2e-spec.ts` | 22 / 22 |
| `moderation.e2e-spec.ts` | 17 / 17 |
| `reviews.e2e-spec.ts` | 40 / 40 |
| `tickets.e2e-spec.ts` | 23 / 23 |
| `reference-seed.e2e-spec.ts` | 32 / 32 |
| `reference.e2e-spec.ts` | 30 / 30 |
| `test-auth-guard.e2e-spec.ts` | 9 / 9 |

Also checked against the built app running on a temporary in-memory database:
- **Live HTTP checks:** 52 checks. 49 pass. The other 3 are 2 agreed rule differences and the unknown-author 404 that waits on Member 1.
- **Concurrency:** 10 parallel likes gave one 201 and nine 409s, and the like count stayed at 1.
- **Seed:** run twice, with 0 inserted and 0 updated the second time.
- **Production start:** `NODE_ENV=production node dist/main` refuses to start, with exit code 1 and a clear message.

Live checks against Atlas: 41/41 passed on 2026-11-16 (posts, comments, likes, uploads, reports); 8 official airports seeded.
On 2026-11-18 the full reference data was seeded on Atlas: 8 countries, 8 cities, 8 airports and 8 attractions, with every link checked (8/8 cities to their country, 8/8 attractions to their city).

## The team leader's 7 review points

✅ done · ⚠️ partly done · ⏳ waiting on the owner named · 🚫 blocked.
Every temporary piece is a single binding behind an interface. Replacing it needs no change to Member 6's controllers.

| # | Review point | Owner | Status | Details |
|---|---|---|---|---|
| 1 | **Auth** | **Member 1**; production check by Member 6 | ⏳ Member 1 · ✅ production check | Every protected route still uses the TEMP test-header guard (`x-user-id`, `x-user-role`), which anyone can fake. **Member 1** replaces it with the cookie/JWT guard, roles and suspended-user check in `backend/src/common/auth-placeholders.ts`; author names and the 404 for unknown authors come with their User model (`backend/src/common/user-directory.ts`). **Done:** with `NODE_ENV=production` the app refuses to start while the TEMP guard is in place (tested; `node dist/main` exits with code 1). |
| 2 | **Reference data** | **Member 6** | ✅ done · ⏳ Members 2 and 5 to use it | **Done:** `npm run seed:reference` loads all 4 official CSVs (8 each) in order countries → cities → airports → attractions, validated and re-runnable, with stable `_id`s. Seeded on Atlas on 2026-11-18. Read endpoints: `GET /countries`, `/cities`, `/attractions`, `/currencies` (62 tests). **Links:** cities and attractions store their parent's official code *and* an ObjectId ref; the models are named `Country`, `City` and `Attraction`, as Member 5's refs expect (populate tested). Airports keep Member 2's agreed fields (city slug, country code). **Currency contract:** the 7 currencies from Countries.csv; `CurrencyService.isSupportedCurrency(code)` in services, `@IsIn(SUPPORTED_CURRENCIES)` in DTOs. **To do by others:** Member 2 switches its Airport import; Member 5 imports `ReferenceModule` and uses the currency check. |
| 3 | **Hotel reviews** | **Member 3** | ⏳ Member 3 | Reviews, rating totals and review moderation are done (HTL-23, HTL-24; 40 tests). **Member 3:** bind their `HOTEL_REVIEWS` port to Member 6's `ReviewReadService` (`ReviewsReadModule`), and provide the real eligibility method (returning `checkOut`) to replace the TEMP read-only adapter in `backend/src/reviews/member3.ports.ts`. |
| 4 | **Media** | **Member 6**; Member 3 (hotel photos); Member 5 (activity images) | ✅ blog · ⏳ Members 3 and 5 | `MediaModule` / `MediaService` are done: real file-type check, JPEG/PNG/WebP, 5 MB, served at `/api/media/:filename`, used by blog images (16 tests). **Member 3** uses it for hotel photos and **Member 5** reuses it for activity images instead of writing a second validator. |
| 5 | **E-ticket PDF** | **Member 2** | ⏳ Member 2 | The PDF route (`GET /flight-bookings/:id/e-ticket/pdf`, local airport times) is done and tested against a stand-in for Member 2's data (23 tests), and the port type-checks against their branch. Until **Member 2's** branch is merged it returns 503; then it's one line in `backend/src/tickets/tickets.module.ts` (`useExisting: FlightBookingsService`), followed by an **end-to-end test with real bookings**. |
| 6 | **Notifications and moderation** | **Member 4** (notifications); **Member 1** (admin routes, audit log) | ⏳ Members 4 and 1 | `ModerationService` (dismiss, hide, unhide, delete), reporting and the notification calls are done (39 tests). **Member 4:** their `CommunityNotificationsSender` is checked as a drop-in (all 5 types, data fields, failures caught); once their branch is merged it's bound with `useExisting` in `backend/src/reports/notifications/notification-sender.module.ts` (exact change in the status page; console only until then). **Member 1:** admin routes `GET /admin/reports`, `PATCH /admin/reports/:id`, `DELETE /admin/content/:type/:id` calling `ModerationService` (guide: `docs/integration/moderation-for-member1.md`), and their audit-log service bound to `AuditLogger` (now the temporary `moderation_audit_logs` collection). |
| 7 | **Build, lint, tests, production start** | **Member 6** | ✅ now · ⏳ rerun after merges | 2026-11-18: build ✅, lint ✅ (0 issues), `npm run test:blog` ✅ 265/265 in 12 suites; production start refused ✅ (2026-11-16). **To do:** rerun all four after merging `develop` and the other members' branches. |

## What other members get from this PR

- **Member 1:** `ModerationService` (`listReports`, `resolveReport`, `hideContent`, `unhideContent`, `deleteContent`).
- **Member 2:** the `Airport` schema at `backend/src/reference/schemas/airport.schema.ts` (their field names plus a unique `iataCode`; one import to change) and the seeded `airports` collection.
- **Member 3:** `ReviewsReadModule` / `ReviewReadService` (`summaries`, `list`) for hotel ratings.
- **Members 3 and 5:** `MediaModule` / `MediaService` for hotel photos and activity images.
- **Member 5:** the `Country`, `City` and `Attraction` models their refs point to (`ReferenceModule`), and the currency check: `CurrencyService.isSupportedCurrency(code)` in services, `@IsIn(SUPPORTED_CURRENCIES)` in DTOs.

## Shared files changed

- `backend/src/app.module.ts`: registers `MediaModule`, `ReviewsModule`, `TicketsModule`, `ReferenceModule`.
- `backend/package.json`, `package-lock.json`:
  - dependencies: `class-validator`, `class-transformer`, `pdfkit`, `csv-parse`;
  - dev dependencies: `@types/multer`, `@types/pdfkit`, `mongodb-memory-server`;
  - scripts: `test:blog`, `seed:reference`.
- `backend/.gitignore` (`uploads/`), `backend/.env.example` (`UPLOADS_DIR`, `REFERENCE_DATA_DIR`; names only), one link line in `backend/README.md`.

No other member's module is modified. No `.env`, credentials, uploads or `node_modules` are in any commit.

## How to test

```bash
cd backend
npm install
npm run build && npm run lint
npm run test:blog          # 265 tests, in-memory MongoDB, no Atlas needed
npm run seed:reference     # needs MONGODB_URI; second run inserts 0 and updates 0
npm run start:dev          # Swagger at http://localhost:3000/api/docs
```

In Swagger, until Member 1's login is merged, protected routes take the headers `x-user-id` (any 24-hex id) and `x-user-role` (`user` by default, or `admin`, `airline_moderator`, `hotel_moderator`).

## Before merging

- [ ] Base branch is `develop`
- [ ] Member 1's guard replaces the test-header guard (point 1)
- [ ] Latest `develop` merged in; build, lint and `npm run test:blog` re-run
- [ ] Small conflicts expected in `package.json`, `jest.config.ts`, `tsconfig.json` with Members 2 and 3 (keep both sides)
- [ ] `AI_PROMPTS.txt` added at the repo root (required by the project PDF; the student adds it)
- [x] Reference data seeded on Atlas (`npm run seed:reference`, 2026-11-18)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
