# PR: feature/BLG-blog-community → develop

**Title:** `feat: Member 6 blog, community, reports, hotel reviews, e-ticket PDF, media and airport seed`

> ⚠️ **Base branch must be `develop`.** Merging into `main` would skip the team's integration branch.

---

## Summary

Member 6's part of Milestone 1, backend only:

- the travel blog: posts, drafts, comments, likes, tags, author pages and post images;
- content reporting, plus a `ModerationService` that Member 1's admin routes call;
- hotel reviews, with rating totals for Member 3;
- the flight e-ticket as a PDF, built from Member 2's booking data;
- a shared image upload module for every member;
- the reference-data seed (airports).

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
| Reference data | `npm run seed:reference`: airports (8, re-runnable) | Done; Countries, Cities, Attractions wait for their CSVs |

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

All 25 routes appear in Swagger with a tag, a requirement ID in the summary, documented error responses and example values.

## Testing evidence (2026-11-16, commit after the production-safety fix)

| Check | Result |
|---|---|
| `npm run build` | ✅ passes, 0 TypeScript errors |
| `npm run lint` (oxlint) | ✅ 0 warnings, 0 errors (105 files, 96 rules) |
| `npm run test:blog` | ✅ **223 / 223 tests, 11 / 11 suites** (in-memory MongoDB replica set) |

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
| `reference-seed.e2e-spec.ts` | 20 / 20 |
| `test-auth-guard.e2e-spec.ts` | 9 / 9 |

Also checked against the built app running on a temporary in-memory database:
- **Live HTTP checks:** 52 checks. 49 pass. The other 3 are 2 agreed rule differences and the unknown-author 404 that waits on Member 1.
- **Concurrency:** 10 parallel likes gave one 201 and nine 409s, and the like count stayed at 1.
- **Seed:** run twice, with 0 inserted and 0 updated the second time.
- **Production start:** `NODE_ENV=production node dist/main` refuses to start, with exit code 1 and a clear message.

Not yet run against Atlas: it needs the team's IPs allowed in Atlas Network Access.

## The 7 review points: what is temporary and who replaces it

Each temporary piece is a single binding behind an interface. Replacing it needs no change to Member 6's controllers.

| # | Point | Temporary now | Integration owner | Where to swap |
|---|---|---|---|---|
| 1 | **Authentication** | ⚠️ Test-header guard (`x-user-id`, `x-user-role`); **anyone can fake it** | **Member 1**: cookie/JWT guard, roles, suspended-user check | `backend/src/common/auth-placeholders.ts` |
| 2 | **Author profiles** | Reads the raw `users` collection; unknown authors return an empty profile instead of 404 | **Member 1**: User model and public fields | `backend/src/common/user-directory.ts` |
| 3 | **Audit log** (GEN-07) | Moderation entries go to `moderation_audit_logs` | **Member 1**: audit-log service (`GET /admin/audit-logs`) | `backend/src/reports/reports.module.ts` (`AuditLogger`) |
| 4 | **Notifications** | Logged to the console (`post_commented`, `content_hidden`, `content_restored`, `content_deleted`, `report_resolved`) | **Member 4**: notifications service | `backend/src/reports/notifications/notification-sender.module.ts` |
| 5 | **Review eligibility and hotel lookup** (HTL-23, 24) | Reads Member 3's `hotelBookings` and `hotels` collections directly, read-only | **Member 3**: exported eligibility method returning `checkOut` | `backend/src/reviews/member3.ports.ts` |
| 6 | **E-ticket data** (FLT-23) | Returns 503 "not available yet" | **Member 2**: `FlightBookingsService.getETicket` (type-checked against their branch) | `backend/src/tickets/tickets.module.ts` (`useExisting`) |
| 7 | **Production safety** | With `NODE_ENV=production`, the app refuses to start while point 1 is in place | **Member 6** (done); goes away with Member 1's guard | `backend/src/common/auth-placeholders.ts` |

Admin HTTP routes (`GET /admin/reports`, `PATCH /admin/reports/:id`, `DELETE /admin/content/:type/:id`) are Member 1's and call `ModerationService`. Guide: `docs/integration/moderation-for-member1.md`.

## What other members get from this PR

- **Member 1:** `ModerationService` (`listReports`, `resolveReport`, `hideContent`, `unhideContent`, `deleteContent`).
- **Member 2:** the `Airport` schema at `backend/src/reference/schemas/airport.schema.ts` (their field names plus a unique `iataCode`; one import to change) and the seeded `airports` collection.
- **Member 3:** `ReviewsReadModule` / `ReviewReadService` (`summaries`, `list`) for hotel ratings.
- **Members 3 and 5:** `MediaModule` / `MediaService` for hotel photos and activity images.

## Shared files changed

- `backend/src/app.module.ts`: registers `MediaModule`, `ReviewsModule`, `TicketsModule`.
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
npm run test:blog          # 223 tests, in-memory MongoDB, no Atlas needed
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
- [ ] Airports seeded on Atlas (`npm run seed:reference`)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
