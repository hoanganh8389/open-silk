<!-- [2026-12-03 10:32 PM Johnny Chu - Chu Hoàng Anh] DX-P1B — First Module guide: drop a folder in, discover, install, restart, enable / disable, upgrade -->
# First module: drop a folder into a running app

**For:** developers who finished [First app](FIRST-APP.md).

**You get:** a module, "Bảo hiểm tài sản" (insurance policies), added to the personal-assets app. It keeps its own tables and can be switched off per workspace without losing data.

## The folder

```text
examples/personal-assets/modules/insurance/
  bizcity.module.json        manifest (bizcity_module@1): id, key, version, actions, data schema
  module.mjs                 export default (sdk) => defineModule({ … }); imports nothing from the core
  migrations/0001_*.sql      tables in the module's own schema mod_<key>, with tenant_id + RLS
```

The loader hands `module.mjs` the public SDK (`defineEntity`, `field`, `defineScreen`, `defineModule`, `defineAction`, `z`, `Errors`). The folder therefore works wherever it is dropped, and it can only reach what it is given.

## Discover → install → restart

```bash
node examples/personal-assets/run.mjs modules discover                          # reads files only — module code never runs here
node examples/personal-assets/run.mjs modules install insurance --dry-run       # the plan: install / upgrade, migrations, actions, code hash
node examples/personal-assets/run.mjs modules install insurance --by "<name>"   # records who installed which version and which code
node examples/personal-assets/run.mjs dev                                       # restart: the module appears in the menu
```

`discover` refuses these with a reason, and the app is not touched:

- a broken manifest;
- a key or action that collides with the app or another module;
- a downgrade;
- a missing dependency or a dependency cycle;
- a folder outside `modules/`, or symlinks;
- a bundled `node_modules`, or install scripts;
- badly named migrations.

Destructive SQL is flagged for review.

On start, only modules listed in `modules.lock.json` are loaded, and only if their code hash still matches. A module whose code changed after install is skipped, and the app keeps running. Its tables live in `mod_insurance`; the app's own role cannot read them directly.

## Switch it off and on

```bash
node examples/personal-assets/run.mjs modules disable insurance --note "<reason>"
node examples/personal-assets/run.mjs modules enable insurance --note "<reason>"
```

This applies per workspace. While the module is disabled:

- its web API, MCP and in-process calls answer `MODULE_DISABLED`;
- its menu entry and screens disappear;
- its data stays.

## Upgrade

Bump `version` in the manifest, then add a new migration file. Don't edit an applied one; keep changes additive. Run `discover` (it says "upgrade from x"), then `install`, then restart. The core records `install → upgrade` in the module registry and keeps every row.

<!-- [2026-12-04 10:20 AM Johnny Chu - Chu Hoàng Anh] MOD-1.7 — action sinh không liệt kê; màn của module tắt báo đúng lý do -->
## What to list in the manifest

`actions[]` lists only the actions the module writes itself with `defineAction`. Actions the core generates for an entity you pass in `entities` (`list`, `get`, `create`, `import`…) count as declared (`bizcity_module@1` 1.7.0-draft). The core can add generated actions in a new release without breaking your module.

When a module is disabled, its screen says so ("Phân hệ … đang tắt") instead of "no permission". The core reports such screens in `core.meta.screens` → `disabled`, but only to people who could read them.

<!-- [2026-12-04 07:40 PM Johnny Chu - Chu Hoàng Anh] DX-P1A-6 -->
## In another app

The same folder works in any app that has the drop-in loader. An app created from the `minimal-app` template has one (see [First template](FIRST-TEMPLATE.md)). Copy `examples/personal-assets/modules/insurance` into its `modules/` folder, then run the same commands there: `node run.mjs modules discover`, `node run.mjs modules install insurance --by "<name>"`, `node run.mjs dev`. The module is not changed, and its code hash stays the same.

## Known limits

- **Core compatibility.** `requires.core` lives in the code and is checked when the module loads, after install; the manifest standard has no core range.
- **References.** A module entity cannot reference app records (`field.ref`) yet.
