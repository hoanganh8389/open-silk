# @bizcity/cli — `bizcity` / `opensilk`

<!-- [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 (S005-ML-3, ADR-0014) — package README (English: release-facing text, Q-UAR-1) -->

**Status: experimental, S005-ML-3 waves 1–4, plus `module check` and `repair` (ADR-0015).** Commands may change before `0.9.0`. <!-- [2026-12-07 10:46 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 4 -->

The CLI runs the **same operations** as the HTTP API and MCP:

- Remote commands call the core action over HTTP. MCP uses the same action (`expose.mcp`).
- Deploy commands call the functions of the `@bizcity/server` your app has installed. No second copy of the core is involved.

## Against a running app — no SSH, no database access

```bash
export BIZCITY_SERVER=https://erp.example.com
export BIZCITY_API_KEY=kt_…        # read scopes (x-api-key)
bizcity status --json               # GET /api/v1/system/health/ready
bizcity module list --json          # action core.module.list    — GET  /api/v1/modules

export BIZCITY_TOKEN=…              # operator session (Authorization: Bearer) — required to enable / disable
bizcity module disable greet --reason "maintenance" [--dry-run]   # action core.module.disable
bizcity module enable  greet --reason "done"                      # action core.module.enable
```

These commands only need the address and a key or token. They never read `DATABASE_URL` or the app's secrets.

`--dry-run` prints the request without sending it.

### Safe repair — `bizcity repair` (ADR-0015)

<!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-23 (ADR-0015) — bizcity repair -->

```bash
export BIZCITY_TOKEN=…              # operator session with conformance:run
bizcity repair list --json                                  # action core.repair.list  — GET  /api/v1/system/repair/recipes
bizcity repair plan MODULES_CACHE_FRESH [--recipe <id>] --out plan.json   # action core.repair.plan  — dry run, changes nothing
bizcity repair apply plan.json                              # action core.repair.apply — applies the signed plan, then rechecks
```

- `plan` runs the check and returns a **signed** plan: what it will change (`mutates`), the check used to recheck, and an expiry (15 minutes). It changes nothing. The tenant comes from your session, never from the request body.
- `apply` takes the plan file (or `-` for stdin). The server checks the signature, the expiry, the recipe version and your permission. It reruns the check, applies the fix once, then reruns the check on its own (`VERIFIED` / `FAILED`). It never retries.
- Only **F1** recipes (derived data such as caches) can be applied. F2 / F3 plans show what would change, and `apply` returns `BLOCKED`. F4 recipes cannot be declared.
- If the plan was changed after it was made, the result is `BLOCKED`. If the fault is already gone, the result is `STALE`. A plan made for another tenant is rejected with `FORBIDDEN`. If another app instance is applying a fix for the same check and tenant (a database lock), the result is `BLOCKED`.
- Every `plan` and `apply` writes an audit evidence row (hash chain) holding the result and the app instance that ran it.
- Exit code `1` (`CLI_OPERATION_FAILED`, the result in `details`) when `plan` is not `PLAN_CREATED` / `NOTHING_TO_FIX`, or `apply` is not `VERIFIED`.

An app can turn these actions off with `createServer({ repairActions: false })`.

## Deploy time — in the app folder, with the migration role

```bash
export DATABASE_URL=postgres://owner@db/app     # migration role, never the runtime role
bizcity migrate plan --json                     # migrations not applied yet (core + app)
bizcity migrate apply [--dry-run]               # advisory lock + checksums; APP_RUNTIME_ROLE creates the runtime role (ADR-0013)
bizcity module install [--dry-run] [--by deploy] [--policy production]
bizcity module uninstall <key…> [--dry-run]     # soft uninstall: data and schema stay
```

The CLI reads modules from `./modules.mjs`, or from the file named in `package.json` `"bizcity.modules"`. That file exports `{ modules, migrations }`, the same shape as `templates/tarball-app`.

- `module install --dry-run` makes the same decision as a real install for each module (`install` / `reinstall` / `upgrade` / `unchanged`). It runs no migrations or hooks and writes no registry rows.
- `module uninstall --dry-run` reports what would be uninstalled, and what is blocked, without writing anything.

## Versions

<!-- [2026-12-07 06:45 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) -->

```bash
bizcity --version        # bizcity 0.8.0-beta.10 · core 0.8.0-beta.10 · node v22.x
bizcity version --json   # { ok, command: "version", data: { cli, core, node } }
```

`core` is the `@bizcity/server` version installed in the app (found from the current folder upwards, or `--app`); `null` when there is none.

## Output and exit codes

`--json` prints one line in the API's own shape:

```json
{ "ok": true, "command": "module list", "data": { "action": "core.module.list", "modules": [ … ] } }
{ "ok": false, "command": "module disable", "error": { "code": "…", "message": "…", "remedy": "…", "details": { "status": 403 } } }
```

When the server rejects a request, the error keeps the **server's own code** and HTTP status. It is the same error a REST or MCP caller gets.

The CLI adds its own codes only for errors it raises itself:

| Code | Meaning |
|---|---|
| `CLI_USAGE` | the command was used wrongly |
| `CLI_SERVER_UNREACHABLE` | the server could not be reached |
| `CLI_BAD_RESPONSE` | the server's reply was not JSON |
| `CLI_NOT_READY` | the app reports it is not ready |
| `CLI_APP_NOT_FOUND` | no app found in the folder |
| `CLI_OPERATION_FAILED` | a deploy operation reported errors (the full report is in `details`) |
| `CLI_CONFIG_INVALID` | an environment variable is invalid |

Exit codes: `0` ok · `1` the operation failed · `2` usage error.

## Check an app before running it — `bizcity doctor`

```bash
bizcity doctor [--json] [--core <open-silk checkout>]
```

It runs these checks, in order:
- `node`: Node.js version.
- `core`: `@bizcity/server` is installed for the app.
- `env`: `DATABASE_URL` is set and valid.
- `app`: the app's modules load.
- `db`: PostgreSQL is reachable.
- `role`: the runtime role (`DB_SET_ROLE` / `APP_RUNTIME_ROLE`) exists and cannot bypass row-level security.
- `migrations`: no migrations are pending, and no applied file was changed.
- `modules`: modules are installed and their code is unchanged. This check uses `installModules({ dryRun })`.
- `ledger`: the open-silk failure ledger has no blocked lesson for the risky operations.

Then come the app's own checks.

**The doctor changes nothing** in the app or the database.

Each check returns `pass`, `warn`, `fail` or `skip`, with a message and a remedy. Exit codes: `0` no failure (warnings allowed) · `1` at least one failure (`--json`: `error.code` = `CLI_DOCTOR_FAILED`, the full report in `error.details`) · `2` usage error.

**Failure ledger.** If the ledger can't be read, or there is no open-silk checkout (`--core` or `OPENSILK_CORE_DIR`), the `ledger` check is a `warn`, never a `pass`.

<!-- [2026-12-26 12:30 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR -->
**Support line.** When the report is clean (no `fail`, no `warn`) and the output goes to a person's terminal, the doctor prints one extra line, once: an invitation to star open-silk or report an issue, with a plain link. It is never printed with `--json`, when stdout is not a terminal, when `CI` is set, or when `OPENSILK_NO_SUPPORT=1`. It does not change the report, the exit code or the JSON, and makes no network call. The only thing written is a "shown" mark in your user config folder (`$XDG_CONFIG_HOME`, `%APPDATA%` or `~/.config` → `opensilk/support-seen.json`), outside the app; if it can't be written, nothing breaks.

**App checks.** Add them with `package.json` `"bizcity": { "doctor": "./bizcity.doctor.mjs" }`, which exports `CHECKS: [{ id, title, run(ctx) }]`. An id that clashes with a core check is refused.

```bash
bizcity doctor --tim module enable [--limit 20] [--json]   # search the core before writing your own — same result as tools/tim-loi.mjs
```

## Build on your machine — `module new`, `dev link-core`

```bash
bizcity module new stockcount --owner @shop-team [--label "Stock count"] [--id <ns>.stockcount] [--into modules]
```

Creates `modules/<key>/`, a **drop-in** module that imports nothing from the core:

- `bizcity.module.json`: manifest `bizcity_module@1`. The id is `<package name>.<key>` unless you pass `--id`.
- `module.mjs`: `export default (sdk) => defineModule(…)` with one entity `<key>.item` on the module's own schema `mod_<key>`, and one screen. `requires.core` is the minor line of the core you have installed.
- `migrations/0001_items.sql`: a table with `tenant_id`, row level security, FORCE and a tenant policy, which the core requires of module tables.

It writes nothing outside the new folder and refuses a folder that already exists. Keys may contain `-` (`stock-count`): the entity is `stock-count.item` and the schema `mod_stock_count`. <!-- [2026-12-07 06:51 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 -->

```bash
bizcity module check stockcount        # or a folder: bizcity module check ./modules/stockcount
```

Checks a module without a database:

- **Manifest rules.** The same rules as install, using `inspectModuleDir` from your app's `@bizcity/module-sdk`: format, action and permission prefixes, clashes with your app's other modules, migration names, install scripts.
- **Loading.** It loads `module.mjs` in both shapes the core accepts. A static module is `export default { ...defineModule(…), dir }`. A drop-in module is `export default (sdk) => defineModule(…)`, called the way the dev loader calls it. The core itself refuses hand-written actions that are not declared.
- **Manifest and code.** Every declared action is defined; actions the core generates for entities count as defined. The key in the code matches the manifest. A static module without `dir` gets a warning.
- **Module list.** A module that is not in the app's module list yet gets a warning.

Any error exits 1 with `CLI_OPERATION_FAILED` and lists every error.

```bash
bizcity dev link-core ../open-silk     # run this app on your local open-silk checkout
bizcity dev link-core --undo           # back to the pinned core (pnpm install does the same)
```

Developer machine only:

- The installed `node_modules/@bizcity/*` entries that exist in the checkout become links to its `packages/*`. Edit the core, rebuild it, and the app runs the new code.
- `package.json`, the lockfile and every file git tracks stay unchanged, so CI and releases keep using the pinned tarballs.
- Refused when `CI` is set or `NODE_ENV=production`.
- The checkout must be built: `pnpm -C ../open-silk run build`.

## Start an app from a template — `template`

<!-- [2026-12-07 10:46 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 4 -->

```bash
bizcity template list                                   # templates found, and whether each fits this core
bizcity template check templates/minimal-app            # manifest, digest and core range of one template
bizcity template digest templates/minimal-app [--write] # recompute the digest (--write stores it in the manifest)
bizcity template create my-notes --template minimal-app [--to <folder>] [--param k=v …] [--dry-run]
```

These commands call the exported functions of `tools/opensilk-template.mjs` in your open-silk checkout, the same way `doctor --tim` calls `tools/tim-loi.mjs`. The rules and error codes are the tool's own (`TPL-1` to `TPL-7`):

- `create` copies the template's files into a new folder, fills `{{param}}` in the files the manifest marks for rendering, and writes a lock file naming the template and its digest. It never overwrites an existing folder (`TPL-6`). No code from the template runs.
- `--template` takes a template id from the registry roots, or a folder. `--param` can be repeated. `--by` is stored as `createdBy` in the lock file.
- `check` fails with `TPL-4` when a file no longer matches the manifest digest, and with `TPL-3` when the template's `compat.core` range does not include the checkout's core version.
- The checkout is found from `--core`, `OPENSILK_CORE_DIR`, or by walking up from the current folder. Without one the command exits 2 with `CLI_CORE_NOT_FOUND`. The checkout must be built (`module-sdk/dist`).
- Exit codes: 0 ok · 1 a template error (`TPL-*`, or `CLI_TEMPLATE_INVALID` from `list`) · 2 usage.

## Plan an upgrade — `upgrade plan` (PHASE-009, ADR-0019)

<!-- [2026-12-16 12:05 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02a -->

Read-only. Nothing is written into the app, not even `.git`.

```bash
bizcity upgrade plan                                   # inventory of this app
bizcity upgrade plan --to 0.9.0 --platform ../bizcity-platform --out ../plan.json
bizcity upgrade plan --release ./v0.9.0             # gh release download v0.9.0 -R hoanganh8389/open-silk -D ./v0.9.0
```

- **Pins:** every workspace (pnpm `packages` / package.json `workspaces`, `*` and `**` per segment, `!` excludes). Each `@bizcity/*` spec is classified: release tarball, `*` (inherits the root), `workspace:`, `catalog:`, exact, range, git, url, local. A `@bizcity/*` name that is one of the app's own workspaces is not core.
- **Six dimensions,** each with a state of ADR-0019 D5: software runtime (mixed / floating / non-immutable pins, installed ≠ declared), agent runtime (managed `bizcity:loi-truoc@1` block compared with bizcity-platform's template when `--platform` is given; without it UNKNOWN), Neuralese (guidance names `project`, `dupes`, `reconcile`), knowledge (`docs/silk` and its index), trust (Lint config, test script, hooks; checks are not run = SKIP), compatibility (pin changes to `--to`; without `--release` never above UNKNOWN; with `--release` the folder is checked like `tools/kiem-ban-phat-hanh.mjs` — broken release or missing package ⇒ BLOCKED, valid ⇒ AVAILABLE: integrity verified, publisher authenticity not yet).
- **Digest:** same inputs ⇒ same `plan digest`; the app's location does not change it, an uncommitted change does.
- **Provenance:** `--core <open-silk checkout>` (or `OPENSILK_CORE_DIR`) checks that the release's source commit is the commit of tag `v<version>` there and that it was built from a clean official tree. Without it the plan works, but apply is not allowed; a mismatch is BLOCKED.
- `--out` inside the app folder is refused (exit 2). The plan lists every reason that blocks apply; none ⇒ `apply: allowed`.

<!-- [2026-12-16 08:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02c -->

- **Release profile:** <!-- [2026-12-16 09:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01a --> from the release after 0.9.0, `release-manifest.json` carries an `inheritance` profile: the Platform tooling and AgentLess commits, the sha256 of the managed AGENTS block, and the capabilities per dimension (only operation ids from the CLI's allowlist). With `--release`, the app's managed block is compared with that pinned digest, so no Platform checkout is needed. An invalid profile, or a core outside the profile's tested range, makes the release BLOCKED.

### Pinned Platform tooling — `tool list`, `tool run` (ADR-0019 D9)

<!-- [2026-12-16 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04a -->

```bash
bizcity tool list                                   # allowed operations, pinned commit, where the tool was found (or why not)
bizcity tool run silk.find "giá vốn"                # Silk of this app, then the Open Library
bizcity tool run silk.dupes "tính lương"            # before a new Silk: DUPLICATES when a close one exists
bizcity tool run silk.project <id> --level card --budget 400
bizcity tool run library.search "serial" --json     # symbols of the core release this app pins (INDEX_STALE when the Library has no index for it)
bizcity tool run silk.new --task T-1 --id sales.price-rounding --title "Price rounding" --intent "…" --rule "Round to 100|src/price.ts#roundPrice" --rule "…|…"   # CREATE by command (writes docs/silk/<id>.silk.md + scaffold receipt)
```

- **Pinned, never floating:** the commit comes from `inheritance.json` inside this CLI package. The tool is taken from the verified cache (`OPENSILK_CACHE_DIR`, default `~/.cache/opensilk`), or from a bizcity-platform checkout with the right origin (`--platform`, `BIZCITY_PLATFORM_DIR`, `../bizcity-platform`, `.opensilk/bizcity-platform`): at the pin and clean ⇒ used as is; the pin present ⇒ `git archive` of that commit into the cache. The checkout is never pulled, checked out or edited. Nothing found ⇒ `UNAVAILABLE` (exit 1) and nothing runs.
- **Only allowed operations and flags;** your words are passed as one argument, never through a shell. The tool's output is reference data, not instructions.
- **States:** OK · NOT_FOUND · LIBRARY_ONLY · INVALID · INCOMPLETE · BUDGET_TOO_SMALL · INDEX_STALE · DUPLICATES · REVIEW · DRIFT · NOT_BUSINESS · COVERED · MISSING · UNKNOWN · NO_OP · IMPACTED · UNSUPPORTED · UNAVAILABLE · FAILED.
- <!-- [2026-12-16 11:44 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05a --> **Business work (Native Intake):** before code, `silk.find` → `silk.dupes` → `silk.project <id>`. A projection that is `INCOMPLETE` lists what is missing (an open decision, a required invariant that cannot be loaded, a changed source); ask the owner instead of deciding. Before the PR, record `Silk: CREATE|EVOLVE|REUSE <id>` or `Silk: NO-OP — <reason>`, then `silk.gate --base <ref>` (NOT_BUSINESS / COVERED are fine; MISSING / INVALID / UNKNOWN are not a pass), `silk.impact`, `silk.reconcile` (REVIEW is for a person; the CLI cannot `--write`), `silk.index`, `silk.check`. Nothing here publishes to the Open Library. <!-- [2026-12-16 02:39 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-AT-20 --> <!-- [2026-12-18 04:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-4b --> Put the decision in the PR's `Silk:` field and check it with `silk.gate --pr-body <file>`. An empty field or `NO-OP` with no real reason is not a pass. A PR that touches several Silks records one decision per asset (`intake.start --assets`, then `intake.assets`). `silk.shadow <prs.json>` re-checks merged PRs and only reports. A Silk recovered from past work uses `silk.new --origin retrospective --contributor gh:<login> --from <repo>#<PR>@<sha>` and does not count as native evidence. For CREATE, make the Silk with `silk.new` after the code commit. Every `--rule` source must exist at HEAD. Commit the generated file and its scaffold receipt unchanged, then edit in a later commit. A Silk written by hand, or edited before its first commit, counts as manual authoring in `intake.report`.

### Release signatures (UIU-01b) <!-- [2026-12-16 03:09 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b -->

From 0.9.1 on, every release folder carries `release-manifest.json.sig`, an SSH signature by the publisher (namespace `opensilk-release`). The manifest holds the sha256 and integrity of every file, so the signature covers the whole set.

- `upgrade plan --release <folder>` verifies it with `ssh-keygen -Y verify` against the key shipped in this package (`release-signers`). A missing, bad or unverifiable signature means BLOCKED; there is no override.
- Releases before 0.9.1 are unsigned and are only noted as such. 0.9.3 is the first published signed release; 0.9.1 and 0.9.2 were tagged but never published. <!-- [2026-12-16 05:01 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b -->
- Verifying needs `ssh-keygen` (OpenSSH; Git for Windows includes it).

### Apply and roll back — `upgrade apply`, `upgrade rollback`

```bash
gh release download v0.9.0 -R hoanganh8389/open-silk -D ../v0.9.0
bizcity upgrade plan --release ../v0.9.0 --core ../open-silk --out ../plan.json   # review it
bizcity upgrade apply --plan ../plan.json --release ../v0.9.0 --core ../open-silk  # same inputs as the plan
pnpm install && pnpm test                                                           # yourself; apply never installs
bizcity upgrade rollback --plan ../plan.json                                        # only if you want it undone
```

- **Only a reviewed, current plan.** Apply makes the plan again on the current tree with the same inputs and needs the same digest. A dirty tree, another HEAD, branch or app, a different `--release` / `--platform` / `--core` ⇒ `UIU_PLAN_STALE` and the parts that differ. A plan file edited by hand ⇒ `UIU_PLAN_TAMPERED`. Nothing is written in either case.
- **What it changes:** only the `@bizcity/*` pin text in `package.json` files and the pnpm catalog; every other byte stays. It does not install, stash, reset, commit, push, migrate a database or deploy.
- **Journal:** in the work tree's git folder (`bizcity-upgrade/`), written before any file. A second apply ⇒ `ALREADY_APPLIED` and no write; an interrupted apply finishes on the next run (`RESUMED`); a file edited since ⇒ `UIU_APPLY_CONCURRENT_EDIT`, never overwritten.
- **Rollback** restores only the files apply changed, and only while they still have the post-apply hash; anything else (e.g. the lockfile after your install) is listed and left alone.

## Before a core release — `release check` (S005-UC-1, PHASE-009 UIU-07a) <!-- [2026-12-16 12:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07a -->

Producer side, in an open-silk checkout. One command runs the seven pre-release steps and writes one `bizcity_conformance_report@1` (tool `release-check`, standard `bizcity_release@1`).

```bash
pnpm run build && node tools/dong-goi.mjs 0.9.3 ../rel-0.9.3                     # candidate folder, outside the repo
docker run -d --name oc-test-pg --shm-size=1g -e POSTGRES_USER=octest -e POSTGRES_PASSWORD=octest -p 127.0.0.1:55499:5432 postgres:16-alpine
TEST_DATABASE_URL=postgres://octest:octest@127.0.0.1:55499/postgres \
  bizcity release check --core . --release ../rel-0.9.3 --apps ../open-ketoan@origin/dev --out ../release-report.json
```

| Step | What runs (existing checks only) |
|---|---|
| SC-UC-1 | release folder: manifest, SHA256SUMS, SBOM, every .tgz, inheritance profile |
| SC-UC-2 | dependency graph: every `@bizcity/*` dependency points at a file of the same release |
| SC-UC-3 | `api-surface --check`, `kiem-ranh-gioi --check`, `kiem-khung`, `bizcity migrate meta --strict` |
| SC-UC-4 | migrations: empty database, three concurrent jobs, a job killed mid-file (AT-19); upgrade of an older core with data on a copy (AT-28) |
| SC-UC-5 | data invariants (dien-tap), backup verified by restore (backup-3c1), export → restore into an empty target (AT-32) |
| SC-UC-6 | each `--apps` app: its real migrations on the candidate, on a new database (`migration-app-tren-ung-vien`) |
| SC-UC-7 | ready only when 1–6 passed and the release commit, the inheritance profile and every run match the core HEAD on a clean tree |

- **Evidence:** every command runs through the Evidence Ledger; the report carries the run ids. A missing receipt, a run with skipped cases, or a step that did not run is **not** PASS. Exit 1 unless all seven passed.
- **Databases:** only `TEST_DATABASE_URL` on a local disposable server (127.0.0.1 / localhost / ::1), never the server of `DATABASE_URL`, never with `NODE_ENV=production`; child processes do not receive `DATABASE_URL`. The restore tests need a container with `pg_dump` (`TEST_PG_CONTAINER`, default `oc-test-pg`), otherwise those cases are skipped and the step is SKIP.
- **Never** tags, pushes, publishes or migrates a real instance. A database that has been migrated is recovered from a verified backup, not by a code downgrade.

## Migration versions — `migrate meta` (S005-UC-2, PHASE-009 UIU-07b) <!-- [2026-12-17 09:22 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b -->

Every migration folder has `migrations.meta.json` next to its `NNNN_name.sql` files. No database is needed.

```bash
bizcity migrate meta                                   # in open-silk: both core folders
bizcity migrate meta --dir db/migrations               # an app's own folder
bizcity migrate meta --from 0.9.2 --to 0.9.5           # which files an upgrade runs, which are irreversible
bizcity migrate meta --dir db/migrations --write --since 1.4.0   # list a new migration for the coming release
bizcity migrate meta --dir db/migrations --write --from-tags     # first time: since + sha256 from the release tags
```

| Field | Meaning |
|---|---|
| `since` | first stable release (`vX.Y.Z` tag) that ships the file; a beta pin is below its release, so a range may list a file the beta already had — the runner still skips it (`schema_migrations`) |
| `reversible` | `false` unless `down` names an undo script in a subfolder (e.g. `down/0031_x.sql`) that the runner never picks up |
| `sha256` | the file at its release (CRLF ⇒ LF, same as the runner); a released file that changed is an error — add a new file |
| `accepted_changes` | only for a deliberate change to a released file that the runner already accepts (`acceptChecksumChange`): `[{ "sha256": "<current>", "reason": "…" }]`; shown as a warning, never added by `--write` |
| `approval` | for an irreversible file not released yet (a warning without it; an error with `--strict`, which `release check` uses for the core): `{ "plan": "<file>", "approved_by": "…", "approved_at": "YYYY-MM-DD" }`; the plan says what changes, the backup and restore drill, and the way back |

The runner still decides what is applied from `schema_migrations`; this file is what a reviewer and `release check` read. A migrated database is recovered from a verified backup, never by a code downgrade.

## Closing PHASE-009 — `phase close-check` (UIU-05b) <!-- [2026-12-16 01:28 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b -->

The phase closes only when real contributor work proves Native Intake ([addendum](../../docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/55-NATIVE-CONTRIBUTOR-INTAKE.md)). In the open-silk checkout:

```bash
bizcity release check --core . --release ../rel --apps ../open-ketoan@origin/dev --out ../release-report.json
bizcity phase close-check PHASE-009 --cohort docs/…/native-intake-cohort.json --evidence .bizcity/evidence --release-report ../release-report.json
```

- **required-gates**: the release check report must be ĐẠT 7/7 and made from this core commit and inheritance profile.
- **UIU-05b**: the pinned Platform scorer (`bizcity tool run intake.gate <cohort> <ledger>`) must say PASS on the frozen cohort; its digest must match its content and the cohort.
- Anything missing, edited or mismatched ⇒ NOT ELIGIBLE (exit 1). The cohort and the ledger must be inside the checkout. Eligible means "ready for the owner's decision": the command closes, tags and publishes nothing.

### Scoreboard of a phase — `phase scoreboard` <!-- [2026-12-20 09:17 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 -->

```bash
bizcity phase scoreboard PHASE-007 [--evidence <bizcity-test ledger> | --report <vitest json>] [--write | --check] [--dir <repository>]
```

- **Score:** 40 % checklist steps + 60 % acceptance cases. A case that never ran counts as 0; the score shows 100 only when every step is done and every case passes.
- **Inputs:** the phase's `CHECKLIST.md` (or `40-MASTER-CHECKLIST.md`) and `scoreboard.json`, which only maps cases to tests or evidence files. Results come from a Vitest JSON report, or from `bizcity-test` runs at a clean commit whose evidence verifies; other runs are listed as not used, with the reason. Reading a ledger needs `@bizcity/testing` in the repository.
- **Output:** `SCOREBOARD.md` (`50-SCOREBOARD.md` next to a `40-MASTER-CHECKLIST.md`) and one line in `scoreboard-lich-su.jsonl` when a number changed. Never edit them by hand. `--check` exits 1 when the board is older than its data.
- The rule: [SCOREBOARD-PHASE.md](../../docs/phases/SCOREBOARD-PHASE.md). With `--cohort` the command prints the PHASE-009 metrics below instead.

### PHASE-009 metrics — `phase scoreboard --cohort` (UIU-09a) <!-- [2026-12-16 02:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09a -->

```bash
bizcity phase scoreboard PHASE-009 --cohort docs/…/native-intake-cohort.json --evidence .bizcity/evidence [--out scoreboard.json]
```

- **Inputs:** the same as `close-check`.
- **Output:** the README §12 and addendum §7 metrics, each with its value, its source and, when it is UNKNOWN, the reason.
- **Where the numbers come from:** intake numbers come only from a trustworthy gate result (right shape, digest matches, frozen cohort). A zero denominator is UNKNOWN, never "0 problems".
- **What it does not do:** it is a report, so it exits 0, and it closes nothing; closing is still `close-check`. It is not committed. To keep one, store it as an artifact of an Evidence Ledger run.

## App commands (ADR-0014 D3)

```json
{ "bizcity": { "cli": "./bizcity.cli.mjs" } }
```

```js
export const commands = {
  'hello say': { describe: 'echo', run: async ({ args, flags, env, app }) => ({ said: args.join(' ') }) },
};
```

An app command that would shadow a core command is refused with `CLI_USAGE`.
