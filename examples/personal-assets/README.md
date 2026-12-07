<!-- [2026-12-03 08:20 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — first-app slice of the OpenSilk DX/AX Foundation spec: one request → mockup → approval → running app → one iteration -->
# personal-assets: one request → mockup → approval → running app

[Tiếng Việt](README.vi.md)

This sample walks the first-app path end to end on OpenSilk: **one request, one clickable mockup, one approval, one app running on PostgreSQL, then a change without losing data.**

- The request is [request.md](request.md): one sentence.
- What was understood, assumed and left open is in [scope.json](scope.json).
- The whole server side of the app is [module.mjs](module.mjs): one `defineEntity` and one `defineScreen`.
- The tables are [migrations/](migrations/): `9101` (first version) and `9102` (the follow-up change, additive).
- The approvals (who approved what, with a hash of what they saw) are in [approval.json](approval.json).
- The measured timings and test results are in [EVIDENCE.md](EVIDENCE.md).

## Try it

Prerequisites: Node ≥ 22.12, pnpm 9, PostgreSQL 16 (Docker is fine). From the repository root:

<!-- [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — .env + doctor first; the same commands work in PowerShell, bash and zsh; step-by-step guides in docs/guides/ -->
Step by step: [First app](../../docs/guides/FIRST-APP.md) · [First module](../../docs/guides/FIRST-MODULE.md) · [First template](../../docs/guides/FIRST-TEMPLATE.md) · [Troubleshooting](../../docs/guides/TROUBLESHOOTING.md). In VS Code the same commands are under *Terminal › Run Task…*.

```bash
pnpm install --frozen-lockfile
pnpm run build
cp examples/personal-assets/.env.example examples/personal-assets/.env    # set DATABASE_URL in it (a *_dev database)

# 0. Check the setup: every problem comes with the command that fixes it (exit 0 = OK, 1 = something to fix; --json for tools)
node examples/personal-assets/run.mjs doctor

# 1. Mockup: clickable, fake data, no database needed
node examples/personal-assets/run.mjs preview            # → http://127.0.0.1:8140/

# 2. Look at it, then approve it (a person's decision: the tool never approves on its own)
node examples/personal-assets/run.mjs approve --by "<your name>"

# 3. Running app on the development database (created if missing); add --watch to restart on save
node examples/personal-assets/run.mjs dev --create-db    # → http://127.0.0.1:8141/
```

No PostgreSQL yet: `docker run -d --name pa-pg -e POSTGRES_PASSWORD=dev -p 127.0.0.1:55600:5432 postgres:16-alpine` matches the `.env.example` default. A variable already set in your shell wins over `.env`.

`run.mjs status` shows what the mockup contains and whether it is approved. Approval covers what the app declares (fields, screens, filters, actions, scope), not presentation the core adds later, such as a new export format.

## What each stage is, and is not

| Stage | What you get | What it does not prove |
|---|---|---|
| **Mockup** (`preview`) | The real screens (the same web-shell renderer and the same screen metadata as the app), with search, filters, form validation and detail. Data comes from [fixtures.json](fixtures.json) and stays in memory. A yellow banner says MOCKUP. | No database, no permission check, no isolation between workspaces, nothing is saved. Export and notes are disabled. |
| **Running demo** (`dev`) | PostgreSQL, the core's REST actions, row-level security per workspace (under a non-superuser role), idempotent writes, activity log, exact totals summed in the database. A green banner says the app is a dev demo. | Not production: the login is one dev key printed into a page served only on 127.0.0.1. Backup, deployment and upgrade rehearsal are not covered. |

`dev` refuses to start when:

- the mockup has never been approved;
- the mockup changed after the last approval (it prints what changed: fields, filters, scope revision);
- the database name has no `_dev`, `_demo` or `_test` in it;
- `NODE_ENV=production`.

It reports *not ready* if the session could bypass row-level security.

## The follow-up change (iteration)

Request 2 was *"Thêm ngày hết hạn bảo hành và bộ lọc tài sản sắp hết bảo hành"* ("add a warranty end date and a filter for assets whose warranty ends soon"). The change touched only:

- `module.mjs`: one optional `warranty_until` date field, plus a filter on it;
- `migrations/9102_…sql`: `ADD COLUMN … NULL`, with no backfill and no rewrite;
- `cards.mjs`: a dashboard card listing assets whose warranty ends within 30 days;
- `scope.json`: revision 2.

The mockup changed, so `dev` refused to start until the change was approved again. After approval, the restart applied `9102`, and the existing assets, the totals and the earlier tests all stayed the same.

<!-- [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — drop-in modules section -->
## Drop-in modules (P1)

A module is a folder in `modules/<key>/` with three things:

- `bizcity.module.json`, the manifest (`bizcity_module@1`);
- `module.mjs`, which exports `default (sdk) => defineModule({ … })` and imports nothing from the core, so the folder works wherever it is dropped;
- `migrations/NNNN_*.sql`, its tables in its own schema `mod_<key>`.

The sample is [modules/insurance](modules/insurance/) ("Bảo hiểm tài sản").

```bash
node examples/personal-assets/run.mjs modules discover                       # read-only: manifest + files, never imports module code
node examples/personal-assets/run.mjs modules install insurance --dry-run    # plan: install / upgrade, migrations, actions, code hash
node examples/personal-assets/run.mjs modules install insurance --by "<name>"  # writes one entry in modules.lock.json
node examples/personal-assets/run.mjs dev                                    # restart: hash re-checked, module installed, routes + screens appear
node examples/personal-assets/run.mjs modules disable insurance --note "<reason>"   # on the running app; enable works the same way
```

**What each step guarantees:**

| Step | Guarantee |
|---|---|
| `discover` | Rejects these without running any code: a bad or missing manifest, a key or id that doesn't match the format, a key already owned by another module, a downgrade, an action or permission colliding with the app, a missing or out-of-range dependency, a dependency cycle, a folder outside `modules/`, symlinks, a bundled `node_modules`, an install script (`preinstall`, `install`, `postinstall`, `prepare`), a missing `module.mjs`, a badly named migration. Destructive SQL (DROP, TRUNCATE, DELETE without WHERE, column type change) is flagged for review. |
| `install` | Needs `--by`. It only writes the lock entry: who, when, version and the hash of the code that was reviewed. |
| Start | Loads only locked modules, and only if the code hash still matches. Changed code is skipped with the reason and the app keeps running. The core's `installModules` applies migrations into `mod_<key>` as `mod_<key>_owner`, and refuses a table without tenant_id + RLS + FORCE + a policy. Records go into `module_registry` with history; a second start installs nothing again. |
| Running | The module's SQL runs as `mod_<key>_rw`; the app role cannot touch its tables directly. Workspaces stay isolated by RLS. |
| Disable / enable | Per workspace. While disabled, REST, MCP and in-process calls get `MODULE_DISABLED`, and the menu and screens hide the module. The data stays. |
| Upgrade | A higher version with an additive migration upgrades in place and keeps every row. A downgrade is refused. |

Core compatibility (`requires.core`) is checked when `defineModule` loads the code after install. The standard has no core range in the manifest, so discovery cannot see it. Capabilities are not checked: open-silk has no capability table yet.

Core changes this needed, all in the PR:

- disabling a module gates it in `runAction` and in `core.meta.*`;
- `defineEntity({ storage: { table, module } })` runs SQL as the module role;
- the module role is granted to `SITE_APP_PARENT_ROLE` and `DB_SET_ROLE` instead of a hard-coded `ketoan_app`;
- `inspectModuleDir` in `@bizcity/module-sdk`.

## Tests

```bash
TEST_DATABASE_URL=postgres://octest:octest@127.0.0.1:55499/postgres node --test --test-concurrency=1 "examples/personal-assets/test/*.test.mjs"
node examples/personal-assets/test/browser-check.mjs http://127.0.0.1:8141/ --out ./shots   # real headless Edge / Chrome; SKIP if none
```

The suite is also part of `pnpm test`.

| Proposed id | Test |
|---|---|
| DX-AT-01 | The mockup is built with no database, writes stay in memory, and validation uses the entity's own schema. |
| DX-AT-02 | `approve` requires `--by`; `dev` refuses when nothing is approved, when the mockup changed, with a non-dev database name, and under `NODE_ENV=production`. |
| DX-AT-03 | Readiness reports database, schema and RLS as `pass` over HTTP, and the screens come from the declarations. |
| DX-AT-04 | Create, update, archive and restore persist. The total is exact and leaves archived assets out. The same idempotency key twice writes one row. A second start does not re-seed. Decimal prices are refused. |
| DX-AT-05 | Another workspace sees no rows and gets a total of 0. Direct ids from it return 404. A read-only user gets 403 on writes and their screen metadata has no write buttons. Requests with no key or a wrong key get 401. |
| DX-AT-07 | Revision-1 data survives the revision-2 migration value for value; the new field starts empty; the filter works; the old rules hold. |
| browser | In a real browser: dashboard → list → search → form refuses a decimal price → form saves → detail → reload keeps the record. |
| DX-AT-10 | Module drop-in: discover, then dry-run (writes nothing), then install (needs `--by`), then restart. After that the module has screens and menu, CRUD and exact totals on `mod_insurance`, and workspace isolation; the app role has no direct access. |
| DX-AT-11 | 20 bad-folder cases are refused or flagged with a reason; discovery never imports `module.mjs`. Symlinks are tested only where the OS allows creating them. |
| DX-AT-12 | Disable gives `MODULE_DISABLED` on REST, MCP and in-process calls, and hides the menu and screens; the rest of the app works and other workspaces are unaffected. Enable brings back the same data. |
| DX-AT-13 | A second start installs nothing (one migration row, one history entry). Code changed after install is not loaded. |
| upgrade | Version 1.0.0 with data, then 1.1.0 with an additive migration: rows identical, history reads `install → upgrade`. |

The DX-AT ids come from the DX/AX Foundation spec, where they are *proposed*, not canon.

## Where this sits in OpenSilk

| Spec item | Existing home | Status here |
|---|---|---|
| P0-B request → mockup → approval → app | S007-V-2 golden path (`examples/`), web-shell renderer | done for this sample |
| P0-C feedback loop | migrations by source (`runMigrations`), additive SQL | done for one change |
| Totals in the core | `core/list.ts` already had `sums=1`; `defineEntity` now passes `field.money(…, { sum: true })` | core change, with tests |
| Generic `create / preview / dev / doctor` commands | `@bizcity/cli`, S005-ML-3 (lane R, not started) | **not done**: `run.mjs` is this sample's runner and should be absorbed by the CLI |
| Module drop-in (P1) | `bizcity_module@1`, `module-lifecycle.ts` (S005-ML-2), `module-db.ts` (ADR-0011 D4) | done for local folders, proof §5.4 items 2–5 |
| Template drop-in (P1) | none yet | **not started** |
| Same module framework on a second app (§5.4 item 6) | — | **not done** |
| Deploy, backup, upgrade rehearsal (P3) | `tools/dien-tap/`, open-setup | **not covered** |
