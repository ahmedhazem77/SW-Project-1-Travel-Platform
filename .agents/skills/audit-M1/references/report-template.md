# Audit report template

Use this structure for the chat report and for the PR comment. Keep the PR comment to the same sections; drop the "Not judged" section from the comment if it is long.

Every claim cites `path:line` on the audited commit. A verdict without evidence is not allowed.

## Verdicts

| Verdict | Meaning |
| --- | --- |
| Met | Every clause of the requirement text is implemented and enforced on the backend, with evidence. |
| Partial | Some clauses are missing or wrong. Name each missing clause. |
| Missing | No implementation. |
| Blocked | The member's own code is complete, but it waits on another member's module **that is not merged yet**, through a stand-in that **fails closed** (rejects or returns 503). Name the provider and the integration branch. Not a defect of the audited member. |
| Unwired | The member's code is complete and the provider **is already on `develop`**, but the binding (the member's integration branch) is missing, so the endpoint can't run on the audited ref. Count it separately and raise **one** High defect for the missing binding; don't mark every row Partial. |
| Frontend (M2) | The clause is UI-only (redirects, dialogs, inline display, loading states). Judge only the backend part, if any. |
| Not owned | Another member owns the row or clause. Say who; don't judge it. |

A stand-in that **fails open** (allows, returns `true`/`false`/empty success, or skips a check when the dependency is missing) is a defect, never Blocked. If another member wrote it, it still goes in the Defects table, with that member in the Owner column.

When the workbook doesn't define a term (e.g. when a booking stops being "upcoming"), say so in the Gap column and label your reading as an interpretation, not a requirement.

## Severity

| Severity | Use for |
| --- | --- |
| Critical | Security or money: auth bypass, missing ownership/role check, fail-open stand-in, booking confirmed without verified payment, overselling inventory, secret committed. |
| High | Mandatory requirement Missing or a clause broken in a way a grader sees through Swagger. Gate failure caused by the audited code. |
| Medium | Partial clause with a narrow impact, wrong default (e.g. page size), missing Swagger docs on an endpoint, AGENTS.md rule broken without a security impact. |
| Low | Naming, docs, traceability (requirement IDs, AI_PROMPTS.txt), style. |

## Layout

```markdown
## Milestone 1 audit: Member <n> (<area>)

Audited: `<ref>` @ `<short sha>` · Modules: `<dirs>` · Sources: workbook (<date of copy>), project description PDF
Result: <x> Met · <y> Partial · <z> Missing · <u> Unwired · <b> Blocked · <f> Frontend-only, of <total> owned mandatory rows

### Defects
| # | Severity | Owner | Requirement | Where | Problem | Fix |
| --- | --- | --- | --- | --- | --- | --- |
Owner is the member who must fix it (usually the audited member; a stub's author when it's theirs).

### Mandatory requirements
| ID | Verdict | Evidence | Gap |
| --- | --- | --- | --- |

### Shared requirements (this member's part only)
| ID | This member's part | Verdict | Evidence |
| --- | --- | --- | --- |

### Endpoints (project description §8)
| Method | Path | Req | Implemented at | Swagger | Notes |
| --- | --- | --- | --- | --- | --- |
Extra endpoints the member added: list them (fine if justified and documented).

### Gates
| Check | Command | Result |
| --- | --- | --- |
Paste the real counts (e.g. "49 passed, 2 suites failed"). Say which failures come from other members' code, with the file. If the cause is unclear, run the same command on the base ref (`origin/develop` without the member's change) and report whether it fails there too.

### Repository rules and workflow
Branch name, PR base, Conventional Commits, requirement IDs in PR/commits, AI_PROMPTS.txt entry, no secrets or `.env`, AGENTS.md cross-module rules. One line each: OK or the problem with evidence.

### Bonus (optional)
| ID | Complexity | Status | Note |
| --- | --- | --- | --- |
Use this sentence as written: "Bonus items are optional and must not replace mandatory work. The workbook doesn't say what they're worth; its only sizing is Complexity (Low/Medium/High)." Don't write that they earn no marks: the documents don't say either way.

### Blocked on other members
| Requirement | Waiting on | Integration branch | Stand-in behaviour |
| --- | --- | --- | --- |

### Not judged
Frontend-only clauses and rows owned by others, one line each.
```
