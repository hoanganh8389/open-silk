<!-- [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — First App guide: from a clean clone to a running app, then one change -->
# First app: one request to a running app

**For:** developers new to OpenSilk.

**You get:** a working personal-assets app on PostgreSQL, built from one sentence. It runs locally, opens in your browser, and saves real data. Then you change it once without losing data.

**Time:** about 10 minutes on a warm machine. The measured runs are in [EVIDENCE.md](../../examples/personal-assets/EVIDENCE.md).

The sample lives in [examples/personal-assets](../../examples/personal-assets/README.md). Every command below runs from the repository root, in any terminal: PowerShell, bash or zsh. In VS Code the same commands are under *Terminal › Run Task…* (`personal-assets: …`).

## 1. Install and check

```bash
pnpm install --frozen-lockfile
pnpm run build
cp examples/personal-assets/.env.example examples/personal-assets/.env   # then set DATABASE_URL in it
node examples/personal-assets/run.mjs doctor
```

`doctor` checks the following and prints the exact fix for anything wrong:

- Node and pnpm versions;
- installed dependencies and a stale build;
- `DATABASE_URL` and whether PostgreSQL is reachable;
- the app role, pending migrations and approval state;
- modules, ports, and the browser used for automated checks.

It changes nothing. Exit code 0 means no failure (warnings allowed); 1 means at least one failure. With `--json` it prints one JSON object.

No PostgreSQL yet? `docker run -d --name pa-pg -e POSTGRES_PASSWORD=dev -p 127.0.0.1:55600:5432 postgres:16-alpine` matches the `.env.example` default.

## 2. The request and the mockup

The request is one sentence: [request.md](../../examples/personal-assets/request.md). What was understood, assumed and left open is recorded in [scope.json](../../examples/personal-assets/scope.json).

```bash
node examples/personal-assets/run.mjs preview      # http://127.0.0.1:8140/
```

The mockup is clickable: dashboard, list, search, filters, form with validation, detail. It is drawn by the same renderer from the same declarations as the real app, with fake data held in memory. A yellow banner says MOCKUP. It needs no database.

## 3. Approve, then run the real app

```bash
node examples/personal-assets/run.mjs approve --by "<your name>"
node examples/personal-assets/run.mjs dev --create-db       # http://127.0.0.1:8141/
```

`approve` records who approved what, in [approval.json](../../examples/personal-assets/approval.json). `dev` refuses to start until the current mockup is approved.

`dev` then sets up a real app:

- it creates the development database if it is missing;
- it applies the migrations;
- it creates a demo workspace with sample data, and runs under a role that cannot bypass row-level security.

Then it prints the URL. A green banner says DEMO (dev), not production.

**Restart on save:** `dev --watch`, or the VS Code task *personal-assets: app (dev, restart on save)*. Each restart re-checks the approval, applies new additive migrations and keeps your data; it took about 4 s in our run.

## 4. Change it once

Example: a warranty end date, plus an "expiring soon" card.

- Add a field in [module.mjs](../../examples/personal-assets/module.mjs).
- Add a new migration file (never edit an applied one).
- Bump `revision` in `scope.json`.
- Run `preview` again and approve again: `dev` shows what changed and refuses until you do.
- Restart.

Old rows keep every value, and the new column starts empty. See the follow-up section of the sample README.

## 5. Prove it

```bash
node --test --test-concurrency=1 "examples/personal-assets/test/*.test.mjs"   # needs TEST_DATABASE_URL for the database tests
node examples/personal-assets/test/browser-check.mjs http://127.0.0.1:8141/   # real headless Edge / Chrome
```

A skipped test is not a passed test.

Next: [First module](FIRST-MODULE.md) · [First template](FIRST-TEMPLATE.md) (start a new app from a local template). If something breaks, see [Troubleshooting](TROUBLESHOOTING.md).
