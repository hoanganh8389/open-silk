# Extension app: a customer repository that only adds

<!-- [2026-12-08 10:00 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 — sample customer repository (computer-shop-extension, docs/uar/10-KIEN-TRUC.md §5); English: release-facing -->

A computer shop needs four more facts per item: CPU, RAM, SSD and whether each unit carries a serial number. Everything else about an item (code, name, unit, category, stock) already exists in the core or in the Distribution it runs on.

This repository adds those facts and nothing else:

```
package.json                      @bizcity/server + @bizcity/module-sdk (release tarballs)
main.mjs / ops.mjs / modules.mjs  start, deploy-time steps, the module list
modules/computer-specs/           bizcity.module.json + module.mjs: two actions under "computer-specs."
migrations/0100_computer_specs.sql  its own schema mod_computer_specs, row-level security on
```

It has no item table, unit, category, server, kernel or sync code. It references core tables (`REFERENCES public.tenants`) and never alters them.

## Check that it only adds

```bash
node tools/kiem-repo-khach.mjs <this folder> --loi <release folder with the .tgz files> [--loi <Distribution .tgz>] [--json]
```

Run it from an open-silk checkout. It exits 0 when the repository passes, 1 with a list of problems, 2 on wrong usage. It fails when:

- a file has the same hash as a file in a core or Distribution package (after normalizing line endings). License files and files under 64 bytes are skipped.
- a SQL file alters, drops, recreates, writes to, indexes, triggers, sets policies or grants on a core table, or replaces or drops a core function.
- a migration file name sorts before the core's last migration. The runner orders core and app migrations together by file name, so number app migrations from `0100`.
- a module uses a core key (`core`, `catalog`, …) or declares an action outside its own `<key>.` prefix.
- `defineEntity` defines an entity that does not belong to a module of this repository. Core entities can only be extended.

## Run it

Same steps as `templates/tarball-app`: `pnpm install`, `node ops.mjs migrate`, `node ops.mjs install`, `node main.mjs`. Then `GET /api/v1/computer-specs/attributes` lists the added attributes.

Test: `node --test templates/extension-app/test/extension.test.mjs`. It packs the current core and runs the check on the packed release. It then installs this repository outside open-silk and migrates two empty databases: one with the core only, one with the core plus this repository. Every core table, column, constraint, index, trigger, policy and function must be identical in both. The test also runs seven mutations; each must be caught.
