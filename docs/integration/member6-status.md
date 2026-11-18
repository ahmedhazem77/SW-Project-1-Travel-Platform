# Member 6 status: Blog, community, reviews, tickets, media, reference data

Branch `feature/BLG-blog-community` (not merged). All routes start with `/api`. Last updated 2026-11-18.
✅ works now · ⏳ works, but needs a teammate before submission · 🚫 blocked · ⬜ not started.
Automated tests: `npm run test:blog` (265 e2e tests, all passing). Setup, seed and rules: [../member6.md](../member6.md).

## Blocking everything: real login (Member 1)
With `NODE_ENV=production` the app refuses to start while this guard is in use. Every protected endpoint below uses a **temporary test-header guard** (`x-user-id`, `x-user-role`) that anyone can fake. It **must** be replaced by Member 1's cookie/JWT guard before submission (one file: `src/common/auth-placeholders.ts`). Author names show as `null` until Member 1's User model exists. Role names differ between members (`user` here, `traveler` in flights); Member 1 should publish one list.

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
| GET /authors/:id | BLG-12 | ⏳ | Member 1: User model (display names; the documented 404 for unknown users) |
| PATCH /posts/:id/itinerary | BLG-13 (optional) | ⬜ | Member 5: Itinerary model merged |
| GET /media/:filename | GEN-08 | ✅ | |
| POST /reports | GEN-09 | ✅ | |
| GET /reports/mine | GEN-09 | ✅ | |
| GET /admin/reports | GEN-09, GEN-10 | ⏳ | **Member 1**: admin route (my `ModerationService.listReports` is ready) |
| PATCH /admin/reports/:id | GEN-10 | ⏳ | **Member 1**: admin route (`resolveReport` ready) |
| DELETE /admin/content/:type/:id | GEN-10 | ⏳ | **Member 1**: admin route (`deleteContent` ready) |
| (audit of moderation) | GEN-07 | ⏳ | Member 1: audit-log service (now in temporary `moderation_audit_logs`) |
| (notifications: new comment on your post, moderation) | BLG-05, GEN-10 | ⏳ | **Ready, waiting on Member 4's merge.** Their `CommunityNotificationsSender` is checked against my port (see "Ready to connect" below); console only until then |
| POST /hotel-bookings/:id/review | HTL-23 | ⏳ | **Member 3**: branch merged + `checkOut` in `reviewEligibility` (temporary adapter now) |
| PATCH /reviews/:id | HTL-23 | ✅ | |
| DELETE /reviews/:id | HTL-23 | ✅ | |
| GET /hotels/:id/reviews | HTL-24 | ⏳ | Member 3: branch merged (temporary hotel lookup now) |
| POST /reviews/:id/reply | HTL-26 (optional) | ⬜ | Member 1/3: hotel moderator assignment check |
| GET /flight-bookings/:id/e-ticket/pdf | FLT-23 | 🚫 | **Member 2**: branch merged, then one line binding their `getETicket` (503 until then; type-checked against their branch). Owner only, as their `getETicket` decides. |
| `npm run seed:reference` | Reference data | ✅ | All 4 official CSVs (8 countries, 8 cities, 8 airports, 8 attractions); re-runnable, stable `_id`s; seeded on Atlas 2026-11-18 |
| GET /countries | Reference data | ✅ | |
| GET /cities | Reference data | ✅ | (each city includes its country) |
| GET /attractions | Reference data | ✅ | (each attraction includes its city) |
| GET /currencies | Reference data | ✅ | (7 supported currencies from Countries.csv) |

**Handed over to Member 2:** `GET /flight-bookings/:id/e-ticket` (e-ticket JSON) and `GET /flights/:id/passengers/export` (FLT-29 CSV) are Member 2's endpoints; mine were removed to avoid duplicate routes.

## Ready to connect: Member 4's notifications (ready, waiting on Member 4's merge)

Checked on 2026-11-16 against `origin/feature/PAY-01-payments-notifications` @ `a1404c0`:
- **Drop-in:** `CommunityNotificationsSender` type-checks as my `NotificationSender` (`notify(userId: string | ObjectId, type: string, data = {}): Promise<void>`).
- **Types and data:** their real `notify` was called with exactly what my code sends. All 5 types are accepted and stored: `post_commented` `{ postId, commentId, commenterId }`, `content_hidden` / `content_deleted` / `content_restored` `{ targetType, targetId }`, `report_resolved` `{ reportId, action }`. The fields their messages read (`targetType`, `action`) are the ones I send. An unknown type throws `BadRequestException`.
- **Failures:** every notification is sent after the database change has committed, inside a try/catch that logs a warning (`CommentsService.notifyPostAuthor`, `ModerationService.safeNotify`). Tested with a notifier that always throws: the comment, dismiss, hide, unhide and delete all still complete, with their audit entries.

**The change, once their branch is in `develop`.** It goes in one file, `backend/src/reports/notifications/notification-sender.module.ts`:
- **Line 2:** replace `import { LoggingNotificationSender, NotificationSender } from './notification-sender';` with:
  ```ts
  import { NotificationsModule } from '../../notifications/notifications.module';
  import { CommunityNotificationsSender } from '../../notifications/receivers/community-notifications.sender';
  import { NotificationSender } from './notification-sender';
  ```
- **Line 9:** inside `@Module({`, add `imports: [NotificationsModule],`.
- **Lines 11–12:** replace the TODO comment and the `useClass: LoggingNotificationSender` line with:
  ```ts
  { provide: NotificationSender, useExisting: CommunityNotificationsSender },
  ```
- **Optional:** delete the now-unused `LoggingNotificationSender` class from `notification-sender.ts`.

No other file changes: comments and moderation already use the `NotificationSender` port. The e2e tests still replace `NotificationSender` with a recorder (`test/blog/helpers.ts`), so they keep passing. Afterwards, run build, lint and `npm run test:blog`, then check one live comment shows up in `GET /api/notifications`.

## What I provide to others
- **Member 1:** `ModerationService` (guide: `docs/integration/moderation-for-member1.md`).
- **Member 2:** the `Airport` schema (`src/reference/schemas/airport.schema.ts`, their field names + unique `iataCode`; they change one import) and the seed that fills it from `Airports.csv`; the e-ticket PDF.
- **Member 3:** `ReviewsReadModule` / `ReviewReadService` for `HOTEL_REVIEWS` (`summaries`, `list`).
- **Members 3 and 5:** `MediaModule` / `MediaService` for validated image uploads (hotel photos, activity images; exact photo rules to agree).
- **Member 5:** the `Country`, `City` and `Attraction` models their refs point to (import `ReferenceModule`), and the currency check: `CurrencyService.isSupportedCurrency(code)` in services, `@IsIn(SUPPORTED_CURRENCIES)` in DTOs.

## Team-level items
- Global `ValidationPipe` in `main.ts` (team leader); my controllers use their own until then.
- MongoDB Atlas: allow team members' IPs (Network Access).
- Merging: Members 2 and 3 also change `package.json`, `jest.config.ts` and `tsconfig.json`; expect conflicts there. `AI_PROMPTS.txt` was removed from this branch; the student rewrites it.
- Members 2 and 3 both mention an official requirements workbook; asked for the link.
