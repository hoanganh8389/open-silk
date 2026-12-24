# ADR-0024 — Workspace Framework v1: seat, desk, work, closing, coverage

<!-- [2026-12-21 08:35 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) -->

<!-- [2026-12-21 09:31 PM Johnny Chu - Chu Hoàng Anh] WSF-1 — owner approved ADR-0024 -->
**Status:** Accepted (2026-12-21, approved by the owner). Released in 0.9.9. Contract `opensilk_workspace@1`, core migration 0033. How to use it: [guide](../guides/WORKSPACE.md).

## Context

Apps with several stores each need the same thing: a person sits down at a role in a place, sees the work and figures of that place, hands work over, closes the day. Open Kế toán was about to build this once more inside the app. The core already had most of the parts.

Audit at `3df2524f` (`main`, version 0.9.8 plus L1-02 … L1-14):

| Part | Found in the core | Decision |
|---|---|---|
| W1 seat | role assignments with scope, hours, purpose and limit (`authz/*`, ADR-0021) | **extend**: a seat is a live assignment grouped by role and place; nothing new is stored |
| W2 scope | `allowedScope`, field masking, permission version | **extend**: add "cannot tell" as an answer of its own, one seat per write, reads over several seats |
| W3 desk | Web Shell, Views, `defineMessages` | **add** desk templates; reuse the shell |
| W4 work | `entity_tasks` given to a seat, escalation (ADR-0022), history | **extend** with claim and handover |
| W5 check and close | idempotency, evidence, outbox | **add** duties, check runs and decisions |
| W6 coverage | nothing | **add** |
| Which stores, which checks, what a difference means | — | **belongs to the app** |

Three gaps were reproduced on that commit before any change:

1. With the unit tree unavailable, `allowedScope` answered the same as for a person with no right, so a failure looked like an empty list.
2. A deny rule at one branch also emptied the other branches of the same role.
3. Nothing tied a decision to one seat; rights of two seats could be combined in one write.

The workspace path closes all three. `allowedScope` itself is left as it is: correcting gaps 1 and 2 there changes what existing tenants see, so that is a separate decision for the owner.

<!-- [2026-12-21 11:17 PM Johnny Chu - Chu Hoàng Anh] L-227 — owner decision -->
**Update 2026-12-21:** the owner decided to correct `allowedScope` as well (L-227). A deny at one place now removes that place only, an unavailable unit tree raises `NOT_READY`, and "everything except some places" is refused with a pointer to `workspaceWhere`, because its result has no field for exceptions.

## Decision

1. **A seat is one role at one place**, `<role>@<type>[:<id>]`. It is computed from live assignments, never stored, so renewing an assignment keeps the same seat.
2. **Four answers about scope stay apart:** everything (explicit), some places, nothing, cannot tell. "Cannot tell" is never shown as an empty list or 0.
3. **A read may cover all live seats, a write names exactly one** (`x-bizcity-seat`). The header is looked up among the caller's own seats. It narrows rights and never grants any.
4. **Business actions opt in** with `seat: 'required' | 'optional'`. Only then does a right held at one place open the action, and a handler that does not limit itself to a place fails and is rolled back. Actions that declare nothing behave as before.
5. **A desk template never grants a permission.** Every block is authorized again when it loads. No template, or two that fit equally, is reported by name, never guessed.
6. **A duty is identified by type, place, business date, window, object and step, not by its holder.** Replacing a person never creates a second duty or loses the first.
7. **Checks run on the server, in the app's code.** A signature is tied to one check revision. Before it is written, the check runs again and a changed result refuses it.
8. **Check runs and decisions are append-only.** Data arriving after a signature adds "needs a recheck", also on the duties built on it. It never removes the signature.
9. **Coverage says "not measured"** when the list of people or duties is unknown.
10. **Off by default.** Nothing is mounted without `createServer({ workspace: true })`.

## Consequences

- No tenant's roles or rights change. A sign-in role without a scoped assignment is not a seat over the whole tenant, unless the app says so with `definePrimarySeatPolicy`.
- Migration 0033 adds three tables and eight columns on `entity_tasks` and changes no existing row. Undoing it deletes every duty, check run and signature; the evidence in `audit_logs` stays.
- A tool list for assistants (MCP) still hides tools from people whose right comes only from a seat. It stays closed until someone needs it.
- Desk templates match a tenant role by key or by code; two tenants using one code for different jobs would share a template.
- A deny rule at a place type for which the module names no column makes the read fail instead of showing too much.
- A document with two ends (a transfer) is hidden when either end is denied to the seat. An app that wants the receiver to see it regardless must read the receiver's side separately.
- A person reading labels needs no business right: `core.workspace.labels` returns the texts of modules that registered a desk, never data.

## Amendment 1: nothing left open may disappear

<!-- [2026-12-21 10:12 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024) -->

Reproduced by tests on the first version: signing with a declared difference closed the only task, so the difference had no owner and no due time; a duty nobody closed was never reported upwards; and long task lists were cut before they were filtered for the person.

11. **A remainder is work of a seat.** Before signing with `carryForward`, the signer offers what is left (`core.duty.carry`): reason, new due time, receiving seat. Someone holding that seat takes it with `core.duty.claim`. The signature is refused unless that acceptance exists for exactly this check revision, the due time is ahead and the taker still holds the seat. The owner decided on 2026-12-21 that acceptance comes first.
12. **The remainder closes on evidence.** `core.duty.settle` runs the check again and closes the task only when the codes are gone. It cannot be completed or cancelled by hand. A new offer replaces an open one while the duty is unsigned; a clean signature ends it.
13. **A duty names its way up** (`escalateRole`). It is optional so that existing declarations keep working; coverage says `NO_ESCALATION` where it is missing or empty.
14. **Lists filter first and say when they are cut** (`truncated`).

The person who signs may also be the one who takes the remainder, for a store with one lead. Consequence for apps: `check` must stop reporting a carried code once the matter is resolved, otherwise the remainder stays open.

## Amendment 2: the business day belongs to the place

<!-- [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) -->

The first version worked out "today" as UTC+7 from midnight for everyone. At 02:00 a store that closes its day at 04:00 opened the desk of the next day, and the work of its running day was already overdue and moved up.

15. **The app owns the calendar, the core does the arithmetic.** The port `WORKSPACE_CALENDAR` returns, for each place and moment, a time zone and a cut-off. The core never stores them. One set of functions gives the day of a desk, the due time of a duty and the `business_date` of a module's records (`placeDay`).
16. **A day starts at the cut-off and lasts until the next one starts**, also when clocks change (23 or 25 hours).
17. **A duty is due when its day ends**, unless `expected` gave an hour. The due time is written when the duty is created. Later calendar changes move neither a due time nor a signed day.
18. **An unknown calendar is said.** The desk opens, its blocks answer `WS-CALENDAR-UNAVAILABLE`, and a duty is created without an hour and gets it at the next sync. Naming the day in the request always works.
19. **Without the port nothing changes.** Vietnam, 00:00.

Tasks that people date by hand keep the platform's day. A region has one answer of its own, which the app chooses.

## Amendment 3: a step that needs a person names one

<!-- [2026-12-22 01:21 PM Johnny Chu - Chu Hoàng Anh] BA-C5 (ADR-0024) -->

The staff list could link one account to two people. Coverage did not see it, and a signature then stood for an account, not for a person.

20. **The HR app owns the link** between an account and a person, with its validity (owner, 2026-12-21, Q-BA-2). The core reads it through `WORKSPACE_ROSTER` and never stores it.
21. **Two people on one account stops the steps that must name a person**: sign, reopen, hand on a remainder, close a remainder (`WS-PERSON-AMBIGUOUS`). Coverage shows `PERSON_AMBIGUOUS` for each of them.
22. **Every such step writes the person into its evidence** (`notes.person`). An account not on the list (`none`), a list that cannot answer (`unknown`) or no list (`not_connected`) lets the step go on and is recorded as such. The core does not guess, and does not block on what it does not know.

## Amendment 4: the head office counts a day

<!-- [2026-12-22 08:04 PM Johnny Chu - Chu Hoàng Anh] BA-C6 (ADR-0024) -->

The head office had no number for "how many stores closed today". Counting signatures shows only what arrived, so a store that never started its day did not exist.

23. **One read, one duty type, one day: `core.workspace.day`.** It counts only the places the chosen seat can see (purpose `report`), with the rules of `day` in the `bizcity_accountability@1` standard.
24. **The denominator is the app's schedule** (`expected`). A place expected but never created counts as `unknown`. A duty that is no longer in the schedule is named in `unexpected`, is not counted, and keeps the day from green.
25. **No count without a trustworthy schedule.** If the schedule cannot answer, names a place twice, or both opens and closes it, the answer is `measured: false` with the reason, never 0. A unit tree that cannot be read gives the same answer.
26. **A place that does not have to close says why.** `expected` returns it with `off: '<reason>'`. No duty is created; the count lists it under `excluded`.

## Amendment 5: each confirmation has one code

<!-- [2026-12-22 08:42 PM Johnny Chu - Chu Hoàng Anh] BA-C7 (ADR-0024) -->

A signature said who and when, but nobody could point at it from outside: a manager could not quote it, and an auditor could not check it.

27. **The code is the evidence receipt of the write.** Each `core.duty.sign` and `core.duty.reopen` returns `meta.receipt = {evidenceId, hash, at}`, and `core.duty.get` shows the same receipt on that decision. Anyone with it checks it with `core.evidence.get`: `verify.hashValid` and `verify.linked`.
28. **The receipt holds what was confirmed.** Its notes name the decision, the revision, `inputHash` (the data hash of that check), the seat and the person (amendment 3). A reopening names its own decision, and the earlier signature keeps its code.
29. **Only what a person confirmed has a code.** A decision the system marked (`recheck`) has `receipt: null`.
30. **It is a hash in the evidence chain, not a digital signature.** Screens say "confirmation code", never "digitally signed". No key is derived from the code or from any id.

## Not decided here

Opening hours and days off, time windows inside a store day, limits on how late data may arrive, and what a difference means. The app supplies them through `expected` and `check`.
