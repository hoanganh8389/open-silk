# Workspace app: seats, desks and day closing on the released core

<!-- [2026-12-21 08:35 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) -->

A small app with two stores and three warehouses. It lives in its own repository, installs the core from release files and copies no core code. Use it to see what you declare yourself and what the core supplies. The guide is [WORKSPACE.md](https://github.com/hoanganh8389/open-silk/blob/main/docs/guides/WORKSPACE.md).

**Needs a core release after v0.9.8.** `package.json` names v0.9.8, the current release, which does not contain the workspace yet. Until the next release, pack the core locally as the guide describes.

```
modules/store/module.mjs   three desks, one data source, three duties, three actions (imports only @bizcity/module-sdk)
wiring.mjs                 what only the app knows: permissions, unit tree, staff list
main.mjs                   createServer({ workspace: true })
ops.mjs                    migrate, install modules
migrations/                the app's own tables, from 0100
test/workspace.test.mjs    acceptance over HTTP: seats, scope, handover, closing, coverage
test/ui.test.mjs           the web shell against the same server
```

## Run it

```bash
pnpm install
export DATABASE_URL=postgres://owner:pass@localhost:5432/myapp JWT_SECRET=<at least 16 random characters> NODE_ENV=production
node ops.mjs migrate
node ops.mjs install
node main.mjs            # prints READY; GET /api/v1/workspace answers 401 until someone signs in
```

## Check it

```bash
npx bizcity-workspace check modules.mjs wiring.mjs
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/postgres node --test
```

Without `TEST_DATABASE_URL` the tests are skipped and say so. A skipped test is not a pass.

## Make it yours

1. Replace `modules/store` with your module; keep importing only `@bizcity/module-sdk`.
2. In `wiring.mjs`, read your own unit tree. Let a read error through: an empty tree would look like "no store".
3. Keep `test/workspace.test.mjs` and change the data. It checks the mistakes that cost most: another store's total, a second signature, a signature on changed data.
