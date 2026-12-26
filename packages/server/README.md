# @bizcity/server — Universal App Runner

<!-- [2026-12-05 05:45 PM Johnny Chu - Chu Hoàng Anh] UAR-01 — package README (English: release-facing text, Q-UAR-1) -->

**Status: experimental (UAR-01, ADR-0012 proposed).** The API may change before `0.9.0`.

`createServer` runs a business app on the released Open Silk core. Your app supplies modules and actions. The runner supplies everything else: the configuration check, the module plan, the Fastify assembly from core pieces, health and readiness, and a clean shutdown. Your repository does not copy the core and does not write its own bootstrap.

```js
import { createServer } from '@bizcity/server';
import modules from './modules.mjs';            // static list of defineModule(...) results

const server = await createServer({
  modules,
  migrations: [{ name: 'my-app', dir: new URL('./db/migrations', import.meta.url).pathname }],
  extend: (app) => { /* routes that are not actions, e.g. a signed webhook */ },
});
await server.start({ port: 4100 });
process.on('SIGTERM', () => server.close());
```

## What it does at start

1. **Config first.** `DATABASE_URL` must be set. The runner never falls back to a default database. Core configuration errors are reported as `UAR_CONFIG_MISSING`, before any database connection is opened.
2. **Module plan.** Missing modules, wrong versions or dependency cycles stop the start with `UAR_MODULE_PLAN`.
3. **Installed check.** Every module must already be installed (`module_registry`). In the `production` profile, a module that is not installed, or whose code hash changed since install, stops the start with `UAR_MODULE_NOT_INSTALLED`. In `dev`, it is skipped with a warning. The same applies when a module's code reaches outside the hashed folder (`UAR_MODULE_ESCAPE`): a symlink or junction pointing outside the module folder, a broken link, or, when you pass `root` (or set `OPENSILK_ROOT`) to the deployed artifact folder, a module or migration folder that resolves outside it. In `dev`, such a module loads with a warning. Copy files into the module folder instead of linking them.
4. **Assembly.** zod validation, request context, error handler, authentication, your actions and module actions, and the `core.meta.*` (including `core.meta.registry`) and `core.module.*` actions.
5. **Health.**
   - `GET /api/v1/system/health` is liveness. It never touches the database.
   - `GET /api/v1/system/health/ready` returns `503` until the instance is started, and also when migrations are pending, the database is unreachable, or (in `production`) the database role is privileged. The public answer carries only `pass` / `warn` / `fail` per check. `server.readiness()` gives the details.

## What it never does

- Run migrations at start. Apply them with the separate operation `migrate({ migrations })` (core + your sources, advisory lock, checksums), run with the migration role, for example from a deploy job:

  ```js
  import { migrate } from '@bizcity/server';
  await migrate({ migrations: [{ name: 'my-app', dir: './db/migrations' }] });
  ```

- Install or upgrade modules at start. Use the separate operations `installModules(modules, { by })` and `uninstallModules(modules, keys, { by })` from `@bizcity/server` (soft uninstall: data and schema stay, installing again reactivates). A full example app in its own repository: `templates/tarball-app`.
- Load code from outside the static module list.

## Observability, events and shutdown <!-- [2026-12-06 01:40 AM Johnny Chu - Chu Hoàng Anh] UAR-01b -->

Both are pulled up from open-cake and open-ketoan, which each had their own near-identical copy.

- **Observability** is on by default (`observability: false` turns it off; `{ metricsRoute: false }` drops only `/metrics`). Every response carries `X-Request-Id` (a valid one from the caller is kept). A `traceparent` from the caller continues that trace. One log line per request (`route`, `method`, `status`, `ms`, `errCode`) and `bizcity_http_*` metrics; tenant and actor ids go to the log, never to metric labels. `GET /metrics` runs the collectors your app registered, then returns Prometheus text. **If `METRICS_TOKEN` is not set, `/metrics` is open**, so keep it behind your internal network or set the token.
- **Logger.** `logger: true` uses the core logger (service, version, commit, redaction, daily error file when `LOG_DIR` is set). Pass `service` and `version` to name your app.
- **Tracing.** `initTracing` runs before Fastify is built (off when `OTEL_SDK_DISABLED=true`); `close()` flushes the last spans. `tracing: false` leaves it to you.
- **Events.** `events: true` starts the core event runtime after `listen`: the dispatcher (every second) and the clock (every minute), per site. It is off by default, so only apps that use events or the outbox turn it on.
- **Shutdown order** in `close()`: stop taking work, stop the event runtime and wait for the job in flight, close HTTP, flush spans, close the database pool.

## Background loops (`loops`, `leased`) <!-- [2026-12-06 04:20 AM Johnny Chu - Chu Hoàng Anh] UAR-01c -->

Replace your own `setInterval` workers with loops that run inside the core event runtime (it needs `events: true`):

```js
import { createServer, leased } from '@bizcity/server';

const server = await createServer({
  events: true,
  loops: [
    // already claims its rows with FOR UPDATE SKIP LOCKED: no lease needed
    { name: 'shop.retry-commands', everyMs: 15_000, run: async (onSiteError) => { await retryCommands(); } },
    // does not claim rows: two API instances would both run it, so take a lease
    { name: 'shop.reconcile-orders', everyMs: 300_000, run: leased('shop.reconcile-orders', async (onSiteError) => { await reconcileOrders(); }) },
  ],
});
```

- A loop name looks like `<module>.<name>` and is unique. `everyMs` is an integer of at least 100. Anything else stops the start with `UAR_LOOP_INVALID`, before the core is loaded.
- `leased(name, run)` takes a PostgreSQL advisory lock for the length of one tick. If another instance (another process on the same database) holds it, the tick is skipped: it never waits and never queues. The lock is released when the tick ends, also when it throws, and a crashed process drops it with its session, so there is no stale lease to clean up.
- A leased tick holds one connection of the pool until it ends (the default pool has 10). A loop that already claims rows with `FOR UPDATE SKIP LOCKED` does not need a lease.
- The lease is per database: one lease covers all sites of a multi-site install, and your loop still iterates the sites itself.
- Loops are registered in a process-wide list of the core and cannot be removed, so create the server once per process.

<!-- [2026-12-05 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-02a -->
The lock is **generated**, never written by hand. It records the core version, each module (key, version, code hash) and every migration file (source, name, checksum), plus a `sha256` digest.

```js
import { computeLock, createServer } from '@bizcity/server';
import { writeFileSync, readFileSync } from 'node:fs';

// build / review step
const lock = await computeLock({ app: { id: 'my-app', version: '1.0.0' }, modules, migrations });
writeFileSync('bizcity.lock.json', JSON.stringify(lock, null, 2));

// start
const server = await createServer({ modules, migrations, lock: JSON.parse(readFileSync('bizcity.lock.json', 'utf8')) });
```

To also lock the **shape of the app** (actions, entities, screens, permissions…), add the registry digest of an assembled server: `computeLock({ …, registry: server.status().registry })`. <!-- [2026-12-05 11:50 PM Johnny Chu - Chu Hoàng Anh] UAR-02c -->

At start the runner computes the lock again and compares (`verifyLock`, and the registry digest after assembly). If a module's code changed without a version bump, a migration file changed, a file or module was added or removed, the core version differs, or the lock was edited by hand:
- in `production`, it stops with `UAR_LOCK_DRIFT`;
- in `dev`, it starts and readiness shows `lock: warn`.

## Instance states

`CREATED → STARTING → READY ⇄ DEGRADED → DRAINING → STOPPED`, plus `START_FAILED`. The transition rule is the pure function `decideInstance`. `server.status()` reports the state, the modules and the last checks.

## App readiness checks and module actions <!-- [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V1 / V2 -->

Found while running open-ketoan through the runner (open-ketoan PHASE-045 B3): an app that already had its own health route and its own `core.module.*` actions could not start, because the names collided.

- **`readinessChecks`** lets the app add its own checks to the core readiness instead of declaring a second `/api/v1/system/health/ready`:

  ```js
  const server = await createServer({
    readinessChecks: [
      { name: 'ketoan.ledger-trigger', run: async () => ({ ok: await ledgerTriggerExists() }) },
      { name: 'ketoan.mail', level: 'warn', timeoutMs: 1000, run: pingMail },
    ],
  });
  ```

  Each result lands in `checks['app:<name>']`. A `fail` check (the default) that is not ok makes readiness answer 503; a `warn` check only moves the instance to DEGRADED. A check that throws or runs past `timeoutMs` (default 3000) counts as not ok. A name must be lowercase and unique; anything else stops the start with `UAR_READINESS_INVALID`, before the core is loaded. The public answer still shows only the check codes, not the detail.
- **`moduleActions: false`** stops the runner from mounting the core module-screen actions (`core.module.list / enable / disable`). Use it when the app keeps its own actions with the same ids and its own policy (for example, modules that can never be turned off). Default: `true`.
- **`repairActions: false`** stops the runner from mounting the safe-repair actions (`core.repair.list / plan / apply`, ADR-0015). Default: `true`.
- **`inspectorActions: false`** <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-26 --> stops the runner from mounting the read actions of the Inspector (`core.inspect.traces / trace / caches / links / pack`, permission `devtools:read`; with `INSPECTOR` off they answer `enabled: false`). The write action `core.inspect.sample` is never mounted. Use it when the app still registers routes on the same paths itself (for example open-cake's old `mountCoreReads`). Default: `true`.
- **CORS** <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-05B V4 -->: register `@fastify/cors` in `extend` as usual. The core auth hook runs first but lets a CORS preflight through (`OPTIONS` with `Access-Control-Request-Method` on the catch-all route), so the preflight reaches your CORS plugin. Your own `OPTIONS` routes still require authentication.

## Files on disk (`DATA_DIR`) <!-- [2026-12-26 02:00 PM Johnny Chu - Chu Hoàng Anh] VTP — tài liệu cho app ngoài (LANES §6 chủ → R · T, 2026-12-07) -->

Some core features write files, not only database rows. They all go under `DATA_DIR`, which defaults to `./data`, resolved from the process's working directory:

| Folder | Written by |
|---|---|
| `nhat-ky/` | run logs, append-only JSONL per stream, tenant and month (`core/run-log.ts`) |
| `attachments/` | document attachments; the database keeps metadata and sha256 (`core/documents.ts`) |
| `bang-chung/` | daily evidence seals per tenant (`core/evidence-export.ts`) |

- Add `data/` to the app's `.gitignore`.
- In production, set `DATA_DIR` to an absolute path that survives deploys and container restarts, and back it up together with the database. Losing it loses attachments and seals that the database points to.
- With several processes or hosts, they must share the same `DATA_DIR`, or attachments written by one are missing on another.

## Limits of this version

- One app per process. `close()` closes the core database pool of the process.
- The lock does not yet include package integrity (next step). Process signals (SIGINT / SIGTERM) are still yours: call `server.close()` from your handler. Event jobs (`defineJob`, `defineSchedule`) run on their own through `events: true`; app loops go through `loops`.
- Workers, CLI (`bizcity` / `opensilk`) and the test kit come in later steps. See `docs/uar/40-KE-HOACH-PHASE-LANE.md`.
