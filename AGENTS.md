# Repository instructions

Instructions for everyone working in this repository: the six team members and
any coding agent acting for them. `CLAUDE.md` points here, so this file is the
single source of truth.

## Project

Travel planning and booking platform. German International University,
Software Project I, Winter 2026.

- Backend: NestJS (TypeScript) in `backend/`, MongoDB Atlas, Swagger at `/api`.
- Payments: Stripe (test mode). Currency conversion: FXRatesAPI.
- Frontend: Next.js (Milestone 2).
- Milestone 1, Backend & API: **2026-11-20**. Milestone 2, Frontend &
  Integration: **2026-12-11**.

## Module ownership

Each member owns their modules under `backend/src/`. Change another member's
module only through a PR they review.

| Member | GitHub | Area | Modules in `backend/src/` | Branch | Notes for others |
| --- | --- | --- | --- | --- | --- |
| 1 | `Pra1m3` | Auth, users, admin, roles | `auth`, `users`, `admin`, `enums`, `types` | `feature/ACC-01-auth-and-admin` | — |
| 2 | `muhanndhany16008825` | Airlines, flights, flight bookings | `airlines`, `flights`, `flight-bookings` | `feature/member2-FLT-flights-and-flight-bookings` | `docs/member2-flights.md` |
| 3 | `Xart3mis` (Yassin Diab) | Hotels, rooms, hotel bookings | `hotels`, `rooms`, `hotel-bookings` | `feature/HTL-member3-hotels` | [Member 3 notes](#member-3-hotels-rooms-hotel-bookings) |
| 4 | `Yassin-Fady-Mahmoud` | Payments, refunds, notifications | `payments`, `refunds`, `notifications` | `feature/PAY-01-payments-notifications` | `docs/member4-payments.md` |
| 5 | `ahmedhazem77` | Itineraries | `itineraries` | `feature/ITN-01-itineraries` | — |
| 6 | `Yassin06733` | Blog, comments, reports, reviews, reference data, media, tickets | `blog`, `comments`, `reports`, `reviews`, `reference`, `media`, `tickets` | `feature/BLG-blog-community` | `docs/member6.md`, `docs/integration/` |

Shared files belong to everyone. Change them only as much as your feature needs:
`backend/src/app.module.ts`, `backend/src/main.ts`, `backend/src/common/`,
`backend/package.json`, `backend/package-lock.json`, `backend/.env.example`,
`backend/jest.config.ts`, `backend/tsconfig*.json`, `AI_PROMPTS.txt`, and these
instruction files.

A "notes" document may exist only on its owner's branch until that branch merges
into `develop`. Read it there with `git show origin/<branch>:<path>`.

## Branches, PRs and merging

Read the [merging guide](docs/MERGING.md) before you merge, update a branch from
`develop`, resolve conflicts or apply fixes across modules. In short:

- Start work from fresh `origin/develop`. Branch names:
  - `feature/<AREA>-<ID>-<name>` for features
  - `fix/<area>-<name>` for fixes
  - `integ/<consumer>-<provider>` for integration PRs
  - `docs/<description>` for documentation, instructions and agent skills
  - `hotfix/<name>` for release fixes
- Feature, fix, integration and docs PRs target `develop`. Only the release PR
  targets `main`.
- Never commit directly to `develop` or `main`. The team leader merges, one PR
  at a time, in the guide's dependency order, using "Create a merge commit".
- Update your branch with `git merge origin/develop`, not rebase.
- Never force-push a branch someone else works on. On your own branch, use
  `--force-with-lease`.
- Commit messages follow Conventional Commits, e.g. `feat(hotels): …`,
  `fix(auth): …`, `test(flights): …`, `docs: …`, `chore: …`.
- A proposal or plan document is not permission to merge.
- Run the `audit-M1` skill before you finalize a PR (see
  [Auditing against the requirements](#auditing-against-the-requirements)).

## Working across modules

Some modules depend on others: payments needs auth, flight bookings and hotel
bookings; itineraries needs hotels, flights and media. Every module also
eventually needs real auth. When your code uses another member's module:

- **Read before you use.** Check the provider's current exported types,
  services and module wiring, and its notes document. Coordination proposals
  are requests, not agreed contracts. Report a mismatch to the owner; don't
  silently redefine their contract on your side.
- **Use dependency injection.** Import the provider's exported NestJS module
  and inject its services. Don't:
  - copy the provider's business logic,
  - make HTTP calls to `localhost` between modules,
  - read or write another module's MongoDB collections directly.
- **Keep the module graph acyclic.** If two modules need each other, ask both
  owners to agree on a small interface (one side defines a token, the other
  binds it) instead of a circular import.
- **Fail closed when a dependency is missing.** Until a real adapter exists,
  keep the stand-in visible, and make it reject requests rather than silently
  allow them. Never move test doubles (fake identity, payments, reference data,
  reviews or media) into application code to make an integration look finished.
- **Keep security checks real.** Don't weaken another module's checks for
  authentication, roles, account suspension, ownership, moderator assignment,
  payment verification, media validation or review eligibility.
- **Payments are trusted and internal.** No public `paid` flag and no manual
  "confirm payment" endpoint. Payments owns verified payment records,
  duplicate-charge prevention, late-charge compensation and refunds. Booking
  modules confirm only through the internal interface.
- **Fix bugs where they live.** Report a bug in another member's module to its
  owner, with file, line, error and a suggested fix. If you need a workaround to
  keep working, make it a local commit titled `LOCAL-ONLY: …` and never push it.
- **Test connections jointly.** A connection between modules is done only when
  both owners have run the end-to-end path and recorded the result. Isolated
  tests with stand-ins don't prove real cookie auth, Stripe, notifications,
  reviews, media or reference data work.

## Build, test and safety

Run from `backend/`:

```shell
npm install
npm run build
npm run lint      # oxlint
npm test          # unit tests
```

Each module may have its own suite, e.g. `npm run test:member2:integration`,
`npm run test:member3:integration` or `npm run test:blog`. Run yours, plus the
suites of any module you touched or depend on. The full checks a PR must pass
are listed in the merging guide.

- Tests use an in-memory or local MongoDB. **Never** run tests, including the
  legacy `AppModule`-based `test:e2e`, against the shared Atlas cluster or
  whatever database your shell environment happens to point at.
- Never commit `.env`, credentials, API keys or real database URLs.
  `.env.example` holds placeholders only. If a secret is pushed, tell the team
  leader and rotate it right away.
- Report what you actually ran and its output. Don't claim a check passed
  without running it.

## Auditing against the requirements

The `audit-M1` skill checks Milestone 1 work against the requirements workbook
and the project description. It lives in `.agents/skills/audit-M1/`; agents
without skill support should read `.agents/skills/audit-M1/SKILL.md` and follow
it. Run it:

- **before you finalize a PR**: before opening it, marking it ready for review,
  or asking the team leader to merge it. Fix your own defects first, and put
  anything left open in the PR description;
- after merging `develop` into your branch, when the merge brings in changes to
  modules you depend on;
- before starting an `integ/` PR, to see which stand-ins are still unwired;
- whenever someone asks whether work is complete, what is missing, or whether
  it meets the requirements, for their own work, another member's, a PR or
  specific requirement IDs.

The audit reports first. Posting a PR comment needs the user's approval, and
fixes happen only in the asking member's own modules.

## Rules for coding agents

- Stay inside the scope of the member you're working for. Ask before editing
  another member's module or a shared file beyond what the task needs.
- Don't merge PRs, push to `develop` or `main`, force-push, retarget PRs or
  delete branches unless the user explicitly asks you to in this session.
- These rules apply to every coding agent (Claude Code, Codex, Cursor, Copilot,
  OpenCode, Gemini CLI or others) on Windows, macOS and Linux. Use commands that
  work in the user's shell, one per step, and prefer Git and npm commands over
  platform-specific tools.
- Do trial merges and experiments in a throwaway worktree next to the
  repository (e.g. `git worktree add --detach ../trial-merge origin/develop`)
  and remove it afterwards.
- Follow existing patterns, naming and comment density in the module you're
  editing. Swagger must document every endpoint you add.

## Module notes

Integration notes for each module. Owners: add a section for your module when
other members need to know its contracts or invariants.

### Member 3: Hotels, rooms, hotel bookings

Before you integrate with these modules or reuse their exported services,
schemas, DTOs or helpers, read:

1. [Implementation report](docs/member3-implementation-report.md): what is
   implemented, how it was verified, decisions, limitations, and peer defects
   found.
2. [Swagger and integration checklist](docs/member3-swagger-checklist.md):
   setup, missing adapters, integration owners, and joint acceptance checks.
3. The [approved hotel design](docs/superpowers/specs/2026-11-13-member3-hotels-milestone1-design.md),
   plus the proposal for your area:

| Who | Read |
| --- | --- |
| Member 1: identity, suspension, roles, hotel assignment, provider state | The checklist's identity, assignment and provider sections, and the design's access and dependency boundaries |
| Members 2 + 4: booking coordination, payments, refunds, notifications | [Booking and payment proposal](docs/superpowers/proposals/2026-11-13-members-2-4-booking-payments.md) |
| Members 2 + 5: reusable flight and hotel search, itineraries | [Search reuse proposal](docs/superpowers/proposals/2026-11-13-members-2-5-search-reuse.md) |
| Member 6: hotel reviews and ratings, reference data, currencies, media | [Reviews, reference and media proposal](docs/superpowers/proposals/2026-11-13-member-6-reviews-reference-media.md) |

Guarantees that must not break:

- **Atomic holds:** all rooms in a booking are held together, or none are.
- **Payment deadline:** the original 10-minute deadline. Expired bookings are
  never revived.
- **Dates:** the checkout date is exclusive.
- **Purchase snapshots:** never change after creation.
- **Money:** amounts are exact integers in the currency's minor units
  (e.g. cents).
- **Releasing inventory:** scoped to a single booking ID.
- **Request limit:** 366 nights, including direct calls to the search service.
  (Stored moderator availability ranges may be longer.)

Payments and notifications receivers must durably deduplicate the stable hotel
action IDs they receive. Accepting a delivery doesn't prove a refund completed.

Missing adapters are wired through tokens in
`backend/src/hotels/hotel-dependencies.module.ts` (`HOTEL_IDENTITY`,
`HOTEL_REFERENCE`, `HOTEL_REVIEWS`, `HOTEL_MEDIA`, `HOTEL_PAYMENTS`,
`HOTEL_NOTIFICATIONS`). Bind real adapters there; don't bypass them. Run
Member 3's isolated suite with `npm run test:member3:integration`.
