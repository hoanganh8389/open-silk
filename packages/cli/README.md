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

**The doctor changes nothing.**

Each check returns `pass`, `warn`, `fail` or `skip`, with a message and a remedy. Exit codes: `0` no failure (warnings allowed) · `1` at least one failure (`--json`: `error.code` = `CLI_DOCTOR_FAILED`, the full report in `error.details`) · `2` usage error.

**Failure ledger.** If the ledger can't be read, or there is no open-silk checkout (`--core` or `OPENSILK_CORE_DIR`), the `ledger` check is a `warn`, never a `pass`.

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
