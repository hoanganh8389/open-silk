# @bizcity/testing — test kit for apps on the Universal App Runner

<!-- [2026-12-05 10:30 PM Johnny Chu - Chu Hoàng Anh] UAR-03 — package README (English: release-facing text, Q-UAR-1) -->

**Status: experimental (UAR-03, S005-ML-4).** Install it as a **devDependency** only. It is never part of the runtime.

```js
// my-app/test/items.test.mjs
import { test, after } from 'node:test';
import { freshDb, testDbSkip, addTenant, testServer } from '@bizcity/testing';

const db = await freshDb('my_app_items', { migrations: [{ name: 'my-app', dir: new URL('../db/migrations', import.meta.url).pathname }] });
const skip = testDbSkip();

test('creates an item', { skip }, async () => {
  const tenantId = await addTenant(db.url, 'shop-1');
  const server = await testServer({ modules, migrations: [{ name: 'my-app', dir: '…' }] });
  after(() => server.close());
  const res = await server.app.inject({ method: 'GET', url: '/api/v1/system/health/ready' });
  // …
});
```

## `freshDb(name, { migrations, appRole })`

For each test file it:

1. Creates a clean database `<name>_<suffix>` on `TEST_DATABASE_URL` (dropping an old one first). The suffix comes from the working folder, so two worktrees sharing one test server never drop each other's databases. Override it with `TEST_DB_SUFFIX`.
2. Creates the app role (default `app_test`, `NOLOGIN NOSUPERUSER NOBYPASSRLS`) and sets `DATABASE_URL` and `DB_SET_ROLE`.
3. Applies core and app migrations through `migrate()` of `@bizcity/server`, then grants DML to the app role, so row-level security really applies in tests.
4. **Stops with a clear message if the core configuration was already loaded.** The core reads `DATABASE_URL` once at import time, so call `freshDb` before importing the core or your app.

Without `TEST_DATABASE_URL` it returns `undefined`. Use `testDbSkip()` as the `skip` option.


## `@bizcity/testing/conformance` — run your app's checks <!-- [2026-12-11 05:37 PM Johnny Chu - Chu Hoàng Anh] S046-6 -->

A shared runner for static checks (`bizcity_check@1`) with a ratchet baseline of known debts (`bizcity_check_baseline@1`). Your app keeps its checks, its baseline and its own context; the runner finds, runs and judges them.

```js
import { runChecks, updateBaseline } from '@bizcity/testing/conformance';

const report = await runChecks({
  root: '.',
  dirs: [{ dir: 'tests/conformance/checks' }, { dir: 'tests/conformance/diagnostics' }],
  baselineFile: 'tests/conformance/baseline.json',
  contextModule: './tests/conformance/context.mjs', // exports createContext(base) → your ctx
});
process.exitCode = report.exitCode;
```

- A check file is `*.check.mjs` (static, runs on worker threads) or `*.diag.mjs` (needs a database, runs on the main thread; skipped without `db.available`). It exports `default` (one check) or `checks` (an array) of `{ id, title, enforce?, run(ctx) → { examined?, findings[] } }`.
- Status per check: `pass` · `debt` (only known findings) · `warn` (`enforce: 'info'`) · `fail` (a new finding) · `error` (threw, or hung past `timeoutMs`) · `planned` · `skip`. `exitCode` is 1 on any `fail` or `error`; with `strict`, also when a known debt was fixed but is still in the baseline.
- `updateBaseline(report, file)` rewrites the baseline from a full run. It only shrinks; new debts are refused unless `{ allowIncrease: true }` (a reviewer then adds `why` / `ref`). Notes on existing debts are kept.

## Other helpers

- `addTenant(url, code)` inserts a tenant and returns its id.
- `testServer(opts)` is `createServer` with the `dev` profile, for `app.inject(...)` (no listen). Close it in `after()`.
- `testDbName(name)` returns the real database name, with the folder suffix.

## `assertHookIdempotent(module, { watch })`

Lifecycle hooks must be safe to run again. The runner runs a hook **before** it records the module, so a process that dies between the two steps runs the hook a second time.

```js
import { freshDb, assertHookIdempotent } from '@bizcity/testing';
await freshDb('my_app_hooks', { migrations });
await assertHookIdempotent(myModule, { watch: ['public.my_seed_table'] });
```

It installs the module, snapshots the tables of its `mod_<key>` schema plus those in `watch`, runs `onInstall` again, and compares. If anything changed, it throws and names the table and the row counts, with the usual fix: check before you write (`INSERT … ON CONFLICT DO NOTHING`). The connection from `TEST_DATABASE_URL` must be able to read the tables (a normal test server uses a superuser).

## `@bizcity/testing/evidence` — Evidence Ledger record format <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 — ADR-0016 -->

**Status: experimental (ADR-0016, phase EL-P1).** This subpath checks the record of one verification run: a test, benchmark or acceptance run. The format is `bizcity_verification_run@1`; its canonical standard lives in bizcity-platform (`BIZCITY-VERIFICATION-RUN-v1.md`).

The subpath imports only `node:*` modules, so it never loads `pg` or the core. Phase EL-P2 adds the run writer (below).

```js
import { checkRun, VR_STANDARD } from '@bizcity/testing/evidence';

const errors = checkRun(JSON.parse(manifestText)); // [] = valid; each error names its rule: 'schema' or 'R-VR-n'
```

What `checkRun` enforces:
- **PASS needs proof:** machine provenance, a full commit, a finish time, `exit_code` 0 and no failed cases.
- **Every other status needs a coded reason.**
- **An absent field means unknown**, never 0 or PASS.
- **Counts must add up**, and `run_id` must match the start time.
- **Publishable strings must not leak** DSNs with passwords, tokens or machine paths.
- **Artifacts stay inside the run folder.**

The schema and the test vectors are a **pinned copy** of the standard, hash-checked by `test/el-chuan.test.mjs`. Do not edit `src/evidence/chuan-ghim.ts` by hand: change the standard in bizcity-platform first, then run `node tools/el-sync-chuan.mjs <bizcity-platform folder>`. `--check` tells you whether the pin still matches.

### Recording runs: `bizcity-evidence` <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 — ADR-0016 D3, D5, D8 -->

**Status: experimental (EL-P2).** Wrap an existing test or check command. The wrapper runs the command unchanged, keeps its exit code, and writes one immutable record of the run to a local ledger. It adds no runner, service or database table.

```sh
bizcity-evidence run --kind test --name unit -- node --test "test/*.test.mjs"
bizcity-evidence list            # every run: PASS / FAIL / … / ABORTED
bizcity-evidence verify --all    # schema, hashes, no symlinks; exit 1 on any problem
bizcity-evidence latest --kind test --name unit
```

The ledger lives in `<git root>/.bizcity/evidence/`; add it to `.gitignore`. Set `BIZCITY_EVIDENCE_DIR` or `--dir` to put it elsewhere.

```
runs/<run_id>/manifest.json   written once (temp file → fsync → hard link); never overwritten
runs/<run_id>/artifacts/      the command's output (output.log) and, if given, its JUnit report — both redacted, private by default
history.jsonl                 index, appended under a lock file; `rebuild` recreates it from the manifests
pins/<run_id>.json            runs kept by `gc` (release evidence)
```

How the status is decided:
- **Exit code 0 is not enough for PASS.** The run also needs a readable test report, no failed or cancelled cases, a known commit, and no "KẾT LUẬN: KHÔNG ĐẠT" line from the tool itself.
- **Every outcome is recorded:**
  - a non-zero exit is `FAIL`, with the original exit code kept;
  - `--timeout` gives `TIMEOUT`;
  - Ctrl+C gives `ABORTED`;
  - a command that cannot start gives `ERROR`;
  - a missing or truncated report gives `UNKNOWN`;
  - zero cases gives `SKIPPED`.
- **A killed wrapper leaves `running.json` and no manifest**, so `list` reports the run as `ABORTED` and it never counts as a pass.
- **A rerun is a new run.** Pass `--retry-of <run_id>`; the failed run stays.
- **A `partial` run never replaces the latest `full` run** in `latest`.

**Test counts come from the summary that `node:test` already prints** (`ℹ tests …` for spec, `# tests …` for tap); several runners in one command are added up. The wrapper does not inject reporters through `NODE_OPTIONS`: that breaks child tools that call `node --test --test-reporter=tap` themselves (lesson L-199). If your command writes its own JUnit file, pass `--report-file <path>`. The wrapper then stores the JUnit file and checks it against the summary.

**Privacy.** Before anything is written, these are redacted from the command, the reason and the artifacts:
- DSN passwords and user names;
- `*TOKEN=` / `*SECRET=` / `*PASSWORD=` / `*API_KEY=` values;
- JWTs;
- the host name;
- machine paths: repo paths become `.`, the home folder becomes `~`, and other absolute paths become `<path>`.

`commitRun` also refuses any manifest that still matches rule R-VR-9.

The wrapper's exit code:

| Case | Exit code |
|---|---|
| The command failed | The command's own code |
| The command exited 0 but the run is not PASS | 1 |
| Ctrl+C | 130 |
| The record could not be written | The command's code, or 70 if it was 0 |

Other commands:
- `rebuild` recreates `history.jsonl` from the manifests.
- `pin <run_id>` keeps a run's artifacts.
- `gc --older-than-days N [--dry-run]` deletes the artifacts of old, unpinned runs. Manifests and the index stay, and `verify` then reports those artifacts as unavailable.
- `import <run folder>` copies a run from another machine. Importing the same run twice is a no-op; a different run with the same id is refused.

In open-silk, `pnpm test` builds this subpath (`build:evidence`) and then runs the old chain (`test:chuoi`) through `node tools/ghi-bang-chung.mjs --kind test`.
