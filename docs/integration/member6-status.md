# Member 6 status: Blog, community, reviews, tickets, media, reference data

Branch `m1/t3` (Milestone 1 finalization). All routes start with `/api`. Last updated 2026-12-04.
Automated tests: `npm run test:blog` (304 e2e tests). Setup, seed and rules: [../member6.md](../member6.md).

## Connected (no stand-ins left)
| Port | Real binding |
|---|---|
| Auth | Member 1's `JwtAuthGuard` / `RolesGuard` via `src/common/auth-placeholders.ts` |
| Author names | `UserDirectoryService` reads the `users` collection with a public-field projection (`name`, `status`, `createdAt`; no avatar field exists, so `avatarUrl` is null). `GET /authors/:id` returns 404 for an unknown user. |
| Moderation audit | `AdminAuditLogger` writes Member 1's `auditlogs` (the temporary `moderation_audit_logs` collection is removed) |
| Notifications | `NotificationSender` -> `CommunityNotificationsSender` (Member 4, `NotificationsModule`); comments and moderation create real notification rows |
| E-ticket PDF | `ETicketSource` -> `FlightBookingsService.getETicket` (owner only; others get 404 from Member 2) |
| Hotel reviews | Member 3's `BookingLifecycleService.reviewEligibility` |

## Rules
- Images: JPG and PNG only (WebP rejected, 415), 5 MB each, 5 per post, 5 per `POST /media/images`.
- Role names: the flight role map uses `Role.TRAVELER`.

## Endpoints
All blog, comment, like, tag, author, media, report, review, e-ticket PDF and reference-data endpoints work. Admin report/content routes call `AdminModerationAdapter`.
Not done: `PATCH /posts/:id/itinerary` (BLG-13, optional); `POST /reviews/:id/reply` (HTL-26, optional).
