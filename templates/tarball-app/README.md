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

Add a module by creating `modules/<key>/`, adding one import line in `modules.mjs`, and running `node ops.mjs install` again.

Test: `node --test templates/tarball-app/test/tarball.test.mjs`. It packs the current core, installs this app outside the repository with `pnpm install --offline`, and runs every step above on an empty Postgres database.
