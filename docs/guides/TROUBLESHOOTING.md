<!-- [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — Troubleshooting for the first-app / first-module samples; every row is a failure that was hit for real -->
# Troubleshooting

**For:** anyone running the samples in [First app](FIRST-APP.md) and [First module](FIRST-MODULE.md).

Start with `node examples/personal-assets/run.mjs doctor`. It checks everything below that can be checked automatically, and prints the fix. The `L-…` numbers point to [docs/LOI-DA-GAP.md](../LOI-DA-GAP.md), where the failure is analysed.

| What you see | Cause | Fix |
|---|---|---|
| `DATABASE_URL is not set` | no `.env` yet | `cp examples/personal-assets/.env.example examples/personal-assets/.env`, then edit it |
| `does not look like a development database` | the database name has no `_dev`, `_demo` or `_test` | use a development database; the tools never touch anything else |
| `PostgreSQL is not reachable at host:port (ECONNREFUSED)` | the server is not running, or the port is wrong | start it (`docker run … postgres:16-alpine`, see `.env.example`) or fix the port |
| `PostgreSQL refused the login (28P01 …)` | wrong user or password | fix them in `.env` |
| `database "…" does not exist` | first run | `run.mjs dev --create-db` |
| `dist older than src` (doctor) | sources changed (pull, branch switch) but not rebuilt; the app would run old code | `pnpm run build` |
| `the mockup has not been approved` / `changed after the last approval` | `dev` only runs what a person approved; `run.mjs status` lists what changed | `run.mjs preview`, look at it, then `run.mjs approve --by "<name>"`. A core-only change, such as a new export format, does not need re-approval (L-146). |
| `role … can bypass RLS` | `DB_SET_ROLE` points to a superuser or BYPASSRLS role | leave `DB_SET_ROLE=pa_app`; `dev` creates it without those rights |
| `port 8141 … used by another program` | something else is listening | stop it, or `run.mjs dev --port <n>` |
| Blank page, browser console shows 404 for `/web-shell/i18n-core.js` | a static whitelist without digits (L-141, fixed) | update to this branch |
| Module skipped: `code changed since install` | the module folder changed after `modules install` | review the change, then `run.mjs modules install <key> --by "<name>"` |
| Module skipped: `folder x, installed y` | a new version was dropped in | `modules install <key> --dry-run`, then `--by "<name>"` |
| Module skipped: `… chưa khai trong manifest.actions (STD-MOD-2)` | a hand-written action (`defineAction`) is missing from `actions`. Core-generated entity actions no longer need listing (L-143, `bizcity_module@1` 1.7.0-draft); if one of those is named, the entity is not passed in `entities` | add the action to `actions`, or pass the entity in `entities`, then install again |
| `MODULE_DISABLED` from a module route, MCP tool or action | the module is switched off for this workspace (by design, L-142) | `run.mjs modules enable <key> --note "<reason>"` |
| A screen says "Phân hệ … đang tắt cho workspace này" | the module is disabled; data is kept (the core reports it in `core.meta.screens` → `disabled`) | `run.mjs modules enable <key> --note "<reason>"` |
| Tests print `skipped` | no `TEST_DATABASE_URL` (database tests), or no Edge / Chrome (browser check) | set it / install a browser. A skip is not a pass. |
| Vietnamese text arrives as `B?o Vi?t` when sent with `curl` from Git Bash on Windows | the command line is not UTF-8 | send a JSON body from a file or from Node, or use the browser |
