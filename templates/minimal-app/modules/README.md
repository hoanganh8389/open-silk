<!-- [2026-12-04 07:40 PM Johnny Chu - Chu Hoàng Anh] DX-P1A-6 — drop folder for modules of this app. -->
# modules/

Drop a module folder here (`modules/<key>/` with `bizcity.module.json` and `module.mjs`). Nothing runs until a person reviews and installs it:

```bash
node run.mjs modules discover                          # reads the manifest and files only
node run.mjs modules install <key> --dry-run           # the plan: version, migrations, actions
node run.mjs modules install <key> --by "<your name>"  # one entry in modules.lock.json (version + code hash)
node run.mjs dev                                       # restart: hash checked, module loaded, migrations into mod_<key>
node run.mjs modules disable <key>                     # on the running app; data kept. `enable` brings it back
```

A module receives the core's public SDK from the loader (`export default (sdk) => defineModule({ … })`). It imports nothing from the core, so the same folder works in any app. The sample `examples/personal-assets/modules/insurance` runs here unchanged.
