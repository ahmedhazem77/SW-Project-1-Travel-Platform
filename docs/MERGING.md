# Merging Guide

How the six members' branches are merged into `develop`, and later into `main`,
without breaking the build or losing anyone's work. Written for every member and
for any coding agent working for them (Claude Code, Codex, Cursor, Copilot,
OpenCode, Gemini CLI or anything else), on Windows, macOS or Linux. If you are
an agent, also read [Rules for coding agents](#rules-for-coding-agents).

> **Status:** written 2026-11-19 from a trial merge of every feature branch.
> It is not team agreement until the team leader approves it. Branch states
> and defects below are a snapshot; check the live repository before acting
> on them.
>
> **Progress is tracked in [issue #6](https://github.com/ahmedhazem77/SW-Project-1-Travel-Platform/issues/6).**

## Contents

1. [TL;DR](#tldr)
2. [Branches and roles](#branches-and-roles)
3. [Dependency map](#dependency-map)
4. [Merge order](#merge-order)
5. [Before the first merge](#before-the-first-merge)
6. [Works on any platform](#works-on-any-platform)
7. [Step by step: merging one branch](#step-by-step-merging-one-branch)
8. [Resolving conflicts in shared files](#resolving-conflicts-in-shared-files)
9. [Verification gate](#verification-gate)
10. [Applying fixes](#applying-fixes)
11. [After all six are merged: integration PRs](#after-all-six-are-merged-integration-prs)
12. [Releasing to `main`](#releasing-to-main)
13. [Why not stacked PRs](#why-not-stacked-pull-requests)
14. [Everyday rules](#everyday-rules)
15. [Rules for coding agents](#rules-for-coding-agents)
16. [Troubleshooting](#troubleshooting)
17. [Merge tracker](#merge-tracker)

---

## TL;DR

- All feature PRs target **`develop`**. Only a release PR targets `main`.
- Merge **one branch at a time**, in the [merge order](#merge-order): branches
  that others depend on go first.
- After each merge, the **next** author runs `git merge origin/develop` (merge,
  not rebase), fixes any conflicts, passes the [verification gate](#verification-gate)
  and pushes. Then the team leader merges their PR.
- PRs are merged with **"Create a merge commit"**, not squash or rebase.
- Never edit `package-lock.json` by hand. Resolve `package.json`, then run `npm install`.
- Report bugs in someone else's module to its owner, who fixes them. Don't fix
  them in your own branch.
- Once all six branches are on `develop`, open small **integration PRs** that
  replace the stand-ins (placeholders and test doubles) with real adapters.

---

## Branches and roles

| Member | Area | Branch | PR | Base today |
|---|---|---|---|---|
| 1 | Auth, users, admin, roles | `feature/ACC-01-auth-and-admin` | #4 | `main` (**retarget to `develop`**) |
| 2 | Airlines, flights, flight bookings | `feature/member2-FLT-flights-and-flight-bookings` | #2 | `develop` |
| 3 | Hotels, rooms, hotel bookings | `feature/HTL-member3-hotels` | #1 | `develop` |
| 4 | Payments, refunds, notifications | `feature/PAY-01-payments-notifications` | #5 | `main` (**retarget to `develop`**) |
| 5 | Itineraries | `feature/ITN-01-itineraries` | none (**open one**) | — |
| 6 | Blog, comments, reports, reviews, reference data, media, tickets | `feature/BLG-blog-community` | #3 | `main` (**retarget to `develop`**) |

**Roles**

- **Team leader:** the only person who merges into `develop` and `main`.
  Announces each merge, keeps the [merge tracker](#merge-tracker) current,
  and decides when the order changes.
- **PR author:** keeps their branch up to date with `develop`, resolves its
  conflicts, passes the verification gate and answers review comments.
- **Module owner:** reviews any change to their module's code, including fixes
  and integration PRs written by others.

**Long-lived branches**

| Branch | Purpose | Who writes to it |
|---|---|---|
| `main` | Submitted milestones only | Team leader, via release PR |
| `develop` | Shared integration branch | Team leader, via merged PRs |
| `feature/*`, `fix/*`, `integ/*` | Work in progress | The branch's author |

---

## Dependency map

All six branches start from the same `develop` commit (`a641e00`), and none is
built on another. The order matters only because some modules **import** code
from others:

```mermaid
flowchart LR
    ACC["ACC · Member 1<br/>auth/users/admin"]
    BLG["BLG · Member 6<br/>reference/media/reviews"]
    FLT["FLT · Member 2<br/>flights"]
    HTL["HTL · Member 3<br/>hotels"]
    PAY["PAY · Member 4<br/>payments/notifications"]
    ITN["ITN · Member 5<br/>itineraries"]

    ACC --> PAY
    FLT --> PAY
    HTL --> PAY
    HTL --> ITN
    FLT --> ITN
    BLG --> ITN
```

An arrow `A --> B` means **B imports code from A**, so A must be on `develop`
before B can build.

| Branch | Builds alone on `develop`? | Imports from |
|---|---|---|
| ACC | Yes | — |
| BLG | Yes | — (uses stand-in auth: `common/auth-placeholders`) |
| FLT | Yes | — (uses stand-in providers: `flights/flight-dependencies`) |
| HTL | Yes | — (uses stand-in providers: `hotels/hotel-dependencies`) |
| PAY | **No** | `auth/*`, `flight-bookings/*`, `hotel-bookings/*` |
| ITN | **No** | `hotels/*`, `flights/*`, `media/*` |

---

## Merge order

| Step | Branch | Why here |
|---|---|---|
| 1 | **ACC** (Member 1) | Foundation: real auth that everyone eventually uses |
| 2 | **BLG** (Member 6) | Independent. Provides reference data, media and reviews that ITN and the integration PRs need |
| 3 | **FLT** (Member 2) | Independent. PAY and ITN need it |
| 4 | **HTL** (Member 3) | Independent. PAY and ITN need it |
| 5 | **PAY** (Member 4) | Needs ACC, FLT and HTL |
| 6 | **ITN** (Member 5) | Needs HTL, FLT and BLG |

Steps 2–4 can swap order if one branch isn't ready. Steps 5 and 6 cannot move
before what they depend on.

**Do not merge two PRs in parallel.** Each merge changes `develop`, and the next
branch must be checked against that new `develop`.

---

## Before the first merge

| # | Action | Owner |
|---|---|---|
| 1 | ~~Merge this guide to `develop`~~ (done) | — |
| 2 | Retarget PRs #3, #4 and #5 from `main` to `develop` (PR page → **Edit** → base) | PR authors |
| 3 | Open the ITN PR against `develop` (it can stay a draft until step 6) | Member 5 |
| 4 | Turn on branch protection for `develop` and `main`: PR required, 1 approval, no direct pushes, no force pushes | Team leader |
| 5 | Fix the [known ACC defects](#known-defects-snapshot-2026-11-19) on the ACC branch | Member 1 |
| 6 | Pin [issue #6](https://github.com/ahmedhazem77/SW-Project-1-Travel-Platform/issues/6) (the merge tracker) on the Issues page | Team leader |

### Known defects (snapshot 2026-11-19)

Found by a trial merge of all six branches and by Member 3's integration check
(`docs/member3-implementation-report.md`). Each owner fixes their own item on
their own branch before that branch merges.

| Owner | Defect | Fix |
|---|---|---|
| Member 1 | `auth.controller.ts`, `admin.controller.ts` and `users.controller.ts` import types used in decorated signatures without `import type` (error TS1272) | Change those imports to `import type { … }` |
| Member 1 | `AuthModule` doesn't export `IdentityService`, so `JwtAuthGuard` can't be created in other modules | Add `IdentityService` to `AuthModule.exports` |
| Member 1 | The app never registers `cookie-parser`, so cookie login can't work over HTTP | Register `cookie-parser` in `main.ts` |
| Member 4 | `payments/payments-integrity.spec.ts` has mock typing errors (TS2322, TS2554) | Type the Jest mocks to match the `BookingGateway` signatures |
| Member 5 | `itineraries/guards/itineraries-local-test.guard.ts`: `{ userId }` isn't assignable to Member 1's `AuthUser` | Build a full `AuthUser`, or remove the local guard once real auth is wired |

Trial-merge conflicts were all in shared config files (see
[Resolving conflicts in shared files](#resolving-conflicts-in-shared-files));
no module code conflicted.

---

## Works on any platform

Everything here uses only `git`, `node` and `npm`, so it works the same on
Windows, macOS and Linux, from any terminal, IDE or AI agent.

- **Terminal:** any shell works: PowerShell, Command Prompt, Git Bash,
  Terminal on macOS, or bash or zsh on Linux. Commands in this guide are written
  one per line on purpose, because Windows PowerShell 5.1 doesn't support `&&`.
  Text after `#` is a comment; don't type it.
- **Paths:** Git accepts forward slashes (`backend/package.json`) on every
  platform. Use them in Git commands.
- **Tools:** Git 2.23 or newer (for `git switch`) and the Node.js LTS version
  the team uses. Check with `git --version`, `node --version` and `npm --version`.
- **Line endings:** don't let your editor convert whole files between CRLF and
  LF, or every line will show as changed. On Windows, keep Git's default
  `core.autocrlf=true`; on macOS and Linux, use `core.autocrlf=input`. If a diff
  shows every line of a file changed, check this first.
- **GUI tools** (VS Code, GitHub Desktop, JetBrains IDEs) are fine. The steps
  are the same: fetch, merge `origin/develop` into your branch, resolve, run
  the checks, push.
- **Coding agents:** any agent may run these commands for you if you ask. The
  [rules for coding agents](#rules-for-coding-agents) apply to all of them.

---

## Step by step: merging one branch

### PR author

Do this when the team leader announces that it's your turn (the previous PR
has merged):

```shell
git fetch origin
git switch feature/<your-branch>
git status                         # must be clean; commit or stash first
git merge origin/develop           # merge, NOT rebase (see below)
```

If Git reports conflicts:

```shell
git diff --name-only --diff-filter=U   # list conflicted files
# resolve each one using the rules in "Resolving conflicts in shared files"
git add <file>
git merge --continue
```

Then regenerate the lockfile, run the [verification gate](#verification-gate)
and push:

```shell
cd backend
npm install                        # regenerates package-lock.json
npm run build
npm run lint
npm test
# only if package-lock.json changed:
git add package-lock.json
git commit -m "chore: refresh lockfile after merging develop"
git push
```

Comment on the PR: **"Up to date with develop at `<sha>`, gate passed"**, and
paste the test summary lines.

**Why merge and not rebase?** These branches are pushed, shared and long
(30–110 files each). A rebase replays every commit and can raise the same
conflict many times. It also rewrites history that teammates have already
pulled. One merge resolves everything once.

### Team leader

1. Check that the PR targets `develop`, is up to date with `develop`, and has
   the gate comment.
2. Review the PR, or get the module owner's approval for changes outside the
   author's own module.
3. Merge with **"Create a merge commit"**. This keeps every member's commits
   attributed to them, which matters for grading, and keeps commit IDs that
   others cherry-picked still valid.
4. Post in the group chat: **"`<branch>` merged into develop. Next: `<branch>`."**
5. Tick the [merge tracker](#merge-tracker).

---

## Resolving conflicts in shared files

The general rule: **keep both sides**. Every member added something real, so
never just pick "ours" or "theirs" for a whole file.

| File | How to resolve |
|---|---|
| `backend/package.json` | Keep the union of all `dependencies`, `devDependencies` and `scripts`. If two sides have the same package at different versions, keep the higher version. If the same script name has different commands, keep the command used on `develop` and tell both owners |
| `backend/package-lock.json` | **Never edit by hand.** Run `git checkout origin/develop -- backend/package-lock.json`, then `npm install` after `package.json` is resolved, and commit the result |
| `backend/.env.example` | Keep every variable from both sides. Placeholder values only, never real secrets |
| `backend/src/app.module.ts` | Keep every module in `imports`. Order doesn't matter |
| `backend/jest.config.ts` | Keep both sides' settings. Keep Member 3's `testPathIgnorePatterns: ['/test/member3/']` (already agreed with Member 6) |
| `backend/tsconfig*.json` | Keep both sides. Keep `rootDir: ./src` in `tsconfig.build.json` |
| `backend/README.md` | Keep both sections |
| `AI_PROMPTS.txt` | Keep both sides, each in its own section headed with the member's name |

### Checking a resolution

```shell
git diff origin/develop -- backend/package.json   # nothing from develop should disappear
git diff --check                                  # no conflict markers or whitespace errors
git grep -n -e "<<<<<<<" -e ">>>>>>>"             # no conflict markers left in any file
```

---

## Verification gate

Run from `backend/`. A PR may merge only when everything here passes **after**
`develop` has been merged into it.

| Check | Command | Required |
|---|---|---|
| Install | `npm install` (or `npm ci` if the lockfile is unchanged) | Yes |
| Compile | `npm run build` | Yes |
| Lint | `npm run lint` | Yes |
| Unit tests | `npm test` | Yes |
| Your module's own suites | e.g. `npm run test:member3:integration` | Yes, for your module |
| Earlier modules' suites | Every suite from branches already on `develop` | Yes, to catch breakage you caused |
| Start-up | `npm run start:prod` reaches "Nest application successfully started" (needs a local `.env`) | Recommended |

Database safety:

- Integration suites must use an in-memory or local MongoDB, as each member's
  README describes.
- Never point tests at the shared Atlas cluster.
- Never commit `.env` or any credentials.

---

## Applying fixes

| Situation | What to do |
|---|---|
| Bug in **your** module, PR still open | Commit the fix on your branch. Rerun the gate |
| Bug in **someone else's** module, their PR still open | Open a GitHub issue or PR comment with file, line, error and a suggested fix, and tag the owner. **The owner fixes it on their branch.** |
| You need someone else's fix to keep working | Make a local commit titled `LOCAL-ONLY: …` and **never push it**. Drop it once the owner's fix is on `develop` |
| Bug found **after** the module merged | Branch `fix/<area>-<short-description>` from `develop`, keep the change small, open a PR to `develop`, and get the module owner's review |
| Your open branch needs a fix that just merged | `git merge origin/develop` again |
| Urgent fix after a milestone release | Fix on `develop` first (normal PR). Then cherry-pick that commit into `hotfix/<description>` from `main` and open a PR to `main`. Never fix only `main`: the next release would bring the bug back |

Example fix flow:

```shell
git fetch origin
git switch -c fix/auth-export-identity-service origin/develop
# edit, test
git commit -m "fix(auth): export IdentityService from AuthModule"
git push -u origin fix/auth-export-identity-service
# open a PR to develop and request the module owner's review
```

---

## After all six are merged: integration PRs

Most modules still use stand-ins in place of other members' real services.
Once every branch is on `develop`, replace them **one connection per PR**.

- **Branch:** `integ/<consumer>-<provider>`, e.g. `integ/hotels-auth`.
- **Author:** the module that uses the provider (the consumer).
- **Reviewer:** the provider's owner, who confirms the contract.
- **Tests:** add or update the consumer's integration test, and run both
  modules' suites.

| Consumer → provider | What changes | Author | Reviewer |
|---|---|---|---|
| Hotels → auth | `HOTEL_IDENTITY` to the real auth adapter (`JwtAuthGuard`, roles, moderator assignment) | 3 | 1 |
| Hotels → reference | `HOTEL_REFERENCE` to Member 6's country, city and currency services | 3 | 6 |
| Hotels → reviews | `HOTEL_REVIEWS` to Member 6's `ReviewReadService` | 3 | 6 |
| Hotels → payments and notifications | `HOTEL_PAYMENTS` and `HOTEL_NOTIFICATIONS` to Member 4's receivers | 3 | 4 |
| Hotels → media | `HOTEL_MEDIA` to Member 6's media lookup, once it exists | 3 | 6 |
| Flights → auth, payments, notifications | Replace Member 2's `flight-dependencies` stand-ins | 2 | 1, 4 |
| Blog/reviews/media → auth | Replace `common/auth-placeholders` with real auth | 6 | 1 |
| Itineraries → auth | Replace `itineraries-local-test.guard.ts` | 5 | 1 |

Integration rules (from `AGENTS.md`):

- Reuse exported NestJS services through dependency injection.
- Never make HTTP calls to `localhost` between modules.
- Never write to another module's collections.
- Keep the module import graph acyclic.
- If a connection isn't ready, fail closed. Never move a test stand-in into
  application code just to make it "work".

After each integration PR, run the joint checks in
`docs/member3-swagger-checklist.md` with the affected owners, and record the
results there.

---

## Releasing to `main`

1. Every planned PR for the milestone is merged into `develop`, and the full
   [verification gate](#verification-gate) passes on `develop`.
2. The team does a smoke test through Swagger (`/api`) on a local build of
   `develop`.
3. The team leader opens a PR `develop` → `main` titled
   `release: Milestone N` and merges it with a merge commit.
4. Tag the release:

   ```shell
   git fetch origin
   git tag -a milestone-1 origin/main -m "Milestone 1: Backend & API"
   git push origin milestone-1
   ```

Milestone dates: **Milestone 1 (Backend & API): 2026-11-20.
Milestone 2 (Frontend & Integration): 2026-12-11.**

---

## Why not stacked pull requests?

Stacked PRs are chains where each PR is built on the one below it. They don't
fit this project:

- **The dependencies form a web, not a line.** PAY needs three branches and
  ITN needs three. A stack lets each PR sit on only one parent.
- **Nobody built on anyone else's branch.** Every branch starts from the same
  `develop` commit. Restacking them would mean rebasing large branches for no gain.
- **Stacks break when a lower PR is squash-merged**, and every PR above it
  must be rebased.
- **They need extra tools** (Graphite, ghstack, `git rebase --update-refs`),
  which six people would have to learn just before a deadline.

Merging in dependency order gives the same result with plain GitHub.

**One case where a small stack is fine:** your own follow-up work that depends
on your own unmerged PR. Branch from your feature branch, open the PR against
it, and retarget it to `develop` after the parent merges.

---

## Everyday rules

1. **Start new work from fresh `develop`:** run `git fetch origin`, then
   `git switch -c feature/<ID>-<name> origin/develop`.
2. **Branch names:**
   - `feature/<AREA>-<ID>-<name>` for features
   - `fix/<area>-<name>` for fixes
   - `integ/<consumer>-<provider>` for integration PRs
   - `hotfix/<name>` for release fixes
3. **Commit messages** use Conventional Commits:
   `feat(hotels): …`, `fix(auth): …`, `test(flights): …`, `docs: …`, `chore: …`.
4. **Stay inside your own module.** Only touch shared files (`app.module.ts`,
   `package.json`, configs) as much as your feature needs.
5. **Prefer small PRs.** Big refactors of shared files need a heads-up in the
   group chat first.
6. **Never push to `develop` or `main` directly.**
7. **Never force-push a branch someone else works on.** On your own branch,
   use `git push --force-with-lease`, never `--force`.
8. **Pull `develop` into your branch often**, at least after every merge
   announcement.
9. **Never commit secrets, `.env` files or real database URLs.**
10. **If you're unsure, ask in the group chat before merging or force-pushing.**
    Git can recover most mistakes (`git reflog`), but asking is quicker.

---

## Rules for coding agents

These rules apply to every AI coding agent working in this repository, whatever
the tool or operating system, alongside `AGENTS.md` (agents that read
`CLAUDE.md` or another instructions file are pointed to `AGENTS.md`).

- **Never** merge PRs, push to `develop` or `main`, force-push, retarget PRs,
  or delete branches unless the user explicitly asks you to in this session.
- Before merging `develop` into a branch, check that the working tree is clean
  and tell the user which commits are coming in:

  ```shell
  git log --oneline HEAD..origin/develop
  ```

- Resolve conflicts using the rules in
  [Resolving conflicts in shared files](#resolving-conflicts-in-shared-files).
  Never resolve a whole file with `--ours` or `--theirs`. Never hand-edit
  `package-lock.json`; regenerate it.
- After resolving, run the [verification gate](#verification-gate) and report
  the actual command output. Don't claim a check passed without running it.
- Don't change another member's module to make your branch build. Report the
  defect (file, line, error, suggested fix) to the user for the owner. A local
  workaround must be a separate commit titled `LOCAL-ONLY: …` that is never
  pushed.
- Before using another module's service, read its current exported types and
  the coordination docs listed in `AGENTS.md`. Don't redefine a contract on
  your own.
- Never run `test:e2e` (the old `AppModule` suite) against shared or ambient
  Atlas, and never write credentials into files.
- For trial merges, use a throwaway worktree in a folder next to the
  repository (a relative path, so it works on every platform), and remove it
  afterwards:

  ```shell
  git worktree add --detach ../trial-merge origin/develop
  # ... experiment inside ../trial-merge ...
  git worktree remove --force ../trial-merge
  ```

- Use commands that work in the user's shell. Run one command per step rather
  than chaining with `&&` or `;`, and use Git commands (`git grep`,
  `git diff --check`) instead of platform-specific tools like `grep` or
  `findstr` when checking files.
- Don't change line endings, file modes or formatting of files you aren't
  otherwise editing.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `Cannot find module '../auth/...'` (or `hotels`, `flights`, `media`) | A branch you depend on isn't on `develop` yet. Wait for it in the [merge order](#merge-order); don't copy its code |
| `TS1272 … must be imported with 'import type'` | Change the type-only import to `import type { X } from '…'` |
| `Nest can't resolve dependencies of X` | The provider's module doesn't export the service, or your module doesn't import that module. Ask the owner to add the export |
| Lockfile conflicts, or `npm ci` fails | Run `git checkout origin/develop -- backend/package-lock.json`, then `npm install` in `backend/`, then commit |
| Every line of a file shows as changed | Line endings were converted. See [line endings](#works-on-any-platform), then restore the file with `git checkout -- <file>` and redo your edit |
| `git switch` isn't recognized | Your Git is older than 2.23. Update Git, or use `git checkout` instead |
| Jest says `Cannot use import statement outside a module` | Run tests through the npm scripts (they pass `--experimental-vm-modules`), not bare `jest` |
| A merge went wrong and you haven't pushed | `git merge --abort` while it's in progress, or `git reset --hard ORIG_HEAD` right after |
| You lost commits | `git reflog`, find the commit ID, then `git branch recovered <sha>` |
| Your PR shows commits that aren't yours | The base is wrong. Retarget the PR to `develop` |
| You pushed a secret | Tell the team leader right away and rotate the secret. Deleting the commit isn't enough |

---

## Merge tracker

Live progress is in [issue #6](https://github.com/ahmedhazem77/SW-Project-1-Travel-Platform/issues/6);
tick items there, not here. This is the template the issue was created from.

```markdown
### Preparation
- [x] MERGING.md on develop
- [ ] PR #3 (BLG), #4 (ACC), #5 (PAY) retargeted to develop
- [ ] ITN PR opened
- [ ] Branch protection on develop and main

### Feature merges (in order)
- [ ] 1. ACC (Member 1): import type, IdentityService export, cookie-parser fixed
- [ ] 2. BLG (Member 6)
- [ ] 3. FLT (Member 2)
- [ ] 4. HTL (Member 3)
- [ ] 5. PAY (Member 4): spec mock typings fixed
- [ ] 6. ITN (Member 5): local guard / AuthUser fixed

### Integration PRs
- [ ] integ/hotels-auth
- [ ] integ/hotels-reference
- [ ] integ/hotels-reviews
- [ ] integ/hotels-payments (payments + notifications)
- [ ] integ/hotels-media
- [ ] integ/flights-auth / integ/flights-payments
- [ ] integ/blog-auth
- [ ] integ/itineraries-auth

### Release
- [ ] Full gate green on develop
- [ ] Swagger smoke test
- [ ] develop → main release PR merged
- [ ] Tag milestone-1 pushed
```
