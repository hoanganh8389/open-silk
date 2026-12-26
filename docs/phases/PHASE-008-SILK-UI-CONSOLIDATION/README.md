# PHASE-008 — Silk UI Consolidation — Zero Core Duplication

<!-- [2026-12-15 02:50 PM Johnny Chu - Chu Hoàng Anh] PHASE-008 SUC-00 — open the phase: scope, split with open-ketoan PHASE-047, work items, gates; capability map and baseline in 10 / 20 -->

**Status:** <!-- [2026-12-15 02:56 PM Johnny Chu - Chu Hoàng Anh] PHASE-008 — chủ duyệt Q008-1…7 theo đề xuất; giao Võ Hoàng làm tiếp qua PHASE-047 --> approved by the project owner on 2026-12-15, Q008-1…7 as proposed. SUC-00 is merged. SUC-01…09 are run by **Võ Hoàng** and tracked as work items **S047-44…S047-53** in open-ketoan [PHASE-047 · 40](https://github.com/hoanganh8389/open-ketoan/blob/main/docs/phases/PHASE-047-VIEW-FRAMEWORK/40-MASTER-CHECKLIST.md) (one checklist, not two). This file stays the canonical plan; progress is ticked there.
**Lane:** R, together with open-ketoan PHASE-047 (app side).
**Priority:** P0. This phase closes View Framework and i18n consolidation before Report Framework 2.0 (P1) rolls out widely.
**Level:** K0 for this pull request (documents only).
**Principle:** OpenSilk grows. Business apps get thinner. Less Rebuilding · Less Rewriting · Less Rediscovery.

| File | One line |
|---|---|
| [10-CAPABILITY-MAP](10-CAPABILITY-MAP.md) | behaviour-level parity of each shared UI capability: open-ketoan vs pinned Silk 0.8.2, with file:line, verdict and gaps |
| [20-BASELINE](20-BASELINE.md) | measured numbers at fixed commits (adoption, duplication proxy, i18n debt, lint, CI) and the commands that rerun them |
| [30-SUC-06B-SHELL-SEAMS](30-SUC-06B-SHELL-SEAMS.md) | SUC-06b: the seams Silk `TabWorkspace` / `WindowDock` need so the app can drop its own copy; proposed, owner questions Q06b-1…3 <!-- [2026-12-26 03:30 PM Johnny Chu - Chu Hoàng Anh] SUC-06b --> |

## 1. Outcome and non-goals

One generic UI implementation, many business applications. open-ketoan is the first real consumer and the source of proven behaviour. It must not grow into a second general-purpose UI framework. Anything extracted from an app reaches other apps through released OpenSilk packages.

| Layer | Owns | Never owns |
|---|---|---|
| OpenSilk (`@bizcity/web-shell`) | rendering, grid model, list actions, filter and scope primitives, dialogs, locale-aware inputs, document presentation, view contracts, accessibility, interaction state, theme | accounting rules, Vietnamese accounting terms, ledger, posting |
| open-ketoan | business rules, document types, ledger and posting, domain fields, Vietnam terminology, screens, policies, permitted commands, datasets, domain renderers | a generic grid, toolbar, dialog or input that Silk already provides |
| bizcity-platform | standards, conformance policy, Lint, i18n and code-quality measurement, Evidence Ledger schema | product code |

- **Thin adapters are allowed:** type or prop translation, business columns, permission and command mapping, compatibility facades (`@ketoan/ui-kit`). They never reimplement behaviour Silk already supports. App components with a real domain reason stay in the app.
- **Not in this phase:** a new UI runtime, design system, package or dependency without Core Admission; a redesign for its own sake; copying legacy files wholesale; removing anything before parity is proven; schema changes; any change to stock, tax, costing, ledger or permission semantics. Report Framework 2.0 (metrics, dimensions, pushdown, chart, pivot, kanban, dashboard) is P1–P5 and out of scope.
- **Rules applied, not reinvented:** `R-CORE-7`, `R-CORE-8`, `R-CORE-10`, `R-PLAT-1…6`, Core Admission, `bizcity_core_first@1`, `bizcity_code_quality@1`, `bizcity_list@1`, `bizcity_i18n@1`, `bizcity_lint@1`, View Framework ([docs/ui/VIEW-FRAMEWORK.md](../../ui/VIEW-FRAMEWORK.md)), Failure Ledger, Evidence Ledger.

## 2. Split with open-ketoan PHASE-047

[PHASE-047](https://github.com/hoanganh8389/open-ketoan/tree/main/docs/phases/PHASE-047-VIEW-FRAMEWORK) already exists and is very active (42 work items, most merged on 2026-12-14/15). Under D047-1, Võ Hoàng holds full authority over the View Framework scope inside open-ketoan. PHASE-008 does not override that authority or duplicate its work.

| Question | PHASE-047 (open-ketoan) | PHASE-008 (open-silk) |
|---|---|---|
| What it is | app-side consistency: every screen uses the shared app frame (`@/components/khung`, MH11 layout), no raw tables, no hand-built dialogs, i18n on screens | framework ownership: each generic behaviour has exactly one implementation, in Silk, proven by parity tests, released, then consumed |
| Unit of work | a screen or a module | a capability (GRID, LIST, FILTER, DIALOG, LOCALE, DOC, SHELL, REPORT) |
| Where code lands | `apps/web`, `modules/*/web`, `packages/ui-kit` | `packages/web-shell`, docs, release; consumer PRs in open-ketoan / open-cake |
| Gates it owns | SC-UI-4 (no raw table / dialog), SC-UI-5 (no new i18n debt), MH11 layout guard | parity vectors per capability, release gate, cross-app proof, Framework Adoption score |
| Feeds the other | sends VFER requests to Silk (VFER-001…013 so far) | answers VFER, extracts proven behaviour, tells PHASE-047 when a facade can drop its own implementation |

PHASE-047 has made the app's screens consistent. It did this by routing them through the **app's** frame (`@/components/khung` → `@/components/DataGrid`), and that frame is still a separate copy of what Silk ships ([10 §1](10-CAPABILITY-MAP.md)). PHASE-008 picks up from there. With the screens now funnelled through a handful of app frame files, swapping what those files sit on is a small, reviewable change. Screens do not need to be touched one by one.

**Not a third plan.** Silk already took in the app's grid, form, filter, picker, nav and dock kits on 2026-12-08 ([CHUAN-HOA-GIAO-DIEN-OPEN-KETOAN](../../ui/CHUAN-HOA-GIAO-DIEN-OPEN-KETOAN.md), Q-UI-1…5 decided). The app's switch-over to them is open-ketoan PHASE-046 S046-9 rounds 9b…9g. Silk unblocked those rounds in 0.8.0-beta.18, but they have not run, and the app copies kept growing in the meantime. So SUC-01…06 **are** those rounds, run with parity tests and the gaps in [10 §10](10-CAPABILITY-MAP.md) closed:

| Slice | Round |
|---|---|
| SUC-01 | 9c |
| SUC-02 / SUC-03 | 9e |
| SUC-04 | 9d |
| SUC-06 | 9b, 9f, 9g |

Each consumer PR names both IDs.

**Hand-off rule.** A capability moves from "app frame implements it" to "app frame adapts Silk" only in a consumer PR that the PHASE-047 owner reviews. PHASE-008 never edits open-ketoan screens directly.

## 3. Work items

Order: SUC-00 → SUC-01…06 in small slices → candidate package → parity and consumer pilot → release → consumer PR → delete the old path → repeat. SUC-08 starts right after the baseline. Every slice follows **Audit → Reuse / Extend → Test → Release → Consumer migration → Remove duplication**.

| ID | Deliverable | Depends on | Acceptance | Status |
|---|---|---|---|---|
| SUC-00 | scope, capability inventory with call sites, baseline, parity vectors per capability, split with PHASE-047 | — | every in-scope generic candidate has evidence and a decision; no guess marked PASS | ☑ #725 |
| SUC-01 | GRID: close the gaps in [10 §1](10-CAPABILITY-MAP.md), then `@/components/DataGrid` becomes an adapter over `@bizcity/web-shell/data-grid` | 00 | representative master-data, inventory, voucher and report grids pass parity; export reconciles row for row; no regression on the pinned fixture | ☐ S047-45 |
| SUC-02 | LIST: toolbar, selection, row / bulk actions via `list-actions` | 00, with 01 | MH11 interactions equal; permission and stale-selection tests; app selection code removed where parity is proven | ☐ S047-46 |
| SUC-03 | FILTER and SCOPE: filter bar, period, branch / warehouse via `filter-kit` / `scope-selector` | 00, with 01 / 02 | apply / cancel / reset / restore; scope never widens on its own; tenant-deny tests | ☐ S047-47 |
| SUC-04 | DIALOG and LOCALE inputs; close i18n regressions in the shared frame | 00 | vi / en switch at runtime; number and date parsing vectors; dirty-confirm and focus tests; no new UI text outside approved exceptions | ☐ S047-48 |
| SUC-05 | DOCUMENT UI and `LineGrid` | 01–04 as needed | one purchase / sale / voucher pilot with totals, posting and permissions unchanged; view and edit modes; row validation; keyboard | ☐ S047-49 |
| SUC-06 | SHELL: `@ketoan/ui-kit` and `uiKitHost` become thin adapters | 01–05 | modules keep their public imports; generic code lives in Silk; reusable views run without accounting dependencies; the tab workspace and window dock part is SUC-06b ([30](30-SUC-06B-SHELL-SEAMS.md)) | ☐ S047-50 |
| SUC-07 | staged consumer migration; cross-app proof in open-cake | each released slice | open-ketoan pins the released tarball; open-cake reuses ≥ 1 extracted capability; rollback tried on a copy / test database | ☐ S047-51 |
| SUC-08 | Framework Adoption measurement and anti-regression in OpenSilk Lint, on the existing Evidence Ledger | after 00; runs alongside | rule proposed in bizcity-platform (R-LINT-9), shadow first, fixtures for false positives, baseline with no new debt | ☐ S047-52 |
| SUC-09 | remove proven duplicates, full regression, release, close-out | 01–08 | the gates in §5 | ☐ S047-53 |

**First slices, in order** (from the gaps in [10](10-CAPABILITY-MAP.md)):
0. SUC-08a = S047-44 (shadow, warning only): the drift guard that DOT-3E §4 asked for and never got. A change to an app file that Silk already copied gets flagged, with a pointer to the Silk piece. This stops the gap from widening while slices run.
1. SUC-01a: Silk `DataGrid` gains the few behaviours the app grid has and Silk lacks (export title / footer label options, the height-fit fix, an empty-state slot), each with a test. Release as a patch.
2. SUC-01b: open-ketoan consumer PR. `@/components/DataGrid` renders Silk's grid with `storagePrefix="ketoan.grid."` (users keep their saved widths), `onExport` → `luuExcel`, and a CSS alias layer. Its 122 importers do not change.
3. SUC-04a: the locale inputs, where VFER-013 is already on Silk main.

Owners (decided 2026-12-15, Q008-4):
- **Võ Hoàng (PHASE-047, D047-1 hand-off v2 covers `open-silk/packages/web-shell`):** runs SUC-01…09 end to end — Silk slices, consumer PRs, parity tests — and claims each slice in the CLAIMS of the repo it touches.
- **Core maintainer (lane R):** reviews Silk PRs, cuts releases.
- **bizcity-platform maintainer:** the Lint rule and the scoreboard schema.

Other contributors keep shipping business work on the published APIs and file a VFER when they hit a gap. Nobody writes a second generic control.

## 4. Behaviour contract

Before each migration, capture inputs, outputs and interaction traces for the same fixture, before and after. Use pure-model unit tests, browser interaction tests (`packages/web-shell/test/chup/*`, headless Edge; no Edge ⇒ SKIP, never PASS), app integration tests, and accounting oracles. Behaviour stays the same unless a change is written down and approved. A UX change is never smuggled in as a refactor.

| Scenario | Minimum evidence |
|---|---|
| Grid | column choice, search / sort / group, totals per scope (page / filtered / selected), export rows and values equal to before, timing on a large fixture |
| Tenant and permission | cross-tenant deny, branch / warehouse isolation, server-side authorisation, destructive commands, read-only mode |
| Form / document | create / edit / view, dirty confirm, keyboard, no double submit, row validation, conflict, attachments, document id / version and workflow transitions unchanged |
| Financial trust | same fixture before and after: trial balance, journal rows, AR / AP, stock quantities, FIFO cost, taxes; exact decimals; no extra ledger events |
| Language | vi / en switch, catalogue keys, dates and numbers per locale, stored values unchanged |
| Accessibility | keyboard, focus, labels, resize, desktop / mobile; surfaces not tested are listed as not tested |
| Performance | fixed dataset, machine, browser and database; cold / warm median and p95, peak memory; budget agreed before the migration |
| Compatibility | old public imports, install of the current release, lockfile, migration on an empty and a copied database, rollback, open-cake smoke |

Commands: `pnpm test`, `node ../bizcity-platform/tools/standard-check.mjs --repo .`, `pnpm run ma-tran -- --ketoan ../open-ketoan --cake ../open-cake`, the web-shell browser checks in [VIEW-FRAMEWORK](../../ui/VIEW-FRAMEWORK.md#check), and the app's conformance checks. Record runs with `npx bizcity-evidence run` (`@bizcity/testing`). Each run is tagged `LOCAL_ONLY`, `CI_VERIFIED`, `SKIP`, `FAIL` or `UNKNOWN`. GitHub Actions currently fails with no step executed ([20 §5](20-BASELINE.md)), so `CI_VERIFIED` is not available today. A pre-push hook on one PR is not a full regression.

## 5. Definition of done

- [ ] SUC-00 approved; every work item claimed in [CLAIMS](../CLAIMS.md); no overlap with PHASE-047.
- [ ] Each in-scope generic behaviour has exactly one implementation, in Silk where admitted. Domain logic and approved gaps are written down.
- [ ] Parity tests and real user flows pass, including MH11 and the financial-trust oracles. No unapproved visual or behaviour change.
- [ ] The stable public API stays compatible, or the migration and deprecation are approved. There are no duplicate package versions, and no app imports private core internals.
- [ ] vi / en, accessibility, scope and server-auth gates pass. There is no new debt. Old debt in scope is cleared or approved and reported. A phase that keeps an exception does not claim literally zero duplication.
- [ ] The full core and consumer test matrix ran on the release candidate, with commit, lockfile, run ids, counts and environment. SKIP or UNKNOWN blocks a full-pass claim. If CI is unavailable, that is recorded, and an owner-approved equivalent is required before release.
- [ ] The release artefact is verified (version, checksums, notes, compatibility). The app pins it. Upgrade and rollback were tried. No production data was touched for testing.
- [ ] App duplicates are removed only after migration is verified. The scoreboard is recomputed on the final commits. One more app demonstrably reuses at least one extracted capability.
- [ ] CHANGELOG, View Framework docs, capability index, release notes and Evidence Ledger are linked. New Silk dev docs are in English; consumer guidance stays Vietnamese in open-ketoan.

No release version or date is promised before admission, tests and owner approval. Deployment work for 21/12 stays independent. If an extraction is unsafe, keep a documented compatibility path, or defer the release or migration. Doing that does not count as zero duplication.

## 6. Owner questions

| ID | Question | Proposal | Decided |
|---|---|---|---|
| Q008-1 | Is the split in §2 right: PHASE-047 owns screens and app-side gates, PHASE-008 owns capabilities in Silk, and consumer PRs are reviewed by the PHASE-047 owner? | yes | ✅ 2026-12-15 as proposed |
| Q008-2 | Should the app grid move by swapping the internals of `@/components/DataGrid` (122 importers unchanged), not by editing screens? | yes | ✅ 2026-12-15 as proposed |
| Q008-3 | Release cadence for extracted capabilities: a patch (0.8.x) per slice, or bundled? | a patch per slice that a consumer PR is waiting for | ✅ 2026-12-15 as proposed |
| Q008-4 | Who owns SUC-01…09 (names for CLAIMS)? | core maintainer for Silk changes; PHASE-047 owner for consumer PRs | ✅ 2026-12-15 as proposed |
| Q008-5 | On open-ketoan `main`, SC-UI-5 shows 1 447 new i18n findings over the debt ledger ([20 §3](20-BASELINE.md)). Who restores the gate: re-baseline with review, or fix forward? It is not this phase's change, but SUC-04 depends on a trustworthy baseline. | PHASE-047 owner decides; PHASE-008 does not touch the app ledger | ✅ 2026-12-15 as proposed |
| Q008-6 | Date input in `en`: keep dd/mm for every locale (as today in both app and Silk), or follow the locale? | keep dd/mm until a user asks; write it down in VIEW-FRAMEWORK | ✅ 2026-12-15 as proposed |
| Q008-7 | Two behaviour changes are already live and undocumented: `hoiXacNhan(nguyHiem)` no longer cancels on Esc and no longer confirms on Enter (S047-30), and `Modal` closes on Esc even when the form is dirty. Write the first down as accepted, and fix the second in SUC-04? | yes | ✅ 2026-12-15 as proposed |

## 7. Next phases (out of scope)

These run on a stable common UI baseline, not on a second accounting framework:
- P1: Report Framework 2.0 (metric registry, dimensions, report contract, query pushdown, report UI, evidence).
- P2: chart and pivot.
- P3: kanban.
- P4: dashboard.
- P5: dashboard builder and AI.

An urgent business need can go ahead under the A / B / C workflow with registered debt, without claiming PHASE-008 is closed.
