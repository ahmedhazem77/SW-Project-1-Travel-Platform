# PR draft: feature/BLG-blog-community → develop

**Title:** `feat: Member 6 blog, community, reports, hotel reviews, e-ticket PDF, media and airport seed`

---

## Summary

Member 6's part of Milestone 1: the travel blog (posts, comments, likes, tags, author pages, images), content reporting with a `ModerationService` for Member 1's admin routes, hotel reviews with rating totals, the flight e-ticket PDF, a shared image upload module, and the reference-data seed (airports). Setup, seed command and every rule value: `docs/member6.md`. Live status per endpoint: `docs/integration/member6-status.md`.

**Requirements:** BLG-01–BLG-10, BLG-12, GEN-08, GEN-09, GEN-10 (service), GEN-07 (temporary log), HTL-23, HTL-24, FLT-23 (PDF), reference data (airports).
Not included: BLG-13 and HTL-26 (optional bonuses). FLT-29 and the e-ticket JSON are Member 2's endpoints.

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
| Seed | `npm run seed:reference` |

## Shared files changed

- `backend/src/app.module.ts`: registers `MediaModule`, `ReviewsModule`, `TicketsModule`.
- `backend/package.json`: `class-validator`, `class-transformer`, `pdfkit`, `csv-parse`, `@types/multer`, `@types/pdfkit`, `mongodb-memory-server` (dev); scripts `test:blog` and `seed:reference`.
- `backend/.gitignore` (`uploads/`), `backend/.env.example` (`UPLOADS_DIR`, `REFERENCE_DATA_DIR`), one link line in `backend/README.md`.

No other member's module was modified.

## How to test

```bash
cd backend
npm install
npm run build && npm run lint
npm run test:blog          # 214 e2e tests, in-memory MongoDB, no Atlas needed
npm run seed:reference     # needs MONGODB_URI; run twice: second run inserts 0, updates 0
npm run start:dev          # Swagger at http://localhost:3000/api/docs
```

In Swagger, until Member 1's login is merged, protected routes take the headers `x-user-id` (any 24-hex id) and `x-user-role` (`user` by default, `admin`, `airline_moderator`, `hotel_moderator`).

## Temporary pieces (each is one binding to swap)

| Placeholder | Replaced by | Where |
|---|---|---|
| ⚠️ Test-header auth guard: **anyone can fake it; must be replaced before submission** | Member 1's cookie/JWT guard | `src/common/auth-placeholders.ts` |
| Author names read from the raw `users` collection | Member 1's User model | `src/common/user-directory.ts` |
| Moderation audit log in `moderation_audit_logs` | Member 1's audit-log service | `src/reports/reports.module.ts` |
| Notifications logged to the console | Member 4's notifications service | `src/reports/notifications/notification-sender.module.ts` |
| Review eligibility and hotel lookup read Member 3's collections directly | Member 3's exported service | `src/reviews/member3.ports.ts` |
| E-ticket data source returns 503 | Member 2's `FlightBookingsService` (`useExisting`) | `src/tickets/tickets.module.ts` |

## Integration points

- **Member 1:** calls `ModerationService` from the admin routes (`GET /admin/reports`, `PATCH /admin/reports/:id`, `DELETE /admin/content/:type/:id`); guide in `docs/integration/moderation-for-member1.md`.
- **Member 2:** imports the `Airport` schema from `src/reference/schemas/airport.schema.ts`; their `getETicket` feeds the PDF.
- **Member 3:** reads review summaries through `ReviewsReadModule` / `ReviewReadService`.
- **Member 4:** receives `post_commented`, `content_hidden`, `content_restored`, `content_deleted`, `report_resolved`.
- **Member 5:** reuses `MediaModule` / `MediaService` for activity images.

## Before merging

- [ ] Member 1's guard replaces the test-header guard
- [ ] `develop` merged in; build, lint and `npm run test:blog` re-run
- [ ] Expect small conflicts in `package.json`, `jest.config.ts`, `tsconfig.json` with Members 2 and 3 (keep both sides)
- [ ] `AI_PROMPTS.txt` re-added at the repo root (required by the project PDF)
- [ ] Airports seeded on Atlas (`npm run seed:reference`)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
