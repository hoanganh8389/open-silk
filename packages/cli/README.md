# @bizcity/cli — `bizcity` / `opensilk`

<!-- [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 (S005-ML-3, ADR-0014) — package README (English: release-facing text, Q-UAR-1) -->

**Status: experimental, first wave of S005-ML-3.** Commands may change before `0.9.0`. `doctor`, `module new`, `dev link-core` and `template` are not in this wave.

The CLI runs the **same operations** as the HTTP API and MCP:

- Remote commands call the core action over HTTP. MCP uses the same action (`expose.mcp`).
- Deploy commands call the functions of the `@bizcity/server` your app has installed. No second copy of the core is involved.

## Against a running app — no SSH, no database access

```bash
export BIZCITY_SERVER=https://erp.example.com
export BIZCITY_API_KEY=kt_…        # read scopes (x-api-key)
bizcity status --json               # GET /api/v1/system/health/ready
bizcity module list --json          # action core.module.list    — GET  /api/v1/modules

export BIZCITY_TOKEN=…              # operator session (Authorization: Bearer) — required to enable / disable
bizcity module disable greet --reason "maintenance" [--dry-run]   # action core.module.disable
bizcity module enable  greet --reason "done"                      # action core.module.enable
```

These commands only need the address and a key or token. They never read `DATABASE_URL` or the app's secrets.

`--dry-run` prints the request without sending it.

## Deploy time — in the app folder, with the migration role

```bash
export DATABASE_URL=postgres://owner@db/app     # migration role, never the runtime role
bizcity migrate plan --json                     # migrations not applied yet (core + app)
bizcity migrate apply [--dry-run]               # advisory lock + checksums; APP_RUNTIME_ROLE creates the runtime role (ADR-0013)
bizcity module install [--dry-run] [--by deploy] [--policy production]
bizcity module uninstall <key…> [--dry-run]     # soft uninstall: data and schema stay
```

The CLI reads modules from `./modules.mjs`, or from the file named in `package.json` `"bizcity.modules"`. That file exports `{ modules, migrations }`, the same shape as `templates/tarball-app`.

- `module install --dry-run` makes the same decision as a real install for each module (`install` / `reinstall` / `upgrade` / `unchanged`). It runs no migrations or hooks and writes no registry rows.
- `module uninstall --dry-run` reports what would be uninstalled, and what is blocked, without writing anything.

## Output and exit codes

`--json` prints one line in the API's own shape:

```json
{ "ok": true, "command": "module list", "data": { "action": "core.module.list", "modules": [ … ] } }
{ "ok": false, "command": "module disable", "error": { "code": "…", "message": "…", "remedy": "…", "details": { "status": 403 } } }
```

When the server rejects a request, the error keeps the **server's own code** and HTTP status. It is the same error a REST or MCP caller gets.

The CLI adds its own codes only for errors it raises itself:

| Code | Meaning |
|---|---|
| `CLI_USAGE` | the command was used wrongly |
| `CLI_SERVER_UNREACHABLE` | the server could not be reached |
| `CLI_BAD_RESPONSE` | the server's reply was not JSON |
| `CLI_NOT_READY` | the app reports it is not ready |
| `CLI_APP_NOT_FOUND` | no app found in the folder |
| `CLI_OPERATION_FAILED` | a deploy operation reported errors (the full report is in `details`) |
| `CLI_CONFIG_INVALID` | an environment variable is invalid |

Exit codes: `0` ok · `1` the operation failed · `2` usage error.

## App commands (ADR-0014 D3)

```json
{ "bizcity": { "cli": "./bizcity.cli.mjs" } }
```

```js
export const commands = {
  'hello say': { describe: 'echo', run: async ({ args, flags, env, app }) => ({ said: args.join(' ') }) },
};
```

An app command that would shadow a core command is refused with `CLI_USAGE`.
