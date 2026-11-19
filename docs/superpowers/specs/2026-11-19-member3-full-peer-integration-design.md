# Member 3 full peer integration (design)

**Status:** approach B chosen by user 2026-11-19 (JPEG/PNG/WebP after user update). Awaiting final approval of this doc.

## Intent
After peers merge into `develop` and Member 3's PR is rebased on it, no further integration work remains: real identity, reference, reviews, payments, notifications and hotel media.

## Goals
- `HOTEL_IDENTITY` adapter over Member 1: reuse the cookie/JWT/session/user-status checks (no duplicated token logic); map `Role` to `Actor`; `assertHotelAssignment` via `ModeratorAssignmentsService.isAssigned(userId, 'hotel', hotelId)`; suspended, deactivated, must-change-password and airline moderators fail closed.
- `HOTEL_REFERENCE` adapter over Member 6: city belongs to country; currency in `CurrencyService` list; `minorUnitDigits` derived via `Intl` (JPY 0, others 2).
- `HOTEL_REVIEWS`, `HOTEL_PAYMENTS`, `HOTEL_NOTIFICATIONS` bound (already done on temp branch).
- (Superseded by user 2026-11-19: no Member 3 image code; Member 6 builds approach A's owner-checked lookup, see the Member 6 prompt.) Hotel photos (approach B): moderator-only upload/delete routes using Member 6 `MediaModule.saveImages`; metadata `{id: filename, url, mime, bytes}` stored on the hotel; max 5, JPEG/PNG only (WebP rejected before saving via `detectImageKind`), 5 MiB; `MediaPort`/`resolvePhotos`/`photoIds` removed.
- Integration tests against real peer modules on an isolated Mongo; docs/replies/checklist updated.

## Non-goals / anti-goals
- No test doubles in application code; ports not left null; no changes to peers' code; no shared Atlas.
- No client-supplied URL/MIME/size trusted.

## Approaches
A. Member 6 records uploads and offers `resolvePhotos` (needs their change, blocks merge order). B. Member 3 owns upload + metadata (chosen; no peer change). C. Trust client IDs/URLs (rejected).

## Constraints
- Build on the integration worktree until peers are in `develop`; rebase, then PR to `develop` for team-leader review.
- Peers' own TS1272 build errors and missing Member 2 flights module are theirs; report, do not fix.

## Left to builder
Exact adapter class names/locations (`backend/src/hotels/adapters/`), how the identity adapter obtains `AuthUser` from the request (reuse guard logic via exported service rather than a fake execution context).
