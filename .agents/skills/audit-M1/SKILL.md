---
name: audit-M1
description: Use when auditing Milestone 1 backend work in the SP1 travel-platform repository against the official requirements workbook and project description, for your own modules, another member's, a branch or PR, specific requirement IDs, or the whole team, and before opening, finalizing or asking to merge a PR, including "is my PR complete", "what am I missing" or "check member N".
---

# Audit Milestone 1 work

## Overview

Judge every clause of every requirement the member owns, with `path:line` evidence from the audited commit. The workbook (`references/requirements.md`) is authoritative; the project description (`references/project-description.md`) adds endpoint tables and platform rules. Milestone 1 is the backend only: UI clauses are Milestone 2.

Audit and fix are separate. Report first. Change code only when the person asking owns the modules and says so.

## 1. Resolve the target

| Asked for | Target |
| --- | --- |
| "my work", nothing specific | The member running this, detected below |
| Member number, name or GitHub handle | That member's row in the AGENTS.md ownership table |
| Branch or PR number | Its head commit; owner from the modules it touches |
| Requirement IDs | Those rows only, whoever owns them |
| "team", "everyone" | All six members (see Whole team) |

Detect "me" from, in order: `gh api user --jq .login`, then `git config user.name` / `user.email`, then the current branch. Match each against the GitHub and Branch columns of the AGENTS.md ownership table. If they agree, state the result and continue. If they disagree or none match, ask. **Never map members from commit authors**: authors use personal names and teammates commit to each other's branches.

## 2. Pick the code to audit

- Open PR: its head (`gh pr view <n> --json headRefName,headRefOid,baseRefName,state`).
- Merged work: `origin/develop`. Unmerged branch: `origin/<branch>`.
- `git fetch origin`, then audit in a throwaway worktree: `git worktree add --detach ../audit-m<n> <ref>`. Remove it at the end. Never edit, commit or check out in the user's working tree for an audit.
- Open PR: in the worktree, also run `git merge --no-edit origin/develop`. If it conflicts, report a High defect listing the files. Don't resolve conflicts in source files (that's the author's job): run `git merge --abort` and audit the PR head as is. Exception: if only `package.json`/`package-lock.json` conflict, you may keep both sides' dependencies to run the gates; say so in the report. If clean, audit and gate the merged result, as MERGING.md requires.
- Record the short SHA; every citation refers to it.
- The member's modules are the `backend/src/<dir>` folders in AGENTS.md. Read the member's notes document listed there.

## 3. Scope the requirements

- Rows: every `### ID` in `references/requirements.md` whose **Owner** names the member (`M<n>`). Shared rows (several owners): judge only the part named for this member.
- Endpoints: every row in the project description §8 tables whose Owner names the member. Paths may differ slightly if RESTful and documented; say so when they do.
- Bonus rows: check them, report them separately.
- Cross-cutting rows apply to everyone: GEN-02 (field-level validation messages), GEN-04 (empty lists are 200), GEN-05 (pagination, page size 10), GEN-13 (backend enforces all validation, rules and authorisation), PAY-04 (one platform currency, integer minor units), plus GEN-06, GEN-08 and GEN-11 where the member's code is involved.

## 4. Static review

For each row, split the requirement text into clauses (every "shall", limit, state, role and number) and find the code that enforces each one on the backend. A DTO field, a Swagger description or a test name is not enforcement.

Also check, and report as defects with evidence:

- **Stand-ins for other members' modules.** Fails closed (reject, 503) and the provider isn't merged = Blocked. Fails closed but the provider is already on `develop` = Unwired, plus one High defect for the member's missing binding. Fails open (returns `true`, `false`, empty success, skips a check) = Critical defect, whoever wrote it.
- **Who owns a defect:** the owner of the file that must change. A missing binding belongs to the consumer whose dependency module needs it (the author of the `integ/<consumer>-<provider>` branch in MERGING.md). A change to a shared file belongs to the member whose feature needs it.
- **AGENTS.md cross-module rules:** reading or writing another module's collections, copied business logic, HTTP calls to `localhost`, weakened guards, test doubles under `src/`, circular imports.
- **Security:** auth guard and role check on every non-public endpoint, ownership on private data, moderator limited to the assigned provider, suspended or deactivated accounts rejected.
- **Swagger:** every endpoint documented (summary, auth, request and response types, error responses), requirement ID in the summary.
- **Workflow:** branch name, PR base `develop`, Conventional Commits, requirement IDs in PR and commits, AI_PROMPTS.txt entry for the member, no `.env` or secrets.

## 5. Run the gates

In the throwaway worktree, from `backend/`, run the verification gate in `docs/MERGING.md`: install, build, lint, unit tests, the member's own suites, and suites of modules already on `develop`.

- In-memory MongoDB only. Run with `MONGODB_URI` unset or pointing at localhost. **Never** run tests against Atlas or whatever URI the shell has.
- If `mongodb-memory-server` cannot get a binary, ask the user for a local one (`MONGOMS_SYSTEM_BINARY`, `MONGOMS_VERSION`) instead of skipping the suite.
- Start-up: run `npm run start:prod` against a local MongoDB with placeholder values for required keys. A crash on a missing key that `.env.example` doesn't list is a defect.
- Record real counts. Attribute every failure to the file that causes it; failures in other members' code are reported, not blamed on the audited member.

## 6. Report

Use `references/report-template.md` and its verdict and severity definitions: defects first, then requirement verdicts, endpoints, gates, workflow, bonus, blocked items. For bonus items, use the template's sentence; never invent or deny marks.

## 7. Post to GitHub

Show the comment draft and ask before posting. Then `gh pr comment <n> --body-file <file>`. If the PR is merged, the comment is the full report with one opening line asking for a follow-up `fix/...` or `integ/...` PR into `develop`. Auditing someone else: post on their PR and mention them. No PR exists: give the report in chat only and say so. Never approve, request changes, merge, close or retarget.

## 8. Offer fixes

Ask whether to fix. Fix only modules the asking member owns, on their branch, following AGENTS.md. For anything in another member's module, draft a comment or issue for the owner with file, line, problem and suggested fix.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Posting the report as soon as it's written ("they said post it") | Being asked to post is not approval of this draft. Show it, then post after a yes. |
| Skipping bonus rows because they are optional | List them in the Bonus table with status and Complexity. |
| Ticking a row with ✅ and no citation | Verdict per clause, `path:line` for each. |
| Judging requirements but not the §8 endpoint list | Walk every owned endpoint row, including Swagger docs. |
| Treating every stub in another module as "fails closed" | Read it. `return false` for "has upcoming bookings" lets the action through: fail open, Critical, owned by whoever wrote the stub, listed under the shared row. |
| Building adapters, trial ports or fixes during the audit | Audit only. Record what integration is needed and who does it; offer fixes in step 8. |
| Running only the member's own suite | Run the full MERGING.md gate, including suites already on `develop`. |
| Skipping workflow checks | Branch, PR base, commits, requirement IDs, AI_PROMPTS.txt and secrets are part of the deliverable (PDF §10, §11, §13.1). |
| Auditing a merged PR's old branch | Merged work lives on `develop`; audit that and ask for a follow-up PR. |

## Whole team

Dispatch one subagent per member in parallel. Give each this skill's path, the member number, the ref and the worktree name `../audit-m<n>`. Each returns its report; merge them into one table of defects by member, then ask before posting each member's comment on their PR.
