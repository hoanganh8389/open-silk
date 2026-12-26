# Tarball app: an Open Silk app in its own repository

<!-- [2026-12-07 12:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-01 — reference app for the Universal App Runner (English: release-facing, Q-UAR-1) -->

This is the smallest app that runs on the **released** Open Silk core. The repository holds a manifest and modules, nothing else. The core comes from release tarballs listed in `package.json`. No core files are copied in, no checkout of open-silk is needed, and there is no Fastify setup to write.

```
package.json          @bizcity/server + @bizcity/module-sdk (release tarballs)
main.mjs              createServer(...) and start: the whole bootstrap
ops.mjs               deploy-time operations: migrate, install modules
modules.mjs           the static module list + the app's migration folder
modules/hello/        one module: bizcity.module.json + module.mjs (imports only @bizcity/module-sdk)
migrations/           the app's own SQL migrations, numbered from 0100 (the runner sorts core 00xx and app files together by name)
```

## Start a business repository from it

<!-- [2026-12-13 02:41 AM Johnny Chu - Chu Hoàng Anh] BAS-09 — one INIT path: this folder is the runtime, the starter command adds the documents -->

This folder is the runtime half. The other half is a set of documents: canon, architecture, domain model, business spec, capability map, acceptance, contributing guide. They come from one command, `opensilk.mjs starter`, run by the [`opensilk-init`](https://github.com/hoanganh8389/opensilk-agent-kit) skill. It pins its sources and never overwrites a file you already have.

1. Copy this folder into the new repository.
2. Ask your coding agent to use `opensilk-init`, or run `fetch` then `starter` from a kit yourself.
3. Write `docs/BUSINESS-SPEC.md` with one worked example in numbers, then replace `modules/hello/`.

None of this needs an account, and the app runs without the documents.

## Run it

```bash
pnpm install
export DATABASE_URL=postgres://owner:pass@localhost:5432/myapp JWT_SECRET=<at least 16 random characters> NODE_ENV=production
node ops.mjs migrate     # core + app migrations, with the migration (owner) role
node ops.mjs install     # records each module's version and code hash in module_registry
node main.mjs            # GET /api/v1/hello/ping → { ok: true, module: "hello" }
```

The runner never migrates or installs at start. In production:

- it refuses to start when a module is not installed, or its code changed since install;
- it refuses module code that reaches outside the app folder (`root`, UAR-AT-05).

`pnpm-workspace.yaml` sets `blockExoticSubdeps: false`. The core packages on a GitHub Release depend on each other by release URL, and pnpm 11 blocks URL sub-dependencies by default, so without it `pnpm install` fails with `ERR_PNPM_EXOTIC_SUBDEP`. The setting applies to this app folder only. Verify the downloaded tarballs against the release's `SHA256SUMS`, or run `node tools/kiem-ban-phat-hanh.mjs <folder>` from open-silk on a release folder.

<!-- [2026-12-26 02:00 PM Johnny Chu - Chu Hoàng Anh] VTP — tài liệu cho app ngoài (LANES §6 chủ → R · T, 2026-12-07) -->
Do not run `pnpm install --ignore-workspace` here. That flag also skips `pnpm-workspace.yaml`, so `blockExoticSubdeps: false` is not applied and the install fails with `ERR_PNPM_EXOTIC_SUBDEP` (seen with pnpm 11.17). If the app sits inside another pnpm workspace, move it out, or copy the setting into that workspace's `pnpm-workspace.yaml`.

The core writes run logs, attachments and evidence seals under `DATA_DIR` (default `./data`, relative to where you start the app). Keep it out of git: create a `.gitignore` with `node_modules/` and `data/`. In production, set `DATA_DIR` to a folder that survives deploys and is backed up.

Add a module by creating `modules/<key>/`, adding one import line in `modules.mjs`, and running `node ops.mjs install` again.

## Runtime role and idempotency

<!-- [2026-12-12 02:55 PM Johnny Chu - Chu Hoàng Anh] BAS-05 — pilot findings 9 and 10: the two role variables and the key length -->

Run the app as a database role that cannot bypass row-level security. Two variables carry the **same role name**, and both are needed:

| Variable | Read by | What it does |
|---|---|---|
| `APP_RUNTIME_ROLE` | `node ops.mjs migrate` | creates the runtime role and grants it what the app needs |
| `DB_SET_ROLE` | `node main.mjs` | switches each database connection to that role |

```bash
APP_RUNTIME_ROLE=myapp_runtime node ops.mjs migrate
DB_SET_ROLE=myapp_runtime node main.mjs
```

Setting only one of them leaves the app degraded or failing on the database. Without `DB_SET_ROLE` the app runs as the login role; if that role is a superuser, row-level security is bypassed.

When a write action asks for an `Idempotency-Key` header, the key must be **8 to 128 characters**. Use one key per intended operation and send the same key when you retry it.

## Optional: signed work receipts for AI agents

<!-- [2026-12-12 09:53 PM Johnny Chu - Chu Hoàng Anh] MAT-10c — optional open-agent bridge (PHASE-007 in bizcity-platform) -->

[open-agent](https://github.com/hoanganh8389/open-agent) lets the AI agent working on your app sign what it did. The app does not depend on it: nothing is added to `package.json`, nothing runs with the app, and there is no account or telemetry. It is experimental.

```bash
git clone https://github.com/hoanganh8389/open-agent ../open-agent
git -C ../open-agent checkout 51f5ed106edec4693ffc8a070454631a7a9ac7d2   # 0.1.1
node ../open-agent/bin/open-agent.mjs init      # find or create the agent of this machine
node ../open-agent/bin/open-agent.mjs doctor    # what works here, what is missing
```

To list your public repository in Bizcity Open Library, run `share on`, commit `.bizcity/open-agent.json` to the default branch and add the topic `opensilk`. If your `.gitignore` hides `.bizcity/`, `doctor` says so and shows the three lines that fix it.

## Tests

<!-- [2026-12-16 01:00 PM Johnny Chu - Chu Hoàng Anh] UIU-08 — the app's own test travels with the copy; the core's checks of this template stay in open-silk -->

`pnpm test` runs `test/`: one check with no database and no core import (each module folder has a manifest named after it and is listed in `modules.mjs`; app migrations start at 0100). Add your business tests there.

The core checks this template in the open-silk repository, not in your copy (UAR acceptance AT-01, AT-33, AT-34): it packs the current core, installs this app outside the repository with `pnpm install --offline`, and runs every step above on an empty Postgres database.

## Languages

<!-- [2026-12-14 08:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-4 — pointer -->

Declare your own text in Vietnamese and English with the core's `defineMessages`; the framework text is already there. [How, and what is not translated yet](https://github.com/hoanganh8389/open-silk/blob/main/docs/guides/I18N.md).

## Lint

<!-- [2026-12-14 11:09 PM Johnny Chu - Chu Hoàng Anh] LINT-12 -->

This app starts with [OpenSilk Lint](https://github.com/hoanganh8389/open-silk/blob/main/docs/guides/LINT.md): five rules, warnings only, no findings at the start. Keep [bizcity-platform](https://github.com/hoanganh8389/bizcity-platform) and open-silk (after `pnpm install`) next to the app, then run this before each pull request:

```bash
node ../bizcity-platform/tools/lint.mjs check --repo . --changed origin/main
```

If you copied this folder by hand, set `repo` in `bizcity.lint.json` to your repository name.
