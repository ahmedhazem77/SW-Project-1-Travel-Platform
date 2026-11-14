# Coding agent instructions

## Member 3 integration notes — read before integrating

Member 3 is **Yassin Diab**, responsible for Hotels, Rooms and Hotel Bookings.
Before implementing a feature that integrates with these modules or reuses
their exported services, schemas, DTOs or helpers, read:

1. [Implementation report](docs/member3-implementation-report.md) — implemented
   behavior, verification, decisions, limitations and deferred review findings.
2. [Swagger and integration checklist](docs/member3-swagger-checklist.md) — setup,
   missing adapters, integration owners and joint acceptance checks.
3. The relevant coordination proposal below and the
   [approved hotel design](docs/superpowers/specs/2026-11-13-member3-hotels-milestone1-design.md).

### Which members must check which notes

| Member / work | Required integration notes |
| --- | --- |
| Member 1: identity, account suspension, roles, hotel assignment and provider state | Checklist identity/assignment/provider gates and the design's access/dependency boundaries |
| Members 2 + 4: flight/hotel booking coordination, payments, refunds and notifications | [Booking and payment proposal](docs/superpowers/proposals/2026-11-13-members-2-4-booking-payments.md) |
| Members 2 + 5: reusable flight/hotel search and itinerary integration | [Search reuse proposal](docs/superpowers/proposals/2026-11-13-members-2-5-search-reuse.md) |
| Member 6: hotel reviews/ratings, reference data, currencies and shared media | [Reviews, reference and media proposal](docs/superpowers/proposals/2026-11-13-member-6-reviews-reference-media.md) |
| Anyone changing or consuming shared components used by Member 3 | Implementation report, checklist and every affected proposal above |

### Integration rules

- Proposals describe coordination requests, **not team agreement**. Some proposed
  seams are now implemented in Member 3, but real peer acceptance remains pending.
  Inspect current exported types/services and module wiring before using them;
  report discrepancies and coordinate changes instead of silently redefining a
  contract. The user-approved request limit is 366 nights, including for direct
  search-service calls; stored moderator availability ranges may be longer.
- Reuse exported NestJS services through dependency injection. Do not copy hotel
  search/eligibility logic, call localhost HTTP between modules, or write hotel
  booking/inventory collections from another module. Preserve an acyclic module
  graph when replacing unavailable providers with real adapters.
- Keep Member 3's inventory and lifecycle guarantees: atomic all-room holds,
  original 10-minute deadlines, exclusive checkout dates, immutable purchase
  snapshots, exact currency minor units, booking-ID-scoped release, and no revival
  after expiry. Flight-specific rules remain Member 2's responsibility.
- Payment confirmation is trusted internal functionality, not a public `paid`
  flag or manual confirmation endpoint. Payments owns verified payment records,
  duplicate-charge prevention, late-charge compensation and actual refunds.
  Receivers must durably deduplicate stable hotel action IDs; delivery acceptance
  is not proof that a refund completed.
- Keep missing adapters visible and fail closed. Never move test identity,
  payment, reference, review or media doubles into application code to make an
  integration appear complete. Preserve real authentication, ownership,
  assignment, media-validation and review-eligibility checks.
- Test cross-module paths jointly with the affected owners and record actual
  evidence in the checklist. Update notes when contracts change. Isolated tests
  alone do not establish real cookie authentication, Stripe processing,
  receiver deduplication or review/media/reference integration.
- For local verification, follow the checklist's isolated Member 3 test commands.
  Never run the legacy AppModule-based `test:e2e` suite against ambient/shared
  Atlas, commit credentials, or use the shared database as a test fallback.

Keep each member's implementation within their assigned scope. Feature PRs
target `develop` for team-leader review; do not implement directly on `main` or
`develop` or treat a proposal as permission to merge.
