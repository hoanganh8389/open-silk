# Upgrading from 0.7.x to 0.8.0

<!-- [2026-12-10 08:06 PM Johnny Chu - Chu Hoàng Anh] DK-080 D10 — ghi chú nâng cấp 0.7 → 0.8: mọi phá vỡ kèm cách sửa (chủ 2026-12-10 "d4 và d10") -->

This page lists every change in 0.8 that can break an app built on 0.7.x, with the fix. It covers 0.8.0-beta.1 up to the final 0.8.0; [CHANGELOG.md](../CHANGELOG.md) has the full detail. Check this page against `node tools/api-surface.mjs --check` before each release: every breaking change that tool reports must have a line here.

## Checklist

1. Declare `fastify`, `kysely`, `zod` and `pg` in your app (§1).
2. Move to `zod` 4 and `kysely` 0.28 (§2).
3. Remove imports of the accounting transition code (§3).
4. Read the behaviour changes (§4) and run your migrations on a fresh database and on a copy of production (§5).

## 1. Shared libraries are peer dependencies (0.8.0)

`fastify`, `kysely`, `zod` and `pg` are now **peerDependencies** of the core packages. Your app installs one copy and the core uses it. Before, the core shipped its own copies; an app that pinned another version ended up with two copies, and types or `instanceof` checks failed across the boundary (`ZodError`, Fastify instances, Kysely builders).

| Package | Peer dependencies |
|---|---|
| `@bizcity/platform` | `fastify` ^5.12.8, `kysely` ^0.28.20, `pg` ^8.13.1, `zod` ^4.6.7 |
| `@bizcity/server` | `fastify` ^5.12.8, `kysely` ^0.28.20 |
| `@bizcity/catalog` | `kysely` ^0.28.20, `zod` ^4.6.7 |
| `@bizcity/module-sdk` | `kysely` ^0.28.20, `zod` ^4.6.7 |
| `@bizcity/contracts` | `zod` ^4.6.7 |

`@bizcity/cli` and `@bizcity/testing` are tools that run outside your app process; they keep their own dependencies.

**What to do:** add the four libraries to the `dependencies` of the package that runs the API (for example `apps/api/package.json`), at versions inside the ranges above. npm 7+ and pnpm 8+ install missing peers on their own, but declaring them yourself keeps one copy and makes upgrades explicit. A version outside the range is an install error with npm (`ERESOLVE`) and a warning with pnpm; fix the version, do not force it.

## 2. Dependency versions (0.8.0-beta.1)

- `zod` 3.25 → **4.6.7**, `fastify-type-provider-zod` 4 → **7.0.0**. `@bizcity/contracts` exports zod schemas, so the app must move to zod 4 at the same time. Typical edits: `z.record(X)` → `z.record(z.string(), X)`; `z.AnyZodObject` → `z.ZodObject`; `ZodError.errors` → `.issues`.
- `kysely` 0.27 → **0.28.20** (security fixes). The core does not use the affected APIs; most apps need no code change.

## 3. Accounting transition code removed (0.8.0-beta.3 … beta.7)

The core no longer contains accounting code. An app that still imports any of these must keep its own copy (open-ketoan keeps them in `@ketoan/legacy`, `@ketoan/contracts`, `@ketoan/ledger-port`).

| Removed | Released in | Replace with |
|---|---|---|
| `@bizcity/platform/ketoan-legacy/*` (`installKetoanLegacy`, `ketoanMasterdata`, `ketoanSettingImpact`, `SYSTEM_ROLES`, `KETOAN_PERMISSIONS`, accounting table types, `resolveInstallation`, `okti_` keys, voucher signing, catalog warnings) | beta.3 | your own package |
| `masterdata/{catalog-ensure, default-warehouse, partner.repository}`, `documents/signature.routes`, `core/catalog-warn` | beta.3 | your own package |
| package `@bizcity/accounting-contracts` | beta.3 | your own package |
| `ctx.ledger.{query, submit, cancel, get, allocateDebt}`; types `LedgerQuery*`, `ledgerQuerySchema`, `IngestResult`, `LedgerReader`, `LedgerSubmitter`, `LedgerCancelGate`, `LedgerDocStatus` | beta.5 | `providePort(definePort(<name>), …)` in the app, `ctx.port(KEY)` in modules |
| `@bizcity/platform/core/authz-ketoan-legacy` (`ketoanAuthzPreset`), `@bizcity/platform/db/migrate-ketoan-legacy` (`ketoanLegacyHooks`, `CORE_COVERED_BY_KETOAN`) | beta.6 | `registerRoles` / `registerModulePermissions` / `registerApiScopes`; `registerMigrationDefaults({ hooks })` |
| `registerLedgerReader`, `registerLedgerSubmitter`, `registerLedgerCancelGate` | beta.7 | `providePort(LEDGER, …)` |

Before 0.7.x, `ROLES` / `Role` / `ROLE_LABELS` and `SCREENS` already left `@bizcity/contracts` (0.7.1).

## 4. Behaviour changes

| Change | Since | What to check |
|---|---|---|
| A module that is turned off for a unit answers `MODULE_DISABLED` (REST, MCP, in-process) and its screens leave `core.meta.menu` / `core.meta.screens` | beta.1 | callers that relied on disabled modules still answering |
| `ensureRuntimeRole` grants data rights once (marker in `pg_default_acl`); rights an app revoked stay revoked | beta.9 | apps that relied on rights being re-granted on every migrate |
| `restoreSite` refuses when the database has newer data than the backup (`SiteRestoreNewerDataError`, `SITE_RESTORE_FAILED`); pass `discardNewer: true` to roll back anyway | beta.8 | restore scripts |
| `GET /api/v1/system/health` and `/health/ready` answer in the BIZCITY-API-v1 envelope (`{ ok, data }`, not ready = 503 `NOT_READY`) | beta.13 | monitors and load balancers that parse the old body |
| OpenTelemetry SDK packages are optional dependencies; without them tracing turns off (`tracingSdkMissing()`) | beta.13 | installs with `--omit=optional` that expect traces |

## 5. Core migrations

0.8 adds core migrations **0016 – 0025**; each one only adds tables, columns or indexes:
0016 owner transfer invitations · 0017 personal preferences · 0018 change log · 0019 change-log indexes · 0020 import jobs · 0021 user sessions (seven `users` columns) · 0022 one-time codes without functions · 0023 indexes for 16 foreign keys · 0024 help cards and print profiles · 0025 Item Serial (`item_serials`, `item_serial_lines`).

**Apps that cover core migrations with their own** (migration hooks with `coveredBy` / `runLast`, like open-ketoan): a core migration may use objects that core `0001` creates. If your app replaces `0001`, mark each new core file as "run last" in your hooks, or it runs before your migration that creates those objects (0.8.0-beta.15: `0025` failed with `function bizcity_tenant_visible(bigint) does not exist`; L-203).

**Check before you upgrade:** from an open-silk checkout, run your app's real migrations on the candidate packages and a fresh database:

```bash
TEST_DATABASE_URL=postgres://… pnpm run kiem-migration-app -- --app ../your-app --ref HEAD --tgz <folder with the .tgz files>
```

Then run them once more on a copy of production before switching.
