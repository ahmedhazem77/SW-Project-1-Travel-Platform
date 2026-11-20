# Member 6 status: Blog, community, reviews, tickets, media, reference data

Branch `feature/BLG-blog-community` (not merged). All routes start with `/api`. Last updated 2026-11-19.
✅ works now · ⏳ works, but needs a teammate before submission · 🚫 blocked · ⬜ not started.
Automated tests: `npm run test:blog` (281 e2e tests, all passing). Setup, seed and rules: [../member6.md](../member6.md).

## Blocking everything: real login (Member 1)
With `NODE_ENV=production` the app refuses to start while this guard is in use. Every protected endpoint below uses a **temporary test-header guard** (`x-user-id`, `x-user-role`) that anyone can fake. It **must** be replaced by Member 1's cookie/JWT guard before submission (one file: `src/common/auth-placeholders.ts`). Following `AGENTS.md` / `docs/MERGING.md`, that swap is its own integration PR (`integ/blog-auth`, reviewed by Member 1) once all six branches are on `develop`. Author names show as `null` until Member 1's User model exists. Role names differ between members (`user` here, `traveler` in flights); Member 1 should publish one list.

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
| POST /media/images | GEN-08 | ✅ | Any logged-in user, up to 5 images; returns asset ids for `MediaLookupService` (switches to Member 1's login in `integ/blog-auth`) |
| POST /reports | GEN-09 | ✅ | |
| GET /reports/mine | GEN-09 | ✅ | |
| GET /admin/reports | GEN-09, GEN-10 | ⏳ | **Member 1**: their route exists; their stub calls my `AdminModerationAdapter.listReports` (one line, sent to them; tested against their branch) |
| PATCH /admin/reports/:id | GEN-10 | ⏳ | **Member 1**: same, `AdminModerationAdapter.resolveReport` |
| PATCH /admin/content/:type/:id/hide | GEN-10 | ⏳ | **Member 1**: same, `AdminModerationAdapter.hideContent` (their stub also needs `adminId`) |
| DELETE /admin/content/:type/:id | GEN-10 | ⏳ | **Member 1**: same, `AdminModerationAdapter.deleteContent` |
| (audit of moderation) | GEN-07 | ⏳ | Member 1's `audit_logs` becomes the only trail once their stubs call me; my temporary `moderation_audit_logs` is dropped then (no double logging) |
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
- **Member 1:** `AdminModerationAdapter` (`src/reports/admin-moderation.adapter.ts`, exported by `ReportsModule`) with exactly their 4 `AdminIntegrationsService` stub signatures, and `CurrencyService.supportedCurrencies()` for their `getSupportedCurrencies` stub. The full `ModerationService` is still exported (guide: `docs/integration/moderation-for-member1.md`).
- **Member 2:** the `Airport` schema (`src/reference/schemas/airport.schema.ts`, their field names + unique `iataCode`; they change one import) and the seed that fills it from `Airports.csv`; the e-ticket PDF.
- **Member 3:** `ReviewsReadModule` / `ReviewReadService` for `HOTEL_REVIEWS` (`summaries`, `list`).
- **Member 3:** `MediaLookupModule` / `MediaLookupService.resolveOwned(ids, actor)` (`src/media/lookup/`): trusted `{ id, url, mime, bytes }` of images uploaded through `POST /media/images`, owner-checked (admins may resolve any), one query. Member 3 binds it to `HOTEL_MEDIA` in their own file.
- **Members 3 and 5:** `MediaModule` / `MediaService` for validated image uploads. `saveImages(files, ownerId?)`: the owner is optional, so Member 5's existing call keeps working (records without an owner resolve for admins only).
- **Member 5:** the `Country`, `City` and `Attraction` models their refs point to (import `ReferenceModule`), and the currency check: `CurrencyService.isSupportedCurrency(code)` in services, `@IsIn(SUPPORTED_CURRENCIES)` in DTOs.

## Temporary stand-ins (each replaced by an integration PR)
`AGENTS.md` forbids reading another module's collections directly. These read-only stand-ins do that today and are listed as temporary in the PR; each is one binding to swap:

| Stand-in | File | Replaced by |
|---|---|---|
| Test-header auth (`x-user-id`, `x-user-role`) | `src/common/auth-placeholders.ts` | Member 1's `JwtAuthGuard` / `RolesGuard` (`integ/blog-auth`) |
| Author names read from the raw `users` collection | `src/common/user-directory.ts` | Member 1's `UsersService` |
| Review eligibility read from the raw `hotelBookings` collection | `src/reviews/member3.ports.ts` (`RawHotelBookingEligibility`) | Member 3's `reviewEligibility`, once it also returns `checkOut` (requested) |
| Hotel existence read from the raw `hotels` collection | `src/reviews/member3.ports.ts` (`RawHotelDirectory`) | A Member 3 service |
| Moderation audit in `moderation_audit_logs` | `src/reports/audit/audit-logger.ts` | Member 1's `audit_logs` (written by their admin service) |
| E-ticket source returns 503 | `src/tickets/member2.ports.ts` | Member 2's `FlightBookingsService.getETicket` |
| Notifications logged to the console | `src/reports/notifications/notification-sender.module.ts` | Member 4's `CommunityNotificationsSender` |

## Team-level items
- **Merging** follows `docs/MERGING.md`: Member 1 first, then this branch. At my turn I only merge `develop` and pass the checks; the auth switch and each connection above are separate `integ/...` PRs after all six are merged.
- Global `ValidationPipe` in `main.ts` (team leader); my controllers use their own until then.
- MongoDB Atlas: allow team members' IPs (Network Access).
- Merge conflicts with this branch (trial merge 2026-11-19): only `.env.example`, `package.json` and `package-lock.json` (with Members 1–4); keep both sides, regenerate the lockfile. `AI_PROMPTS.txt` was removed from this branch; the student rewrites it.
- Members 2 and 3 both mention an official requirements workbook; asked for the link.
