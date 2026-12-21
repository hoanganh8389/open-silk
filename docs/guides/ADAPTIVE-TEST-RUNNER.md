# Running a large test suite with `bizcity-test`

<!-- [2026-12-13 07:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-07 — hướng dẫn bật tuỳ chọn: cấu hình, cách ly, đọc kết quả, dọn sau sự cố -->

Experimental, opt-in, development only. It runs your existing `node:test` or Vitest files in batches, gives each batch its own process and database, and records the run so that "everything passed" can be checked afterwards. Your `test` script does not change.

It ships in `@bizcity/testing` from the first release after 0.8.0. Before that, run `packages/testing/bin/bizcity-test.mjs` from an Open Silk checkout.

## 1. Decide whether you need it

Use it when a run is long enough that people skip it, or when you need evidence that no file was silently left out. A suite that finishes in seconds gains nothing: each batch starts its own process.

## 2. Configure

`bizcity.test.json`, next to your `package.json`, committed to git.

```json
{ "repo": "my-app", "runner": "node-test", "roots": ["test"], "suffix": [".test.mjs"],
  "serial": ["test/roles-"], "warmup": true,
  "database": { "env": "DATABASE_URL", "prefix": "myapp_test" } }
```

| Key | Meaning |
|---|---|
| `runner` | `node-test` (one file per batch) or `vitest` (`batchSize` files per batch) |
| `serial` | Path prefixes that run alone, after everything else |
| `exclude` | `{ "file", "reason" }`; the reason is mandatory and recorded |
| `allowSkips` | `{ "file", "max", "reason" }`; any other skipped or todo case blocks the run |
| `warmup` | Run one batch first, so server-wide objects are created once |
| `timeoutMs`, `totalTimeoutMs` | Limit per batch and for the whole run |
| `database.allowHosts` | Test servers that are not `localhost` |

## 3. Isolation: what you must make true

The runner isolates processes and databases. It cannot detect shared state for you.

- Read the database suffix from `TEST_DB_SUFFIX` (`freshDb` from `@bizcity/testing` already does).
- `database.env` names the variable that receives the batch database. If your tests create their own databases from `TEST_DATABASE_URL`, point it at a name your code never reads (for example `BATCH_DATABASE_URL`): a test that writes `DATABASE_URL ??= …` would otherwise silently use the empty batch database.
- A test that skips itself when `TEST_DB_SUFFIX` is set needs an `allowSkips` entry: the runner always sets it.
- Put a file in `serial` when it changes something the whole database server shares: roles with fixed names, fixed database names, server settings.
- Do the same for fixed ports, fixed temporary paths and external services.
- Never point `TEST_DATABASE_URL` at a server that holds real data. `DATABASE_URL` from your shell is removed from child processes.

## 4. Run

```bash
npx bizcity-test plan                     # scope and batches; runs nothing
TEST_DATABASE_URL=postgres://…@127.0.0.1:5432/postgres npx bizcity-test run
npx bizcity-test run --workers 2          # opt in to parallel batches, after one worker is green
npx bizcity-test inspect --run-id <id> --require-full
```

Adopt it in this order: compare the case count with your own command; get a green run with one worker; then try two, then four. A file that fails only with several workers shares state — fix it or list it in `serial`.

The number of workers is capped by CPUs, free memory and free database connections; the run says when it lowers your request.

### Run the risky files first

<!-- [2026-12-17 09:25 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 -->

```bash
npx bizcity-test plan --prioritize        # shows which files move forward and why
npx bizcity-test run --prioritize
```

`--prioritize` reads the Trust Silks of your repository (`docs/silk/*.silk.md` with `kind: trust`). A test file a Silk names moves forward; a Silk that links known failures (`Lỗi đã gặp`) moves it further. Files no Silk names keep their order after them. Nothing is skipped: the run is still full, and the result means the same as without the flag. A failure only shows up sooner (metric `first_failure_ms`).

The plan records the id, version, commit and digest of every Silk it used, so you can trace why a file ran first. Change a Silk and the order changes. A retry must use the same order as the run it retries. Only your own repository's Silks count: a Silk that names another app's file does not move anything here.

<!-- [2026-12-17 09:59 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — đo thật, không tuyên bố tiết kiệm -->
Measured once on Open Silk's own `packages/platform` suite (204 files, 4 workers, local Postgres, same commit): with a fake regression that removes the permission check, 39 of the 40 newly failing files were the same in both orders (the 40th differed: one flaky verifier per run, see LOI-DA-GAP L-212) and both runs took about 605 s; the first failure came after 11.6 s without the flag and 9.8 s with it. That regression breaks a file that already sorts first by name, so this run does not show what prioritising is worth. No saving is claimed yet.

<!-- [2026-12-17 01:05 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — đo lần hai -->
Measured a second time (same suite, commit 4ce24d1d, 204 files, 4 workers, built `dist` with the migration checksum check turned off): both runs planned the same files with the same test digest and took about 330 s. The regression failed `migrate.test.mjs` and `stab-sm02-sm03-migration-runner.test.mjs` in both orders. They finished at 198 s and 290 s without the flag, and at 4.4 s and 21 s with it, because the `trust.migration-idempotency` and `trust.migration-recovery` Silks name those files, each with a known failure. Two other files failed only in the run without the flag, with no case passing, and passed in the run with the flag while the regression was still there: a startup crash, not the regression. So with the flag no regression file was missed, and the first one showed up about 45 times sooner. This is one regression in one run, on a file a Silk already names; it says nothing about a fault no Silk points at. The full run still takes as long, so there is no time saving, and the runner still does not select or skip files.

### See what a smaller run would have missed

<!-- [2026-12-18 01:33 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 -->

```bash
npx bizcity-test plan --shadow-since origin/main   # which files the Silks would pick for this change
npx bizcity-test run  --shadow-since origin/main   # runs every file anyway, then compares
```

`--shadow-since REF` looks at the files changed since the merge base of REF and HEAD, uncommitted files included. A test file counts as affected when it changed itself, or when a Trust Silk names both it and a changed file, or when the Silk file itself changed. Every other file would be deferred. The plan records this proposal, but the run still runs every file, so it can check the proposal: when the run ends it reports the failing files the proposal would have deferred (metric `shadow_missed`, with `shadow_impacted` and `shadow_deferred`).

A changed file that is not a test file and that no Silk names is listed as `unmapped`, and the proposal is marked not confident: no Silk says which tests cover that file. Nothing is skipped yet. Skipping deferred files needs `shadow_missed` to stay at 0 over many real changes, and an owner decision; until then the full run is the result.

Tried once on Open Silk itself (`packages/platform`, changes since the merge of #783): 73 changed files, 32 test files proposed, 172 deferred, and the proposal was not confident, because 38 changed files (`README.md`, `CHANGELOG.md`, `package.json`, CLI files) are named by no Silk. The Silk regeneration commit also rewrites every Trust Silk, so every file a Silk names counts as affected. Both make the proposal larger, never smaller.

<!-- [2026-12-18 01:49 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-3 -->

Two things keep the proposal honest without making it larger than needed:

- **A Silk that was only re-pinned** (its text is the same except the `commit:` line, as after the Silk regeneration commit) does not count as changed. It is listed under `pin_only`.
- **`shadowIgnore`** in `bizcity.test.json` lists repo-relative paths that cannot break a test, each with a reason: a folder (`docs/guides/`), a suffix (`*.md`) or one file (`CITATION.cff`). Changed files that match are listed under `ignored` instead of `unmapped`. Code, `package.json`, lockfiles, `.json`/`.yaml`/`.sql` files, the Silk folder and the test roots are refused: they can change a result. A Silk that really changed still counts, even when `*.md` is ignored.

```json
"shadowIgnore": [
  { "path": "*.md", "reason": "prose; Trust Silks are read before this list" },
  { "path": "CITATION.cff", "reason": "citation metadata" }
]
```

On the same Open Silk change as above, with `*.md` and `CITATION.cff` ignored: 25 Silks were only re-pinned, so the proposal went from 32 files to 14. It was still not confident, because `package.json` files and evidence JSON changed, and those can affect a test.

<!-- [2026-12-18 02:51 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM đo shadow_missed — lỗi thật cài lại -->

**Measured: do not skip on this proposal.** Five fixes that Open Silk merged earlier were undone, one at a time, on `main` (commit 1d182df9, `packages/platform`, 204 files, 4 workers, isolated test Postgres), and every run used `--shadow-since HEAD`:

| Fix undone | Test files that failed | Proposal | Missed |
|---|---|---|---|
| #678 | none on Windows: the test that guards it is skipped there (see below) | 0 files, not confident | 0 |
| #622 | `kiem-tien.test.mjs` | 0 files, not confident | 1 |
| L-206 (#653) | `entity-activities`, `l206-tra-chu-module` | 0 files, not confident | 2 |
| L-202 (#587) | `l202-mat-ket-noi` | 0 files, not confident | 1 |
| L-200 (#564) | `l200-touch-api-key` | 0 files, not confident | 1 |

<!-- [2026-12-18 04:18 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM — #678 có test, chỉ chạy trên POSIX -->
#678 is not a test gap. It makes backup files readable only by the service account (`0600`, folders `0700`), and `backup-access-retry.test.mjs` checks exactly that, but skips the check on Windows, where POSIX file modes do not exist. These runs were on Windows, so the case was `SKIP`, not a catch. Run once more on Linux (Postgres 16, Node 22, same commit family, isolated test database): with the fix the case passed; with the fix undone it failed (`expected: 384` = `0o600`, `actual: 420` = `0o644`). Seven platform test files skip a case on Windows; run the suite on Linux before you say a fix is covered.

The baseline run had no failing file. Trust Silks name test files, not source files, so a source change never reaches them: every proposal deferred all 204 files and was rightly marked not confident. Linking tests to source files by import was checked on the same five failing files, without running anything: direct imports catch 2 of 5; transitive imports catch 4 of 5 but propose 127 to 161 of 204 files; `kiem-tien.test.mjs` reads source as data through a scanner and no import graph reaches it. The first run of #622 stopped after 49 s with no output (the runner process itself crashed, see L-212) and was run again. So `--shadow-since` stays a measurement: `shadow_missed` must reach 0 on real changes, with a confident proposal, before any file is skipped.

<!-- [2026-12-19 06:16 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a -->
### Reach source files through imports

```bash
npx bizcity-test plan --shadow-since origin/main --impact
```

`--impact` adds the files a test reaches through its code to the Silk proposal: static and literal dynamic imports, transitively; workspace packages through their `exports` (the `development` condition, so `src`, not `dist`); `.js` imports that point at `.ts` files; path literals that exist in the tree. Each proposed file carries a reason chain, for example `import: src/db/client.ts ← test/l202-mat-ket-noi.test.mjs`.

Three rules keep it on the safe side:

- **Global changes propose the full scope** (`fallback: full`): lockfiles and workspace files, any `package.json`, `tsconfig*.json`, `bizcity.test.json` / Vitest config / `.env*`, `.sql` files and `migrations/`, and the runner itself.
- **A test whose area is not fully known always runs** (`broad`): an `import()` / `require()` of a computed path, an import that should be in the repo but cannot be found, or a file that lists a directory (`readdir`, `glob`) without saying which one. A file that lists git-tracked files (`git ls-files`) depends on the whole repository.
- **Say what a scanner reads.** A source file that lists a directory can name it in a comment, so the tests that use it are not `broad`: `// @bizcity-impact scans <path>`, or `runtime` (only runtime data, not in git), `caller` (the caller passes the directory; the edge is at the caller), `sql` (only `.sql` files, already global). A path that is not in the tree is ignored, like a path literal: a commit cannot change a file that is not there.
- **Say what a computed import loads.** A file that does `import(variable)` is `broad` because the path is only known at run time. When it loads code from one directory, name it: `// @bizcity-impact imports <dir>`. The edge is the directory plus every code file under it, and the walk goes on through their imports. A directory that is not in the tree keeps the file `broad`.

<!-- [2026-12-19 07:14 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b -->
A Trust Silk that names a verifier script (a code file that is not a test of the plan) makes that script a root of the walk as well: a change the verifier reaches through its imports proposes every test the Silk names, with a reason such as `trust.action-authorization@0.1.0 ⇐ import: src/x.ts ← tools/verify.mjs`. A verifier that only imports installed packages reaches nothing in the repository; a change to those packages shows in the lockfile, which already proposes the full scope. Every proposed file carries at least one reason; a file without one is a selector bug and fails the plan.

<!-- [2026-12-19 07:26 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-5a -->
The analysis reads the tree once with `git ls-files` (tracked and untracked files, ignored files left out: a commit cannot change them) and looks every path up in memory; outside a git repository it asks the disk. An import of an ignored file with no source twin therefore makes the test `broad`. The plan records the time as `analysis_ms`: about 0.3 s on `packages/platform` (213 test files) and 1.5 s on Open Kế toán's `apps/api` (594).

A changed file that neither a Silk nor an import reaches stays `unmapped`, and the proposal is not confident. The plan records `analyzer`, `fallback`, `global` and the `broad` count; without `--impact` the plan is unchanged.

Measured on `packages/platform` (213 test files), statically, without running tests: on the five fixes above every failing file was proposed, with a reason; over the last 40 merged pull requests, 4 changed a global file, and the other 36 proposed 47 of 213 files on average, all confident. 32 test files are `broad`; the analysis takes under a second. This is still a proposal: nothing is skipped until missed failures are measured on real runs.

<!-- [2026-12-19 07:55 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a -->
### Fingerprint each batch

```bash
npx bizcity-test run --fingerprint
```

Each child run then records what its result depends on, in fields the evidence standard already has: `recipe.test_digest` (the batch's test files), `recipe.config_digest`, and `source.source_digest`, a digest of every repository file the batch's tests reach through the analysis above, with the analyzer version. The lockfile, Node version, OS and database engine are already in the manifest. A batch whose area is not fully known (`broad`, or a directory read outside a git repository) gets no `source_digest` and stays listed in `recipe.missing`, so it can never be reused. Unchanged tracked files are hashed by git's own content id; changed and untracked files are hashed from their bytes. Nothing is reused yet: this only records the fingerprint.

Measured: on `packages/platform` 181 of 213 test files get a source digest, in about 1.4 s; on Open Kế toán's `apps/api` 32 of 594, because most tests reach a file that scans an undeclared directory.

<!-- [2026-12-19 08:33 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b -->
### Reuse verified results

```bash
npx bizcity-test run --reuse
```

`--reuse` fingerprints every batch, then looks in the same evidence ledger for an earlier child run with the same fingerprint, lockfile, OS, architecture, Node version, database engine and runner version. A batch is not run, and is marked `REUSED_VERIFIED` with the source child run as its `run_id`, only when that run passed on a clean tree, its evidence verifies with no problem at all (every artifact present, indexed), its parent recorded per-file results with no failed, unrun, skipped or todo case, and no run with the same fingerprint ever ended other than PASS: one failure (a flaky test included) means it always runs. A batch without a source digest always runs.

A run with any reused batch is **never a full PASS**: the parent records `--reuse` in its command and `reused_batches` / `reused_files` in its metrics, and `inspect --require-full` refuses it. Release gates keep running everything. Measured on `packages/platform` (same commit, same machine, no edit — the best case): full `--fingerprint` run 852 s, two `--reuse` runs 316 s and 329 s (they overlapped, so both are slower than alone) with 158/213 batches reused each — the other 55 ran: 32 broad, 6 with skipped cases, 17 whose source child run recorded a dirty area; all BLOCKED by 11 undeclared skips in 6 files, none full. One pair on a shared machine, not a benchmark. Hit rates across real PR series are not measured yet (ATM-6c).

<!-- [2026-12-19 09:41 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c -->
### Measure and cross-check reuse

```bash
npx bizcity-test run --reuse-check
```

Every `--reuse` run records what the evidence cache did: `reuse_eligible`, `reuse_hits`, `reuse_lookup_ms` (fingerprint, ledger lookup and evidence verification), `avoided_worker_ms` (what the reused batches took when they really ran), and the misses counted by reason in `aggregate.json` (`reuse.misses`).

`--reuse-check` runs **every** batch, then compares the ones `--reuse` would have skipped with their earlier result, file by file. Any difference is a false hit (`reuse_false_hits`); `--reuse` then stays off in that ledger until a later `--reuse-check` finds none. Nothing is skipped, so a clean cross-check can still be a full PASS. Without a cross-check the false-hit numbers are absent, which means unknown, not zero.

Global files (`package.json`, lockfiles, `tsconfig*.json`, SQL and migrations, test configuration, the runner itself) are part of every fingerprint: changing one reruns everything. Outside a git repository there is no fingerprint.

Measured on `packages/platform` (one commit, shared machine, one series): full runs 818 s and 863 s, `--reuse` 244 s with 167 of 213 batches reused; the cross-check found 0 false hits in 167. That cross-check ran on the same commit, so it shows the results repeat, not that fingerprints cover every input of a later change. None of these runs is a full PASS (11 undeclared skips).

<!-- [2026-12-19 11:44 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7a -->
### Summarise what shadow runs say

```bash
npx bizcity-test run --shadow-since origin/main --impact
npx bizcity-test shadow
```

`shadow` reads the evidence ledger and prints one line per shadow run, then the totals; `--json` gives the same data. A run counts only when it really ran every planned file, its proposal used `--impact`, was confident and did not fall back to the full scope, and its evidence verifies. Other runs stay in the list with the reason (`no_impact`, `fallback_full`, `not_confident`, `incomplete`, `bad_evidence`), and runs whose plan or results cannot be read are counted as `unreadable`.

The missed rate is missed failing files over failing files. With no failing file it is `UNKNOWN`: green runs alone do not show that a selection is safe. A missed file that passes in a later `--retry-of` run is reported as such and still counts as missed.

Measured on three consecutive real platform pull requests replayed on the current core: 3 of 3 runs counted, 54.6 % of the files proposed, 2 failing files, 1 missed. The missed file died without output and passed 4/4 when retried at the same commit; a native Node crash on Windows (L-160) is suspected, not proven. Two failing files are too few to judge safety.

<!-- [2026-12-20 12:56 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7b -->
Five past fixes were then undone one at a time, each with a full run (213 files). In all five, the test that catches the regression was in the proposal:

| Fix undone | Proposed | Failing files | Missed |
|---|---|---|---|
| #622 | 167 | 1 | 0 |
| L-206 | 169 | 2 (one unrelated, passed on retry) | 0 |
| L-202 | 196 | 1 | 0 |
| L-200 | 167 | 1 | 0 |
| #678 (Linux, two runs) | 49 | 2 in each run | 1 in each run |

The two files missed on Linux are unrelated to the undone fix: a clone without git tags in the first run, and a 40 ms timing assertion on a busy machine in the second (L-220). They still count as missed. The proposal therefore does not yet meet the bar of zero missed files, and at least 20 consecutive real changes are still to be measured. No test may be skipped on it.

<!-- [2026-12-19 11:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c -->
### Run only the proposed files (opt-in)

```bash
npx bizcity-test run --shadow-since origin/main --impact --select
```

`--select` runs the files the proposal names, including every `broad` file. The other files are **unknown**: the run is never a PASS, `inspect --require-full` refuses it, and the exit code is 3 when every selected file passed (1 when one failed). A proposal that is not confident, or a change to a global file, runs the full scope instead. It cannot be combined with `--reuse`, `--reuse-check`, `--batch` or `--retry-of`.

Use it for a quick answer while you work, then run the full suite. `bizcity-test shadow` pairs each selected run with a full run of the same clean commit within 24 hours and lists deferred files that failed there; a selected run without such a full run is shown as not checked.

## 5. Read the result

Only `PASS (full)` means every planned file ran, from a clean commit.

| Code | What to do |
|---|---|
| `FILE_FAILED`, `BATCH_FAILED` | Read the child run's `output.log` |
| `FILE_CRASHED` (node:test) | The test process died natively; the message gives its exit code or signal. The run is still FAIL and nothing is retried for you. Rerun that batch with `--batch N --retry-of RUN`; see L-160 for the known Node crash on Windows |
| `FILE_NOT_RUN` | A worker stopped before those cases finished, even if the report calls the file passed. Find the crash in the log; run the batch again |
| `FILE_MISSING`, `BATCH_MISSING` | The run stopped early, or the runner did not load the file |
| `SKIP_NOT_ALLOWED` | Remove the skip, or declare it with a reason |
| `SOURCE_CHANGED` | Something committed or edited tests during the run |
| `CLEANUP_FAILED` | See below |

`npx bizcity-test run --batch 3 --retry-of <id>` re-runs one batch. It is recorded as a partial run and does not turn the earlier failure into a pass.

## 6. After a crash

`Ctrl+C` stops child processes, drops their databases and records the run as `ABORTED`. A killed runner (power loss, `kill -9`) cannot clean up:

```bash
TEST_DATABASE_URL=… npx bizcity-test clean --run-id <id>
```

It drops only databases carrying that run's token and keeps any that still has a connection. The run id is the folder name under `.bizcity/evidence/runs/`.

## 7. Limits

- A release gate still needs its own policy; `inspect --require-full` only says the evidence is complete and intact.
- Disk space is not checked.
- Evidence stays on your machine. Nothing is uploaded.
