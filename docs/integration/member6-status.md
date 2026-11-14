# Member 6 status: Blog, community, reviews, tickets, media, reference data

Branch `feature/BLG-blog-community` (not merged). All routes start with `/api`. Last updated 2026-11-14.
✅ works now · ⏳ works, but needs a teammate before submission · 🚫 blocked · ⬜ not started.
Automated tests: `npm run test:blog` (194 e2e tests, all passing).

## Blocking everything: real login (Member 1)
Every protected endpoint below uses a **temporary test-header guard** (`x-user-id`, `x-user-role`) that anyone can fake. It **must** be replaced by Member 1's cookie/JWT guard before submission (one file: `src/common/auth-placeholders.ts`). Author names show as `null` until Member 1's User model exists.

## Endpoints

| Method & route | Req | Status | Waiting on |
|---|---|---|---|
| POST /posts | BLG-01 | ✅ | |
| GET /posts | BLG-02, BLG-09 | ✅ | |
| GET /posts/mine | BLG-03 | ✅ | |
| GET /posts/:id | BLG-02 | ✅ | |
| PATCH /posts/:id | BLG-04, BLG-08 | ✅ | |
| DELETE /posts/:id | BLG-04 | ✅ | |
| POST /posts/:id/comments | BLG-05 | ✅ | |
| GET /posts/:id/comments | BLG-05 | ✅ | |
| PATCH /comments/:id | BLG-07 | ✅ | |
| DELETE /comments/:id | BLG-07 | ✅ | |
| POST /posts/:id/like | BLG-06 | ✅ | |
| DELETE /posts/:id/like | BLG-06 | ✅ | |
| POST /posts/:id/images | BLG-10, GEN-08 | ✅ | |
| DELETE /posts/:id/images/:imageId | BLG-10 | ✅ | |
| GET /tags | BLG-08 | ✅ | |
| GET /tags/:tag/posts | BLG-08 | ✅ | |
| GET /authors/:id | BLG-12 | ⏳ | Member 1: User model (display names; 404 for unknown users) |
| PATCH /posts/:id/itinerary | BLG-13 (optional) | ⬜ | Member 5: Itinerary model merged |
| GET /media/:filename | GEN-08 | ✅ | |
| POST /reports | GEN-09 | ✅ | |
| GET /reports/mine | GEN-09 | ✅ | |
| GET /admin/reports | GEN-09, GEN-10 | ⏳ | **Member 1**: admin route (my `ModerationService.listReports` is ready) |
| PATCH /admin/reports/:id | GEN-10 | ⏳ | **Member 1**: admin route (`resolveReport` ready) |
| DELETE /admin/content/:type/:id | GEN-10 | ⏳ | **Member 1**: admin route (`deleteContent` ready) |
| (audit of moderation) | GEN-07 | ⏳ | Member 1: audit-log service (now in temporary `moderation_audit_logs`) |
| (moderation notifications) | — | ⏳ | Member 4: notifications service (now console only) |
| POST /hotel-bookings/:id/review | HTL-23 | ⏳ | **Member 3**: branch merged + `checkOut` in `reviewEligibility` (temporary adapter now) |
| PATCH /reviews/:id | HTL-23 | ✅ | |
| DELETE /reviews/:id | HTL-23 | ✅ | |
| GET /hotels/:id/reviews | HTL-24 | ⏳ | Member 3: branch merged (temporary hotel lookup now) |
| POST /reviews/:id/reply | HTL-26 (optional) | ⬜ | Member 1/3: hotel moderator assignment check |
| GET /flight-bookings/:id/e-ticket | FLT-23 | 🚫 | **Member 2**: `getETicketData` (returns 503 until then) |
| GET /flights/:id/passengers/export | FLT-29 | 🚫 | **Member 2**: `getFlightPassengers` (503 until then); **Member 1/2**: `isAirlineModerator` (airline moderators get 403 until then; admins only) |
| `npm run seed:reference` | Reference data | 🚫 | Countries/Cities/Attractions datasets; Member 2's Airport model merged |
| GET /countries, /cities, /attractions | Reference data | ⬜ | Same as the seed |

## What I provide to others
- **Member 1:** `ModerationService` (guide: `docs/integration/moderation-for-member1.md`).
- **Member 3:** `ReviewsReadModule` / `ReviewReadService` for `HOTEL_REVIEWS` (`summaries`, `list`).
- **Members 3 and 5:** `MediaModule` / `MediaService` for validated image uploads (hotel photos, activity images; exact photo rules to agree).
- **Member 2:** the reference seed fills their `airports` collection from `Airports.csv`.

## Team-level items
- Global `ValidationPipe` in `main.ts` (team leader); my controllers use their own until then.
- MongoDB Atlas: allow team members' IPs (Network Access).
- Merging: Member 3's branch also changes `package.json`, `jest.config.ts`, `tsconfig.json` and adds `AI_PROMPTS.txt`; expect conflicts there.
