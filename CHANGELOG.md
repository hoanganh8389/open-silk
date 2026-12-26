# Changelog

## [Chưa phát hành]

<!-- [2026-12-26 11:59 PM Johnny Chu - Chu Hoàng Anh] LANES 1009(1) -->
- **`tools/kiem-dau.mjs`: a checker for change stamps (R-STAMP), run in `pnpm test`.** It looks only at lines added on the branch (`origin/main..HEAD`, one commit at a time) and at uncommitted work, including files not yet added. A stamp must have the form `[YYYY-MM-DD HH:MM AM/PM <author>] <id> [— <description>]` (`DAU-1.khuon`) and must not be later than the commit that added it, or than the clock for uncommitted work (`DAU-2.tuong-lai`, compared by the minute, project time +07:00, `--tz` to change). Old stamps on an edited line are not checked again; `kiem-dau: bỏ qua — <reason>` on the line skips it. With no `origin/main` the committed part reports SKIP, never a pass. Replaces the written rule behind L-60 / L-95 / L-134: over the last 150 commits of main it finds 72 future-dated stamps (1–177 minutes) and no false format errors.

<!-- [2026-12-26 11:51 PM Johnny Chu - Chu Hoàng Anh] LANES 977 -->
- **`examples/*` is part of the pnpm workspace.** A sample app folder that has its own `package.json` becomes a workspace package and can depend on `@bizcity/platform: workspace:*`, so it imports the core the same way a real app does. Folders without a `package.json` are ignored, so nothing changes until a sample app adds one; the lockfile is unchanged.

<!-- [2026-12-26 10:40 PM Johnny Chu - Chu Hoàng Anh] LANES 142 -->
- **A module can declare several migration folders (`migrations: [dirA, dirB]`).** They still form one sequence for the module (R-CORE-3): files from every folder are applied in file-name order across folders and recorded as `<module>/<file>` once; the same file name in two folders is refused with `MODULE_MIGRATION_DUPLICATE` before any SQL runs. `runModuleMigrations(key, dir)` accepts a folder or a list (one folder works as before; every current caller in open-ketoan / open-cake passes one folder). New export `moduleMigrationFiles(key, dirs)`. The production runner checks every declared folder for paths that escape the app root, not only the first.

<!-- [2026-12-26 09:10 PM Johnny Chu - Chu Hoàng Anh] LANES 964 -->
- **`pnpm test:cache-off` runs the core suites with `CACHE=off`** (`tools/test-cache-off.mjs`, works on Windows and Linux): business results must not depend on the cache layer; tests of the cache mechanism skip themselves with a reason. It expands the test globs itself and fails when nothing matches (`node --test` exits 0 for a Windows path with backslashes), and it drops `NODE_TEST_CONTEXT` so a red suite still fails when it is started from inside another test run. Two inspector-repair tests that compare the cache with the database now skip with a reason under `CACHE=off`; `STAB SI-03 negative` (its mutant needs a stale permission cache) is skipped by the runner, not by editing the pinned Stability test file. First full run: 1412 tests, 1369 pass, 40 skipped, 3 fail — exactly those three, all fixed as above. Not part of `pnpm test` (it doubles the run time); run it before a release.
- **`tools/ma-tran-app.mjs` uses a work folder per worktree by default** (`%TEMP%/open-core-ma-tran-<hash of the core path>`, like the test database suffix), so two worktrees running the matrix at once no longer collide with `EPERM`. `--work` still wins; `--in-work` prints the folder and exits.

<!-- [2026-12-26 09:07 PM Johnny Chu - Chu Hoàng Anh] LANES 141 -->
- **`kiem-ranh-gioi` R-VAI exempts the shared catalog permissions inside `@bizcity/catalog`.** `'catalog:read'` and `'catalog:write'` in `packages/catalog/src/` are no longer counted (same treatment R-BANG already gives the neutral catalog tables), so the two per-line skip comments in `khung.ts` are gone. Accounting permissions (`ledger:*`, `payments:*`, …), other `catalog:<action>` keys, accounting role names, and `catalog:*` outside the catalog package are still counted.

<!-- [2026-12-26 06:19 PM Johnny Chu - Chu Hoàng Anh] LANES 132/134 -->
- **Site ids use the shared ULID from `@bizcity/contracts` (ADR-0008 G1).** `newSiteId` now calls `ulidFrom(now, randomBytes(10))` (80 random bits per the ULID spec; the old copy took each byte modulo 32). A pre-issued `siteId` passed to `createSite` is checked with `ULID_RE`, so the first character must be 0–7 like every ULID; a value outside that is refused with `SITE_PROVISION_FAILED` before any database work. Ids already stored are not touched.

<!-- [2026-12-26 05:31 PM Johnny Chu - Chu Hoàng Anh] LANES 970(1) -->
- **New core permission `devtools:write` (high risk) for the one write action of the inspector.** `core.inspect.sample` (arm / disarm trace sampling) now requires `devtools:write` instead of `devtools:read`; the reading actions (`core.inspect.traces`, `trace`, `caches`, `links`, `pack`, the devtools desk, `core.meta.registry`) keep `devtools:read`. The tenant owner gets the new permission automatically (owner holds every core permission). **Upgrade note:** an app whose `developer` role lists `devtools:read` and should still arm sampling must add `devtools:write` to that role. No API key scope maps to it. `PERMISSIONS` now has 13 keys.

<!-- [2026-12-26 03:27 PM Johnny Chu - Chu Hoàng Anh] BC-02-GAP -->
- **The sync inbox picks the handler by type and version (STAB BC-02 known gap).** `registerInboxHandler` takes `versions` (positive integers, default `[1]`). An incoming event whose `version` is not in the list is quarantined `SYNC_SCHEMA_UNSUPPORTED`, like a type with no handler; before, a version-2 event ran the handler written for version 1. An empty or non-integer list is refused at registration. All core events are version 1, so core handlers are unchanged; **an app handler that must read version 2 events now has to say `versions: [1, 2]`.**

<!-- [2026-12-26 03:20 PM Johnny Chu - Chu Hoàng Anh] FP-03-GAP -->
- **A SelfFix repair plan applies once (STAB FP-03 known gap).** Before, if the same drift came back within the plan's 15-minute lifetime, applying the old plan ran the recipe a second time. Now a plan that reached the recipe is spent: `applyRepair` remembers it in the process until it expires, and `core.repair.apply` also checks the tenant's evidence (a real apply of that `planId`), so a restart or another app instance cannot reuse it either. Re-applying returns `STALE` with "kế hoạch đã được áp"; make a new plan. `applyRepair` takes an optional `usedBefore(planId)` for callers outside the action.

<!-- [2026-12-26 03:12 PM Johnny Chu - Chu Hoàng Anh] SI-01-GAP -->
- **`runAction` outside a request now binds the caller's tenant for row-level security (STAB SI-01 known gap).** A call with `auth` but no request context (background job, CLI, test) used to leave `bizcity.tenant_id` empty, so `bizcity_tenant_visible()` let every tenant through and isolation rested on the repo layer alone. `runAction` now opens a request context carrying `auth.tenantId` when none is set; a context that already has a tenant is kept, and calls without `auth` are unchanged. **App code that called `runAction` from a job with one tenant's `auth` while reading another tenant's rows now sees 0 rows** — pass the right tenant's `auth`, or run that read outside `runAction`.

<!-- [2026-12-26 02:05 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 -->
- **Action spans carry the permission the action requires (`bizcity.action.permission`).** Set on every `action <id>` span, also when the call is refused, and added to `TRACE_ATTRIBUTES`, so it leaves the process and reaches the Inspector. The value is the permission name declared in code (e.g. `documents:write`, or `public`), never customer data. Apps that keep their own copy of the attribute table (open-ketoan OBSERVABILITY §1.1) should add the key.

<!-- [2026-12-26 12:30 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR -->
- **`bizcity doctor` prints a one-time support line after a clean report (opensilk-growth ADR-001).** Only when there is no `fail` and no `warn`, and stdout is a terminal: one line inviting a star or an issue on open-silk, then `(hide: OPENSILK_NO_SUPPORT=1)`. Silent with `--json`, without a TTY, under `CI`, or with `OPENSILK_NO_SUPPORT=1`; shown once per user (mark in `<user config>/opensilk/support-seen.json`, shared with other OpenSilk tools, one key each). Report, exit code and JSON are unchanged; no network, no sign-in, no star check. `main()` takes `io.isTTY`; a custom `io` without it counts as not a terminal.

<!-- [2026-12-25 10:50 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN -->
- **Sessions opened from an external system can have an app-set lifetime (SSO-HAN, migration 0036).** `issueExternalSession({ maxLifetimeSeconds })` (whole seconds, at least 60) sets one end time for the whole session family, stored in `user_sessions.family_expires_at`. Every `core.auth.refresh` copies it to the rotated row, so neither the refresh token nor the 30-minute access token outlives it; after it, refresh answers `AUTH_SESSION_REVOKED`. It can only shorten a session: the effective end is the earlier of `AUTH_POLICY` and this time. Left out, nothing changes (column `NULL`). The evidence of `core.auth.external` records the value. `refreshExpiresAt` takes an optional third argument (the family end) and `signSession` an optional `{ expiresAtSec }`; existing calls behave as before. Asked by open-ketoan S028-17 (two-hour sessions from the admin site).

<!-- [2026-12-25 10:41 PM Johnny Chu - Chu Hoàng Anh] I723 -->
- **`@bizcity/module-sdk` exports the entity, screen and document-type helpers (#723).** `defineEntity`, `field`, `defineScreen`, `defineDocumentType`, `registerDocumentType` and their types (`EntityDef`, `EntityInput`, `ScreenDef`, `ScreenInput`, `DocumentTypeDef`, `DocumentOp`). A module that declares an entity, a screen or a document type now imports only the SDK (SC-STD-7; open-kiot P1-11). Re-exports only: same functions as `@bizcity/platform`, no behaviour change. `registerDocumentType` still has its side effect (it registers the permissions of a document type when the module loads).

## [0.9.15] — 2026-12-25

<!-- [2026-12-25 08:45 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.15 -->
Over 0.9.14. Fixes entity keys whose module name has a hyphen (L-250): `defineEntity` accepted `tra-cuu.ho-so`, but the database checks of `entity_activities`, `entity_field_values` and `import_jobs` rejected it, so notes, task assignment, history and background import on such an entity failed with a 500. Also: drafts list who they can be handed to (`core.draft.candidates`, YC-L1-BL24-3). **One new core migration, `0035_platform_khoa_thuc_the_gach_ngang.sql`** (reversible, only relaxes three checks; skips tables an app has not created). No breaking API change; upgrade by changing the pins.

<!-- [2026-12-25 11:45 AM Johnny Chu - Chu Hoàng Anh] L-ENTITY-GACH-NGANG -->
- **Migration 0035: entity keys may have a hyphen in the module name (L-250).** The checks on `entity_activities.entity_type` (0009), `entity_field_values.entity_type` (0008) and `import_jobs.entity_key` (0020) now match `defineEntity` (`^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*# Changelog

). Existing rows are unchanged. **App that runs 0009 after its own migrations (`runLast`) must run 0035 after it too**, or 0009 recreates the old check (open-ketoan does this).

<!-- [2026-12-25 07:53 PM Johnny Chu - Chu Hoàng Anh] YC-L1-BL24-3 -->
- **Drafts: `core.draft.candidates` lists who a draft can be handed to (YC-L1-BL24-3).** `GET /api/v1/me/drafts/:id/candidates?permission=…` returns active users of the unit, other than the caller, who may do `permission` at the draft's place: the same check `core.draft.handover` makes, so a picker built on it never offers someone the handover will refuse. Only the owner can ask (anyone else gets NOT_FOUND). Returns id and name only; `q` searches name or email, `limit` ≤ 50, `truncated` when more may exist. Added to `DRAFT_ACTIONS`; additive.

## [0.9.14] — 2026-12-25

<!-- [2026-12-25 10:48 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.14 -->
Over 0.9.13. Adds an optional bank fee to `cash_transfer` (L1-13), so an app can record the fee a bank withholds when QR money arrives (open-ketoan BL-18 / UAT43). Also: an action refused for a missing permission now names that permission in the 403 and `defineDuty` checks `type` and `titleKey` when declared (L1-C23), `trust-scoreboard --run` stops when a test step needs a pg_dump container that is not running (TRUST-PG), and lesson receipts can be committed so a lesson reaches LL4 without CI. No new core migration, no breaking API change; upgrade by changing the pins.

<!-- [2026-12-25 10:37 AM Johnny Chu - Chu Hoàng Anh] L1-13 -->
- **Contracts:** `cash_transfer` accepts an optional `fee` (positive): the bank fee withheld when the money arrives. `totals.total` stays the amount that arrives; the sending side gives up `total + fee`. The core only states the fact; the expense account is the app's posting rule. Documents without it are unchanged (K1).

<!-- [2026-12-24 10:45 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP LL4 (ADR-0016 §8) -->
- **tools: lesson receipts can be committed, so a lesson can reach LL4 (verified) without CI.** `node tools/cong-bo-bien-nhan.mjs --tu <local ledger> <run_id>` copies a sealed test run from the gitignored local Evidence Ledger into `docs/trust/bien-nhan/`: only the manifest and the JUnit report, only a clean, fully passing `kind: test` run tied to a lesson (`--fl L-xxx`), scanned for secrets and machine paths. `kiem-loi-da-gap` reads that folder by default; `--check` rejects an edited run, a missing index or a private log. First receipts: the two BA-1 test files, so L-228…L-231 are now `verified` (they share those tests). <!-- [2026-12-24 11:38 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP LL4 --> Then the two BA-C4 test files: L-232 and L-242 are `verified` too (`silk.mjs loop`: LL4 6). <!-- [2026-12-24 11:44 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP LL4 --> L-233 follows with two open-ketoan runs (read with `--kho open-ketoan=<dir>`): LL4 7, every lesson that is at LL3. <!-- [2026-12-25 07:25 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP LL4 --> After their red/green controls (#977), L-211, L-212, L-213 and L-234 get receipts too: one passing run for each test file their row names (seven STAB files here, two BL-08 files in open-ketoan): LL4 11, again every lesson at LL3.

<!-- [2026-12-24 10:25 PM Johnny Chu - Chu Hoàng Anh] TRUST-PG -->
- **tools: `trust-scoreboard --run` also stops when a test step needs a pg_dump container that is not running.** A rubric test that reads `TEST_PG_CONTAINER` (today `T05.restore`) skips itself when `docker exec <container> pg_dump --version` fails, so the step was recorded SKIPPED: the first 0.9.13 run scored 92.4 instead of 98.4. The preflight now probes the container (`TEST_PG_CONTAINER`, or the default written in the test file), names the missing one and exits 2 before measuring; `--cho-phep-thieu` measures anyway.

## [0.9.13] — 2026-12-24

<!-- [2026-12-24 09:28 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.13 -->
Over 0.9.12. Ships the lane-2 public-surface work for apps: `@bizcity/web-shell` joins the public-surface snapshot (VFER-024 batch E, ADR-0025 D5b), ten `@bizcity/platform` / `@bizcity/contracts` names that open-ketoan already imports are declared public, and ADR-0026 sets one safe boundary for rich text in web-shell. Also: the app-migration receipt records the core commit of the bundle (L-238), `trust-scoreboard --run` stops when the lean-code analyzers are missing (L-239), and six lean-code findings are removed by splitting functions (no behaviour change). No new core migration, no breaking API change (`tools/api-surface.mjs --check`: 121 subpaths, 0 breaking); upgrade by changing the pins.

<!-- [2026-12-24 03:46 PM Johnny Chu - Chu Hoàng Anh] LEAN-L1 -->
- **Lean-code: six new findings in lane-1 code removed by splitting functions, no behaviour change.** `newCoreMigrations` and `receiptProblem` (release-migration receipt), `silkMetrics` (phase receipts) and `offerCarry` (workspace duty) now delegate to small helpers; error texts are unchanged. `kiem-lean-code` new findings 77 → 71.

<!-- [2026-12-24 02:03 PM Johnny Chu - Chu Hoàng Anh] TRUST-TOOLS (L-239) -->
- **tools: `trust-scoreboard --run` also stops when the lean-code analyzers are not installed (L-239).** A rubric step that runs `tools/kiem-lean-code.mjs` needs every devDependency of `tools/lean-code` (outside the workspace, so `pnpm install` does not install it); missing ones are listed with the `npm ci` command, exit 2, nothing measured. `--cho-phep-thieu` measures anyway. In 0.9.11 this step was recorded BLOCKED and nobody noticed.

<!-- [2026-12-22 03:54 PM Võ Hoàng] VFER-024 (ADR-0025 D5b) (đóng góp) -->
- **Public surface (VFER-024, ADR-0025 proposed; lane T reviews the list):** `@bizcity/web-shell` is now part of `docs/trust/be-mat-cong-khai.json`. The shared import scanner (`tools/lib/import-scan.mjs`) also follows `@bizcity/web-shell` imports and finds `.tsx` sources; 96 names the apps really import were added with their signatures, so a changed prop type now shows as `ĐỔI` in `node tools/be-mat.mjs --check`. `be-mat --ghi --chi-goi <package>` rewrites the entries of one package and keeps the reviewed entries of the others.

<!-- [2026-12-24 10:29 AM Johnny Chu - Chu Hoàng Anh] RECEIPT-CORE (L-238) -->
- **App-migration receipt records the core commit of the bundle (L-238).** `migration-app-tren-ung-vien --tgz <dir>` now takes `coreCommit` from `<dir>/release-manifest.json` (`source.commit`, marked `coreCommitFrom: "ban-ke"`) instead of the checkout the tool runs from; without a manifest it falls back to the checkout (`"checkout"`). `kiem-ban-phat-hanh` rejects a new receipt whose core commit differs from the bundle's; older receipts without `coreCommitFrom` are still bound by the sha256 of every package.

## [0.9.12] — 2026-12-23

<!-- [2026-12-23 02:36 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.12 -->
Over 0.9.11. A performance release for chains with thousands of stores: `core.duty.sync` writes in batches (10,000 places: first sync 27.7 s → 2.1 s, second 41.8 s → 1.1 s on the SCALE-10K workspace test, local measure). No new core migration, no contract change; upgrade by changing the pins.

<!-- [2026-12-22 11:04 PM Johnny Chu - Chu Hoàng Anh] SCALE-10K lát 2 -->
- **`core.duty.sync` writes in batches (SCALE-10K, slice 2).** Duties and their tasks are inserted 500 places at a time (`unnest`), three statements per batch instead of two or three per place. Same conflict rules: an existing duty is not created again, a due time once given is not moved, escalation fills only when empty. 10,000 places, measured from Windows against Postgres in Docker: first sync 27.7 s → 2.1 s, second sync 41.8 s → 1.1 s. The 43 workspace tests that call it pass unchanged.

<!-- [2026-12-22 10:56 PM Johnny Chu - Chu Hoàng Anh] SCALE-10K lát 1 -->
- **Test: one business day over 10,000 places (SCALE-10K, slice 1 of the 10,000-store test).** `packages/platform/test/scale-10k-workspace-day.test.mjs` builds 10,000 branches in 10 regions, creates the day's duties with `core.duty.sync`, and counts it with `core.workspace.day` for the head office (9,900 places to close, 100 off with a reason) and for one region (only its own 990). Each place is counted once. First measurement, from Windows against Postgres in Docker: sync 27.7 s, second sync 41.8 s (one row at a time), head-office count 1.4 s, region count 1.0 s. The time limit (60 s per step) catches quadratic growth, not a slow machine. `S10K_N` runs a smaller tree.

<!-- [2026-12-22 10:47 PM Johnny Chu - Chu Hoàng Anh] TRUST-PREFLIGHT (L-237) -->
- **tools: `trust-scoreboard --run` stops before running when the environment is incomplete (L-237).** It collects `TEST_DATABASE_URL` and every `requires.env` of the rubric; if any is missing it prints the variable and the checks that need it, and exits 2 without measuring. `--cho-phep-thieu` measures anyway (missing checks are SKIPPED, as before). Before this, a half-copied command ran for ten minutes and produced a low score.

## [0.9.11] — 2026-12-22

<!-- [2026-12-22 10:41 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.11 -->
Over 0.9.9. **0.9.10 was never published:** its draft failed the app-migration gate (core 0034 broke a new open-ketoan database, L-236), so it was withdrawn and everything in it ships here, listed under "From the withdrawn 0.9.10" below. Apps on 0.9.x move their pins straight up after reading the behaviour changes (marked below). New in 0.9.11: migrations can name the files they need (`after`), so an app that defers core 0010 no longer has to defer 0034 by hand; and the release check asks for the app-migration receipt. Signed like 0.9.9 (`release-manifest.json.sig`); the bundle carries `migration-app-receipt.json`.

<!-- [2026-12-22 09:53 PM Johnny Chu - Chu Hoàng Anh] BIEN-NHAN-MIG (L-236) -->
- **Release check asks for the app-migration receipt when a bundle has new core migrations (L-236, repeat of L-203).** `tools/migration-app-tren-ung-vien.mjs --tgz <dir>` now writes `<dir>/migration-app-receipt.json` (app, ref, commits, result, sha256 of every tgz). `tools/kiem-ban-phat-hanh.mjs` reads the migrations of the platform package whose `since` equals the bundle version; if there are any, it fails unless the receipt says ĐẠT and matches every package's sha256 (`--bien-nhan <file>` for a receipt kept elsewhere; `--chua-mig` before the gate has run: a missing receipt prints the command instead of failing, a wrong receipt still fails). The receipt is not in SHA256SUMS or the manifest, so the signature does not change; attach it to the Release. Re-checking an older bundle that had new migrations needs `--chua-mig` or its receipt. Before this, the gate only ran in `release.yml`, which never runs while Actions is locked, so 0.9.10 passed every local check with a broken 0034.

<!-- [2026-12-22 09:41 PM Johnny Chu - Chu Hoàng Anh] MIG-AFTER (L-236) -->
- **Migrations: a file can name the files it needs (`after`), and is deferred with them (L-236).** An entry in `migrations.meta.json` may list `"after": ["0010_….sql"]`. When an app defers one of those files (hook `deferred`) and it is not applied yet, the runner defers this file too and logs why (`theo 0010_… đang hoãn (…)`); this carries on down the chain. `pendingMigrations` follows the same rule, so the schema gate does not wait for a file the runner holds back on purpose. Core declares it for 0030, 0031, 0033 and 0034 (all on `entity_tasks` of 0010): an app that defers 0010 no longer needs to list each newer file — the 0.9.10 upgrade note for 0034 stops being needed from the next release. `bizcity migrate meta` checks `after` (an earlier file in the same folder). Declared in the meta, not in the SQL file, so applied files keep their checksum. Test: `packages/platform/test/mig-after.test.mjs`.

<!-- [2026-12-22 09:12 PM Johnny Chu - Chu Hoàng Anh] DONG-GOP -->
- **tools: `do-dong-gop.mjs` — đo PR nào thật sự đóng góp (read-only).** Mỗi PR đã merge được chấm bằng chính diff của nó: **góp** = thêm dòng L-xx mới vào `docs/LOI-DA-GAP.md`; **kế thừa** = mã, test hay tài liệu nhắc một bài học đã có trước PR (không tính CHANGELOG, CLAIMS, tệp sinh ở `docs/trust` / `docs/scoreboard`; trong test chỉ tính chú thích và tên test, vì test hay tự dựng dòng sổ giả); **chặn lỗi cũ** = thêm / sửa một test mà sổ ghi là chốt chặn của một lỗi đã có. Repo khác (open-ketoan, open-cake) đo bằng `--so docs/LOI-DA-GAP.md --ten <repo>`: chỉ nhận mã ghi rõ `open-silk L-xx` và chốt chặn `<repo>:<đường>`; sổ đưa vào là bản hiện tại nên mã cũ đã đổi số vẫn có thể bị tính nhầm. Ngày 20–22/12: open-silk 14 / 68 PR, open-ketoan 4 / 295 PR (từ 19/12). Test: `packages/platform/test/do-dong-gop.test.mjs`.

<!-- [2026-12-22 08:42 PM Johnny Chu - Chu Hoàng Anh] BA-C7 (ADR-0024) -->
- **Workspace (ADR-0024 amendment 5):** each sign and reopen has a confirmation code, its evidence receipt. `core.duty.get` shows `receipt: {evidenceId, hash, at}` on each decision a person made (`null` for recheck). The evidence notes now name the decision, revision and `inputHash` of the check, also on reopen. The closing card of `@bizcity/web-shell` shows the code ("Mã xác nhận") and reads the duty again after a sign or reopen, so the new code appears.

<!-- [2026-12-22 08:04 PM Johnny Chu - Chu Hoàng Anh] BA-C6 (ADR-0024) -->
- **Workspace (ADR-0024 amendment 4):** `core.workspace.day` counts one business day of a duty type over the places that should close it and that the chosen seat can see: clean, carried, blocked, waiting, recheck, and never created. The rules are those of `day` in the `bizcity_accountability@1` standard. The denominator is the app's `expected`, not what arrived. A schedule that cannot tell, names a place twice, or both opens and closes it, gives `measured: false` with the reason. `expected` may mark a place `off` with a reason: no duty is created for it, and the count lists it apart. Read only; no migration.

### From the withdrawn 0.9.10 <!-- [2026-12-22 10:41 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.11 — 0.9.10 không phát hành, gộp vào 0.9.11 -->

<!-- [2026-12-22 08:07 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.10 -->
Over 0.9.9: apps on 0.9.x move their pins straight up after reading the three behaviour changes below. Signed like 0.9.9 (`release-manifest.json.sig`). Carries the lane 2 UI work open-ketoan waits for (PHASE-008 SUC-02, SUC-04, SUC-06a; shared filters by role BL-28; VFER-024 focus fixes and browser tests), reviewed under L1-15, with one fix from that review (`promptDialog({ danger })` and Enter); the Workspace amendments 1–3 (ADR-0024: a remainder needs a taker, escalation, business day per place, one account per person; core migration 0034); `allowedScope` (L-227); and the Failure Ledger ↔ Trust Silk links. **Behaviour changes:** `allowedScope` removes only the denied place and throws `NOT_READY` instead of answering empty (L-227); `carryForward` needs a taker (`core.duty.carry` / `core.duty.claim`); an account linked to two people in `WORKSPACE_ROSTER` can no longer sign (`WS-PERSON-AMBIGUOUS`). `ActionDef.icon` of `list-actions` widened from `string` to `ReactNode`: code that reads it as a string must change.

<!-- [2026-12-22 09:33 PM Johnny Chu - Chu Hoàng Anh] L-236 -->
> **Upgrade note — core migration 0034.** `0034_platform_chuyen_tiep.sql` adds columns to `entity_tasks`, the table of core 0010. In 0.9.11 the file declares `after` 0010 and 0033, so an app that defers core 0010 (open-ketoan defers 0010, 0030, 0031, 0033) gets 0034 deferred with them, with no change on its side (L-236). The 0.9.10 draft lacked this and stopped `db:migrate` / `db:seed` at `relation "entity_tasks" does not exist`.

<!-- [2026-12-22 05:29 PM Võ Hoàng] VFER-024 (đóng góp) -->
- **@bizcity/web-shell — fix: first focus of `confirmDialog` / `alertDialog` (VFER-024).** The dialog opened with focus on its title, so Enter did nothing until the user tabbed to a button. A dialog without a field now focuses the button marked `data-dialog-autofocus`: the confirm button of an ordinary confirm (Enter confirms at once), the Cancel button of a `danger` confirm (WAI-ARIA alertdialog: the least destructive action; Enter cancels, never confirms) and the Close button of an alert. `promptDialog` still focuses its field; the Tab trap and the return of focus on close are unchanged. Found by the real-input browser tests; the `todo` case is now a real test, plus a static test.
- **@bizcity/web-shell — fix: `SplitPane` separator takes focus on mouse press (VFER-024).** `onPointerDown` called `preventDefault()`, which also blocked focus, so after clicking the separator the arrow keys did nothing. The separator now focuses itself on press; dragging is unchanged.

<!-- [2026-12-22 03:58 PM Võ Hoàng] VFER-024 (ADR-0025 D4) (đóng góp) -->
- **@bizcity/web-shell (tests only, VFER-024, ADR-0025 proposed):** visual comparison, warning only. Three small baselines for Windows (dialog, document header, attachments; 15 KB in total) in `test/anh-moc/win32/`; differences are counted on a canvas in the same browser, no image library. Above 0.5 % of pixels the run prints a warning and still passes; a missing baseline for another operating system is a warning too. `chay.mjs --ghi-anh-moc` rewrites the baselines on purpose (200 KB per image, 1 MB in total).

<!-- [2026-12-22 03:46 PM Võ Hoàng] VFER-024 (ADR-0025 D5) (đóng góp) -->
- **Owners per web-shell component (VFER-024, ADR-0025 proposed):** `docs/ui/CHU-THANH-PHAN.json` names an owner for each of the 55 `.tsx` files of `@bizcity/web-shell` (lane I by default; the parts changed in PHASE-008 SUC-02, SUC-04, SUC-06a and BL-28 to Võ Hoàng, `H-Joyy`). `.github/CODEOWNERS` (new) carries the rows with a known GitHub account and is generated from the table. `node tools/kiem-chu-thanh-phan.mjs` warns (CTP-1…5) and does not block; `--write` regenerates the CODEOWNERS block.

<!-- [2026-12-22 03:42 PM Võ Hoàng] VFER-024 (ADR-0025) (đóng góp) -->
- **@bizcity/web-shell (tests only, VFER-024 = open-ketoan PHASE-047, ADR-0025 proposed):** browser tests with real input. `test/trinh-duyet/` holds a small DevTools Protocol driver over Node's built-in WebSocket (no dependency): trusted mouse, keys and typing, viewport, screenshots, accessibility tree, file inputs. New cases for `DialogHost`, `SplitPane`, `DocumentHeader` and `AttachmentPanel`; the `thu-vfer` and `thu-luoi-dong` scenarios now use real input. `node packages/web-shell/test/trinh-duyet/chay.mjs` records one `web-shell-browser` run in the Evidence Ledger (`LOCAL_ONLY`); no browser ⇒ `SKIPPED`, never `PASS`. Not part of `pnpm test`. Two behaviours seen only with real input are `todo` cases for the component owners: a plain confirm opens with focus on its title, so Enter does not confirm until Tab; clicking a `SplitPane` bar does not focus it, so arrow keys do nothing after a click. No runtime code changed.

<!-- [2026-12-22 02:48 PM Johnny Chu - Chu Hoàng Anh] L1-15 -->
- **@bizcity/web-shell (fix):** `promptDialog({ danger: true })` no longer confirms when the user presses Enter in its text field; a dangerous confirm or prompt is confirmed only by clicking its button. Before, the one-field form was still submitted by Enter even though the button was no longer a submit button. New helper `submitConfirms(req)`.

<!-- [2026-12-22 01:21 PM Johnny Chu - Chu Hoàng Anh] BA-C5 (ADR-0024) -->
- **Workspace (ADR-0024 amendment 3, behaviour change):** when the app's staff list (`WORKSPACE_ROSTER`) links one account to two people, that account can no longer sign, reopen, hand on a remainder or close it (`WS-PERSON-AMBIGUOUS`), and coverage marks both people `PERSON_AMBIGUOUS`. These steps now write the person into their evidence (`notes.person`: `one`, `none`, `unknown` or `not_connected`). An account not on the list, or a list that cannot answer, does not stop the step. No migration.

<!-- [2026-12-21 09:32 PM Johnny Chu - Chu Hoàng Anh] FL-SILK -->
- **Failure ledger:** lessons and Trust Silks can be read from either side. A ledger row names its silk (`trust.<name>`), the generated silk lists the row, `kiem-loi-da-gap --tra` returns `trust_silks` and `--silk <id>` returns the lessons. A silk id that does not exist fails `--check`. Two lessons added: L-233 (UAT49, open) and L-234 (BL-08, fixed in open-ketoan #2379).

<!-- [2026-12-22 02:00 PM Võ Hoàng] PHASE-008 SUC-06a (đóng góp) -->
- **@bizcity/web-shell `dock-kit`, `nav-kit`, new `page-header-bar` (additive, PHASE-008 SUC-06a = open-ketoan S047-50):** hooks so an app can move its tab / dock / menu / page header onto the core without losing features. `openTab` takes `evict: false` (a full list stays as is so the app can ask) and `meta`; new pure `isTabsFull`, `parseTabs`, `mergeTabs`. `TabWorkspace` props are now the named `TabWorkspaceProps` and add `confirmFull(pending, tabs)` (ask which tab to close before going over `max`; `null` goes back to the tab in view), reload when `storeKey` changes, `remote` (`TabRemote`: read when this machine remembers no tab, merge, then save after `remoteDelay`), `metaOf`, `status` (`TabStatus`: a text chip with reason and next step, not colour only; `blocked` shows the reason instead of the screen, `renderBlocked` to draw it), `showCode`, `showCloseOthers`, `onTabsChange`, and ← → Home End between tabs. G9: `DraftKeeper`, `localDraftKeeper`, `DockProvider` `drafts`, `useKeptDraft(key, value)` keep a dialog that is being filled across a reload; the core knows only the key and the value. `SideNav` takes `width`, `onResize`, `minWidth`, `maxWidth` (a separator handle: drag or ← →); new `clampWidth`. `PageHeaderBar` (`PageHeaderBarProps`, `PageHeaderBarIcons`, `PAGE_HEADER_BAR_CSS`, `PageHeaderBarStyles`): one row of icon buttons with `aria-label` / `title`, export and columns slots, title and organisation name shown only when printing; `PageHeader` is unchanged. New messages `tabs.close_others_title`, `tabs.next`, `tabs.blocked_close`, `nav.resize` (vi + en). Without the new props nothing changes (K1).

<!-- [2026-12-22 11:33 AM Võ Hoàng] PHASE-008 SUC-02 (đóng góp) -->
- **@bizcity/web-shell `list-actions` (additive, PHASE-008 SUC-02 = open-ketoan S047-46):** G3 `CreateMenu` (split "Add ▾": the text part creates the primary kind, the arrow lists the other kinds; kinds the user may not create are hidden) and `StatusChip` (one chip "Status: value (count)", values needing attention carry `bz-statuschip-warn`), with pure `createMenuParts`, `currentStatus`, `statusText`. G4: one selection rule — `selectionAfter` (filter applied or reload ⇒ clear; rows that left the list ⇒ leave the selection), `pruneSelection`, `toggleSelection`, `selectAllIds` and the hook `useSelection(rows, key, { resetOn })`. Slots so an app keeps its own look: `ActionDef.icon` takes an element, `ActionDef.className`; `ListToolbar` `start` / `className` / `renderAction`; `RowActionMenu` `primary` / `primaryOpensMenu` / `trigger` / `children` / class props / `anchor: 'end'` / `stayOpenWithin` / `closeOn` / `closeOnScroll`; `BulkActionBar` `label` / `clearLabel` / `clearFirst` / `clearClass` / `children` / `className` / `renderAction`. Props types are now named (`ListToolbarProps`, `RowActionMenuProps`, `BulkActionBarProps`). New strings `act.create`, `act.create_more`, `act.status` (vi + en). Nothing changes when the new props are not passed.

<!-- [2026-12-22 09:02 AM Võ Hoàng] BL-28 (đóng góp) -->
- **Platform + @bizcity/web-shell (additive, open-ketoan BL-28 / UAT80):** a shared saved filter can be limited to roles. `core.views.shared.save` takes optional `roles` (role keys, sorted and de-duplicated, at most 20; unknown keys give `VALIDATION_ERROR` on `roles`); an empty or missing list keeps today's behaviour (everyone in the scope). `core.views.shared.list` returns `roles` on every item and only lists a role-limited filter to a caller holding one of those roles: the primary role, an extra role assignment still in force, or the base role of a tenant role. API keys and people outside the tenant only see filters without roles. Callers with `settings:write` still see every filter, so they can manage them. The `saved-views` value type accepts `roles`. Web-shell: `SharedView.roles`, `RoleOption`, `sharedRolesLabel`, `SharedRolePicker`, and `SharedRolesProvider` (the app loads its role list once; every `SavedViews` below it shows "Only for roles" when saving a shared filter and a role tag on the list). Without the provider, nothing changes. A shared filter still stores only the filter string, so each person sees figures within their own permissions.

<!-- [2026-12-21 11:17 PM Johnny Chu - Chu Hoàng Anh] L-227 -->
- **Platform (authorization, behaviour change, L-227):** `allowedScope` no longer answers with an empty list when it means something else. A deny at one branch, warehouse or unit removes that place only (before: everything). A branch holding a denied warehouse is removed whole. If the unit tree cannot answer, it throws `NOT_READY` with `WS-SCOPE-SOURCE-UNAVAILABLE`. "The whole tenant except some places" is refused with `VALIDATION_ERROR`: use `workspaceWhere`. Without a deny, answers are the same. The pure `scopeOf` is unchanged.

<!-- [2026-12-21 07:40 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a -->
- **Runner:** `// @bizcity-impact imports <dir>` names the directory a computed `import(variable)` loads from, so the file is no longer `broad`; the edge is the directory plus every code file under it, followed through their imports. Not in the tree ⇒ still `broad`.
<!-- [2026-12-21 10:12 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024) -->
- **Workspace (ADR-0024 amendment, behaviour change):** a duty can be signed with `carryForward` only after someone has taken the remainder. New `core.duty.carry` offers it to a seat with a reason and a new due time, the receiver takes it with `core.duty.claim`, and `core.duty.settle` closes it when the check no longer reports the difference. Before, signing closed the task and the difference belonged to nobody. New reasons `WS-CARRY-NOT-ACCEPTED`, `WS-CARRY-NOT-SETTLED`; `carry` in a duty and in a queue item. Core migration 0034 (four columns on `entity_tasks`; no existing row changes).
- **Workspace:** `defineDuty({ escalateRole })`: an overdue duty, or its remainder, moves up through `core.task.escalate`. Coverage reports `NO_ESCALATION` when no role is declared or nobody holds it above that place; the contract kit notes `WSK-ESCALATE`.
- **Tasks (fix):** `core.task.mine` and the workspace queue no longer lose a person's work behind other people's; `core.task.mine` returns `truncated`. `core.task.escalate` steps over tasks nobody can receive instead of stopping at the first 200.
<!-- [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) -->
- **Workspace (ADR-0024 amendment 2):** the business day follows each place. The app provides the port `WORKSPACE_CALENDAR` (time zone and cut-off per place); a desk then opens on the day of the chosen seat, and a duty without its own hour is due when that day ends, instead of at midnight. `context.calendar` says which rule was applied. When the calendar cannot answer, blocks say `WS-CALENDAR-UNAVAILABLE` instead of showing figures of a guessed day, and `core.duty.sync` counts `withoutCalendar`. Modules stamp their records with `placeDay` (also `businessDayOf`, `businessDayStart`). **Without the port nothing changes** (Vietnam, 00:00). No migration.
<!-- [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 (đóng góp) -->
- **@bizcity/web-shell (additive, VFER-026 #882 / VFER-027 #883 / VFER-028 #884):** `form-kit` `Modal` can protect unsaved input. `dirty?: boolean` (the app knows), or `trackDirty?: boolean` (the core marks the dialog dirty on the first input / change in its body; search boxes, grid filter rows, pickers, nested dialogs and `[data-no-dirty]` do not count; `viewAgain` clears it). While dirty, Esc and a backdrop click go through `closeDecision` and keep the dialog open with a footer hint (`modal.dirty_hint`); ✕ / Exit still close, or ask "Discard changes?" with `confirmDialog` when `askOnClose` is set. New hooks: `bodyProps` / `bodyRef` / `footProps` (app handlers run after the core ones), `buttonClass { primary, secondary }` for the built-in Edit / Exit / Save-and-close buttons, `className` / `maskClassName` added to the core classes, `titleWrap`. `isTopDialog(el)` and `DIALOG_ATTR` (`data-bz-dialog`, value `"min"` = minimized): app sheets that carry the attribute and core modals agree on which one takes Esc. New helpers `isDialogEdit`, `modalCloseAction`. `promptDialog` takes `minLength` (counted after trimming; until met the confirm button is disabled, Enter does nothing, a hint says how many characters are missing, i18n `dlg.min_length`) and `danger` (red confirm button that Enter does not press); `promptShortBy` exported. Nothing changes when the new options are not passed: markup and behaviour stay the same.

## [0.9.9] — 2026-12-21

<!-- [2026-12-21 10:50 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.9 -->
Over 0.9.8: apps on 0.9.x move their pins straight up. Signed like 0.9.8 (`release-manifest.json.sig`). Carries the lane 1 work for open-ketoan: optional contract fields `internalPurpose`, `shiftCode`, `bankStatementLineSchema`, `originalLineRef` and `collectionId`; role assignments by the hour and with an amount limit (core migrations 0028, 0029); document authorization with separation of duties and evidence (L1-03, L1-05); server-side field masking (L1-06); tasks given to a seat with escalation (core migrations 0030, 0031); the Failure Ledger tooling; and the Workspace Framework (WSF-1, core migration 0033). Note: `ActionContext.authz` is a new required member (L1-03); code that hand-builds a fake context must add it.

<!-- [2026-12-21 09:13 PM Johnny Chu - Chu Hoàng Anh] L-224 -->
- **Testing:** `bizcity-evidence compare` and `gate` no longer merge same-named cases of different files on Node 22, whose JUnit report names no test file. The file is taken from the command when it names exactly one; otherwise the comparison is `UNKNOWN` instead of `CLEAR`.

<!-- [2026-12-21 08:35 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) -->
- **Workspace Framework v1 (ADR-0024, contract `opensilk_workspace@1`):** an app declares desks, data sources, duties and checks; the core supplies the seat, scope, queue, handover, signature with evidence, and coverage. Off unless `createServer({ workspace: true })`. Core migration 0033 (three tables, eight columns on `entity_tasks`; no existing row changes). Guide: `docs/guides/WORKSPACE.md`; sample: `templates/workspace-app`.
- **Platform (actions):** `seat: 'required' | 'optional'` on an action lets a right held only at one place open it, and makes the handler limit itself to that place or fail. Header `x-bizcity-seat`. Actions without it are unchanged. New `workspaceWhere` for an app's own lists, totals, search and files.
- **Platform (scope):** the workspace reads (`workspaceWhere`, desk sources) tell an unavailable unit tree apart from "no right", and a deny rule at one branch removes only that branch. The older `allowedScope` is unchanged and still has both limits: correcting it would change what existing tenants see.
- **Web shell:** `createWorkspaceSession` (clears the screen on a change of seat, person or validity and drops late answers), `WorkspaceDesk`, `SeatSwitcher`, `WorkQueue`, `ClosingCard`, `DeskPreview`.
- **Testing:** `@bizcity/testing/workspace` and the command `bizcity-workspace check`.

<!-- [2026-12-21 11:52 AM Johnny Chu - Chu Hoàng Anh] L1-12 -->
- **Platform (ADR-0023):** unfinished documents are kept on the server, per person (`core.draft.save / mine / get / discard / handover / accept`, `DRAFT_ACTIONS`, core migration 0032). Versioned, the place is fixed at the first save, a changed source is reported, and a handover moves the draft only when the other person accepts. A draft is not a document: no number, stock or ledger. New `canUserDo(tenantId, userId, permission, place)` asks whether another user may do something at a place.
<!-- [2026-12-21 09:37 AM Johnny Chu - Chu Hoàng Anh] L1-09 -->
- **Platform (workflow):** three conditions for cases that need follow-up, all optional in a workflow file. `requires: [evidence]` needs evidence references, `requires: [no_open_items]` refuses while `doc.openItems` is not 0, and `other_than: [verb]` needs someone other than whoever did that step (`doc.performedBy`). A refused transition names everything still missing in one error (`details.missing`). `allowed()` ignores the input conditions so buttons still show.
<!-- [2026-12-21 09:07 AM Johnny Chu - Chu Hoàng Anh] L1-08 -->
- **Platform (ADR-0022):** a task given to a seat can carry an escalation role (`escalateTo`, core migration 0031). `core.task.escalate` moves overdue ones, once, to the nearest level up the unit tree where someone holds that role, and records the reason in the history. The master-data port may now return a unit `path` for a branch.
<!-- [2026-12-21 09:18 AM Johnny Chu - Chu Hoàng Anh] L1-14 -->
- **Trust Silk (`trust.authorization`):** three more cases tied to tests — a refusal names the step that stopped it (new test), an assignment ends at the exact minute (L1-C01), the authority used at signing is read back (L1-C04). No invariant or oracle change.
<!-- [2026-12-20 11:31 PM Johnny Chu - Chu Hoàng Anh] L1-07 -->
- **Platform (ADR-0022):** a task can be given to a seat — a role at a scope — instead of one person (`core.task.create` `seat`, core migration 0030). Whoever holds that role there now sees it in "My tasks" and can close it; `dueAt` sets an hourly due time. Task output `assignee` is now nullable.
<!-- [2026-12-20 10:33 PM Johnny Chu - Chu Hoàng Anh] L1-05 -->
- **Platform (ADR-0021 D5):** every decision made through `authorizeDocument` / `ctx.authz.require` inside a write action is stored in that action's evidence (`audit_logs.after_data.authz`), on success and on refusal: the assignment used at that moment (role, scope, validity, limit) and the engine's steps. New `explainDocument` answers "why can / cannot" without writing; asking about another user needs `users:write`.

<!-- [2026-12-20 09:42 PM Johnny Chu - Chu Hoàng Anh] L1-13 -->
- **Contracts:** `cash_transfer` accepts an optional `shiftCode` (1–64 characters): the sales shift the money was handed over from. Documents without it are unchanged.
- **Contracts:** new `bankStatementLineSchema` / `BankStatementLine` for one imported bank statement line (`bankCode` + `txnRef` identify it). The core stores nothing; import and matching belong to the app.
<!-- [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 -->
- **Platform (ADR-0021 D3):** a role assignment can carry `amountMax` (`core.roles.assign`, core migration 0029). It caps permissions whose operation is `approve`, on document checks that run the engine; the effective limit is the smaller of the rule's and the assignment's, any live assignment that passes still allows, a document without an amount is refused while a limit applies, and the refusal names the largest limit held. Assigning again with a different limit is a conflict (revoke first). Someone whose own approval is capped cannot grant a higher or unlimited one, through an assignment, a primary role (create, invite, change) or a tenant role rule. Assignments without a limit behave as before.

<!-- [2026-12-20 08:20 PM Johnny Chu - Chu Hoàng Anh] L1-02 -->
- **Platform (ADR-0021 D1):** role assignments by the hour. `core.roles.assign` accepts optional `validFromAt` / `validUntil` (core migration 0028); the grant ends at that instant, also for a warm permission cache. An expired assignment no longer blocks granting it again: it is revoked and a new one is written. Additive (K1).
<!-- [2026-12-20 09:23 PM Johnny Chu - Chu Hoàng Anh] L1-06 -->
- **Platform (server-side field masking):** closes two leaks of a column the viewer may not see — the list totals row summed it, and search could probe it. Filtering or sorting by such a column is now refused with `FORBIDDEN` (the page cursor carried its value). New: `maskFields(value, rules, viewer)` in `core/field-mask` for documents with lines and hand-written routes, and `measurePermissions` on `defineReport` (a measure without permission is left out of columns, rows, totals and exports).
<!-- [2026-12-20 11:26 PM Johnny Chu - Chu Hoàng Anh] BL-03 -->
- **Contracts:** `payments[]` and `customer_payment` accept an optional `collectionId` (1–64 characters) naming one receipt or refund of money, so an app can tell that two documents report the same money. The core only checks the shape. Documents without it are unchanged. Additive (K1).

<!-- [2026-12-20 09:40 PM Johnny Chu - Chu Hoàng Anh] FL-XR, FL-GROW -->
- **Failure Ledger (tools):** `*.test.ts` / `*.spec.ts` / `.tsx` references now count as P2 evidence, are indexed, searched and checked by `--app`. A reference to another repository is written `repo:path` and resolved only against repositories given with `--kho`, by exact path. `--so-bang-chung` reads receipts from the Evidence Ledger (`bizcity_verification_run@1`). A PASS older than a FAIL or UNKNOWN run of the same test no longer makes a lesson `verified`.
- **Failure Ledger (tools):** `--tang-truong` reports daily growth next to Business and Trust Silk counts, recomputed from git; `--ghi-lich-su` appends to `docs/trust/failure-ledger-growth.jsonl`.

<!-- [2026-12-20 09:21 PM Johnny Chu - Chu Hoàng Anh] L1-12 (#815) -->
- **Contracts:** ledger intake lines (goods and stock) accept optional `originalLineRef: { docKey, lineKey }`, the line of an earlier document that this line returns or adjusts (#815). The schema only checks the shape; whether that line exists is the app's intake check. Additive (K1).

<!-- [2026-12-20 08:40 PM Johnny Chu - Chu Hoàng Anh] L1-03 -->
- **Platform (ADR-0021 D2 + D4):** a permission can declare `separation: 'not_creator'` (core or module manifest). On a stored document the engine then refuses its maker (`createdBy`, plus `alsoMadeBy`) with `AUTHZ-SEPARATION`; a missing maker is refused, API keys cannot be the second person, and no rule or role turns it off. New: `authorizeDocument` / `requireDocument` and `ctx.authz.require(permission, resource, purpose?)`, which run the engine even for tenant-wide permission holders. Nothing changes for permissions that do not declare separation or handlers that do not call the new API.
  - API snapshot: `ActionContext.authz` is a new required member. Only the core builds `ActionContext`; code that hand-builds a fake context (for example in tests) must add it.
<!-- [2026-12-20 08:25 PM Johnny Chu - Chu Hoàng Anh] L1-11 (#849) -->
- **Contracts:** `cash_transfer` accepts optional `internalPurpose` (`funding` | `settlement`). Omitted means `funding`, as before (#849). Additive (K1).

## [0.9.8] — 2026-12-20

<!-- [2026-12-19 11:09 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.8 -->
Additive over 0.9.7: apps on 0.9.x move their pins straight up. Signed like 0.9.7 (`release-manifest.json.sig`). The Platform tooling pin moves from `d4570b76` to `0338dee5`. Carries the optional `sourceRef.version` in the ledger intake schema (#843), `silk.evolve` in the CLI, and the Adaptive Test Memory work in the runner (`--impact`, `--select`, `shadow`, `--fingerprint`, `--reuse`, `--reuse-check`); nothing in the runner is on by default.
<!-- [2026-12-20 12:59 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.8 — gộp ATM-7a, ATM-7c, L-160; sửa câu về ghim Platform -->
<!-- [2026-12-20 11:27 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.8 — gộp #850–#856 -->
Two security fixes change timing only: password reset requests and self sign-up answer before the account work finishes, so a test that reads the token or the new user right after the call must wait for it.

<!-- [2026-12-20 11:02 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7b -->
- **Runner:** `run --batch N --retry-of <run>` now works on a run made with `--shadow-since`, without repeating those flags. The retry keeps the proposal of the original run. It was refused before, with a message that blamed `--prioritize`.
<!-- [2026-12-20 11:00 AM Johnny Chu - Chu Hoàng Anh] L-223 -->
- **Security (platform):** `core.auth.register` (self sign-up, off by default) now answers before any work that depends on the account, like `core.auth.password.forgot`. The new user, the audit entry, the notification and the mail follow in their own transaction, so they may appear a moment after the response. (L-223)

<!-- [2026-12-20 09:17 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 -->
- **CLI:** `bizcity phase scoreboard PHASE-nnn [--evidence <ledger> | --report <vitest json>] [--write | --check]` generates the scoreboard of any phase from its checklist and real test results. It is the open-ketoan generator moved to the core, with the same `scoreboard.json` format, plus verified `bizcity-test` runs as a source. PHASE-007 is the first core phase to use it. `phase scoreboard PHASE-009 --cohort …` is unchanged.
<!-- [2026-12-20 09:09 AM Johnny Chu - Chu Hoàng Anh] L-221 -->
- **Security (platform):** `core.auth.password.forgot` now answers before any work that depends on the account: the user lookup, token, evidence and mail run after the response in their own transaction. The answer itself is unchanged. An app or test that reads the token right after the call must wait for the mail (L-221).

<!-- [2026-12-20 01:05 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-10 -->
- **CLI:** `bizcity tool run silk.maturity` computes a maturity level (M1 Mapped to M5 Adaptive) for every Silk from evidence: Silk checks, the Evidence Ledger and intake receipts. `silk.maturity.report` prints it as Markdown, and `silk.bind` links a rule to an existing test case or check. `bizcity phase scoreboard` has six new rows read from `silk.maturity` receipts. UNKNOWN, stale or skipped evidence never counts as a pass. M5 needs two closed loops with a follow-up after at least 3 days (Q009-19). The Platform pin moves to bizcity-platform #304. <!-- [2026-12-20 09:27 AM Johnny Chu - Chu Hoàng Anh] Q009-19 -->
- **CLI:** value flags of every allowlisted `tool run` operation now reach the tool; a test covers the whole list.

<!-- [2026-12-20 12:56 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7b -->
- **Docs:** shadow selection measured on five past fixes undone one at a time: the test that catches each regression was proposed in 5 of 5. Two Linux runs each missed one unrelated failing file (a clone without tags; a timing assertion, L-220), so the zero-missed bar is not met and full runs stay the rule (ATM-7b). **Fixed (test only):** the password-reset timing test compares medians instead of means, with the same 40 ms limit, so one slow call on a busy machine no longer fails it (L-220).

<!-- [2026-12-20 12:14 AM Johnny Chu - Chu Hoàng Anh] L-160 -->
- **Runner:** a node:test file whose process died natively (for example `0xC0000409` on Windows or SIGSEGV) is now reported as `FILE_CRASHED` with its exit code instead of `FILE_FAILED`. The run is still FAIL and is never retried automatically (L-160).

<!-- [2026-12-19 11:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c -->
- **Runner:** `bizcity-test run --shadow-since REF --impact --select` (opt-in) runs only the proposed files. Deferred files are UNKNOWN, so the run is never a PASS (exit 3 when every selected file passed); an unsure proposal or a global change runs the full scope. `bizcity-test shadow` pairs each such run with a full run of the same commit (ATM-7c). Release gates are unchanged.

<!-- [2026-12-19 11:44 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7a -->
- **Runner:** `bizcity-test shadow` summarises the recorded shadow runs: which ones count and why, failing files, files the proposal would have missed; with no failing file the missed rate is UNKNOWN. A recorded shadow run now keeps `--impact` in its command (ATM-7a). Measured on three consecutive real platform pull requests replayed on the current core: 3 of 3 runs counted, 54.6 % of the files proposed, 2 failing files, 1 missed. The missed file died without output and passed 4/4 when retried at the same commit; a native Node crash on Windows (L-160) is suspected, not proven. Two failing files are too few to judge safety. **Fixed (test only):** `sync-pull.test.mjs` no longer fails when another test holds a transaction on the same Postgres server (L-219).

<!-- [2026-12-19 11:05 PM Johnny Chu - Chu Hoàng Anh] S048-8 #843 -->
- **Contracts:** ledger intake `sourceRef` accepts an optional `version` (integer ≥ 1): the version of the source document when the event was submitted (#843, proposed by open-ketoan PHASE-048). Traceability only: it is not used for posting and never blocks intake; omitted means unknown. `payroll` shares the schema. Existing senders are unaffected.

<!-- [2026-12-19 09:41 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c -->
- **Runner:** `bizcity-test run --reuse` records what the evidence cache did (`reuse_eligible`, `reuse_hits`, `avoided_worker_ms`, `reuse_lookup_ms`, misses by reason), and the new `--reuse-check` runs everything and compares it with the results that would have been reused; a false hit turns `--reuse` off in that ledger until a clean cross-check. **Fixed:** fingerprints now cover global files (package manifests, `tsconfig`, SQL, the runner), and a source run whose commit changed midway is never reused. Measured on `packages/platform` (one commit, shared machine, one series): full runs 818 s and 863 s, `--reuse` 244 s with 167 of 213 batches reused; the cross-check found 0 false hits in 167. That cross-check ran on the same commit, so it shows the results repeat, not that fingerprints cover every input of a later change. None of these runs is a full PASS (11 undeclared skips).

<!-- [2026-12-19 08:33 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b -->
- **Runner:** `bizcity-test run --reuse` does not run a batch whose fingerprint matches a verified passing child run in the same evidence ledger (clean tree, complete indexed evidence, per-file results without skip / todo), unless a run with that fingerprint ever failed (ATM-6b). Such batches are `REUSED_VERIFIED` and point at the source run; the run is never a full PASS and `inspect --require-full` refuses it. Measured on `packages/platform` (same commit, same machine, no edit — the best case): full `--fingerprint` run 852 s, two `--reuse` runs 316 s and 329 s (they overlapped, so both are slower than alone) with 158/213 batches reused each — the other 55 ran: 32 broad, 6 with skipped cases, 17 whose source child run recorded a dirty area; all BLOCKED by 11 undeclared skips in 6 files, none full. One pair on a shared machine, not a benchmark. Hit rates across real PR series are not measured yet (ATM-6c).

<!-- [2026-12-19 07:55 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a -->
- **Runner:** `bizcity-test run --fingerprint` records in each child run `recipe.test_digest`, `recipe.config_digest` and `source.source_digest` (every repository file the batch's tests reach), using fields `bizcity_verification_run@1` already defines (ATM-6a). A batch whose area is not fully known has no source digest. `recordCommand` takes `digests`; what is unknown stays in `recipe.missing`. Measured: 181/213 test files of `packages/platform` and 32/594 of Open Kế toán get a source digest. Nothing is reused yet.

<!-- [2026-12-19 07:37 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-9 -->
- **CLI (Silk Completion Gate):** new allowlisted operation `silk.evolve` (`--id`, `--rule` repeatable, `--kind`, `--origin`, `--contributor` / `--from` repeatable, `--task`): EVOLVE an existing Silk by command instead of by hand. It adds the next rule after the last row, bumps the minor version, records commit, contributors, History and Credits, refuses a rule whose source is missing at HEAD (the Silk file stays as it was), and with `--task` writes `docs/silk/intake/<task>.evolve.<id>.json`. No network, no commit. The Platform tooling pin moves from `d4570b76` to `0338dee5` (bizcity-platform #299 `silk evolve`, plus docs-only #300 #301); the managed AGENTS block is unchanged.

<!-- [2026-12-18 11:12 PM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD — chuẩn chung -->
- **Docs:** every phase must have a scoreboard (owner, 2026-12-18): `docs/phases/SCOREBOARD-PHASE.md` — score = 40% checklist slices + 60% acceptance cases, results taken from real test reports / Evidence Ledger, `NOT RUN` never counts as passed, generated from `CHECKLIST.md` + `scoreboard.json` (mapping only, no second status store). Different scope from the repo-level `docs/scoreboard/`.

<!-- [2026-12-19 07:26 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-5a -->
- **Runner:** `--impact` reads the repository tree once (`git ls-files`) instead of probing the disk for every path: 0.76–1.1 s ⇒ 0.27–0.33 s on `packages/platform`, 4.0 s ⇒ 1.5 s on Open Kế toán, same results (ATM-5a). Files git ignores are no longer edges. `plan.json` records `analysis_ms` outside the proposal digest. No disk cache yet: measured, it would save about one second on a run of several minutes.

<!-- [2026-12-19 07:14 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b -->
- **Runner:** with `--impact`, code files a Trust Silk names (verifier scripts) are roots of the import walk too: a change the verifier reaches proposes the Silk's tests, with the reason `trust.x@v ⇐ import: …` (ATM-4b). Every proposed file must carry a reason, or the plan fails. Measured: Open Silk's 30 Trust Silks name no code file, and Open Kế toán's one verifier imports only installed packages, so this adds no test on either repository today.

## [0.9.7] — 2026-12-19

<!-- [2026-12-19 04:18 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.7 -->
Additive over 0.9.6: apps on 0.9.x move their pins straight up. Signed like 0.9.6 (`release-manifest.json.sig`). Same Platform pin (`d4570b76`). Carries the CLI fixes that let apps run the Silk Completion Gate end to end (`tool run silk.new --contributor/--from`, `silk.gate --pr-body`, `intake.start --assets`, `silk.shadow --business-path`), the SCG-8 rows in `phase scoreboard` with the new `silk.kpi` operation, and the i18n work of PHASE-008 (VFER-014…019: translatable labels, module messages, English error texts, locale-aware numbers, switching language without reload). It also carries the core refresh of table statistics after a large import (ADR-0020), test run-logs kept out of the repo (L-216) and a stricter failure-ledger check (L-215), and the test runner's impact area for shadow selection (ATM-4a, advisory). The protected public surface (`docs/trust/be-mat-cong-khai.json`) adds the two names the personal-assets restore smoke uses (`fingerprintDatabase`, `compareFingerprints` from `@bizcity/platform/db/site-backup`); nothing removed. <!-- [2026-12-19 06:35 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.7 -->

<!-- [2026-12-19 06:16 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a -->
- **Runner:** `bizcity-test plan --shadow-since REF --impact` adds the source files each test reaches through its imports to the shadow proposal, with a reason chain per file (ATM-4a, `runner/impact.ts`). A lockfile, `package.json`, `tsconfig`, SQL / migration or runner change proposes the full scope; a test with a computed dynamic import or an undeclared directory scan always runs. Source files that scan a directory say which one with `// @bizcity-impact scans …` (added to nine core files, comments only). Static measurement on `packages/platform`: the five #794 fixes 0 missed; last 40 merged PRs, 36 non-global, 47 of 213 files proposed on average, all confident. Still a proposal: every file runs.

<!-- [2026-12-19 05:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4…7 -->
- **Docs:** roadmap for Adaptive Test Memory ATM-4…7 (impact mapping, impact cache, evidence cache, safe selective testing) with acceptance criteria and a Lean review: impact edges are derived from code and Trust Silks, never kept in a new registry; reuse reads the existing evidence ledger; anything uncertain runs the full scope; release gates keep `--require-full`. Nothing is skipped yet.
- **Environment note:** AT-01 and AT-31 pass again once `set-cookie-parser@4.1.1` is in the local pnpm store (offline install).

<!-- [2026-12-19 05:42 PM Johnny Chu - Chu Hoàng Anh] L-216 -->
- **Tests:** test run-logs no longer land in the repo (L-216, a repeat of L-07). `test/_csdl.mjs` points `DATA_DIR` at a per-process temp directory when a test file has not set one, `.gitignore` ignores `packages/*/data/`, and the three test `kiem-khai-bao` JSONL files that had been committed are removed from git. New test `l216-data-dir.test.mjs`.

<!-- [2026-12-19 05:25 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 Q-STAB-6 · L-215 -->
- **Trust:** PS-01 is still FAIL after a second DEEP run on linux-ref (positive p95 37.4–81.0 ms across seeds). The same code repeated five times gives 27.7–30.6 ms, and turning `synchronous_commit` off does not reduce the spread: the shared measurement machine loses CPU, so every step slows together. Decision Q-STAB-6 (dedicated machine, or in-run CPU calibration) is proposed in `docs/trust/STABILITY-BLOCKED-DECISIONS.md`; nothing changed in the verifier or the SLO.
- **Tools:** `tools/stab-linux-ref.sh` samples `/proc/loadavg` every 2 s during a run (load of the WSL2 VM, not of the Windows host). New `packages/platform/test/inspect/do-ps01-create.mjs` counts the SQL statements, their time and Node CPU of one create, with a CPU profile.
- **Ledger:** `kiem-loi-da-gap --check` now fails a row with fewer cells than its table header or an empty cell (L-215); rows L-213 and L-214 had lost cells. Fixed the pre-existing failures of TE-AT-29, the stability-silk BLOCKED case and the personal-assets template digest.

<!-- [2026-12-19 03:56 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-8 — bảng chỉ số Silk Completion Gate -->
- **Phase scoreboard (SCG-8):** `bizcity phase scoreboard` has the eight Silk Completion Gate rows of doc 56 §5, read from `--tool-receipt` receipts:
  - from a `tool run silk.shadow --receipt`: Business Task Coverage, Missing Silk Decision Rate, Reuse / Evolve / Create / NO-OP, Version Integrity, and Silk process cost (gate time per PR);
  - from a `tool run silk.kpi --receipt`: Native Capture Rate and Cross-repo Reuse.
  - Rediscovery Avoided stays UNKNOWN until intake receipts exist; tokens stay UNKNOWN until opensilk-benchmarks measures them.
  - A missing receipt, an unexpected output, a KPI repo the tool could not read, or a zero denominator gives UNKNOWN with the reason, never a pass.
- **Tools:** new allowlisted operation `silk.kpi` (`--since`, `--ref`). `silk.shadow` may run up to 30 minutes (it took ~7 minutes on 120 PRs). Tool receipts now record `duration_ms`.

<!-- [2026-12-19 03:37 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R ADR-0020 -->
- **Core:** after an entity import writes 1 000 rows or more, the core refreshes the table's statistics in the same transaction (ADR-0020, migration `0027_platform_lam_moi_thong_ke.sql`). Lists right after a big import no longer read and sort every row of the tenant while waiting for autovacuum. The app runtime role cannot run `ANALYZE` (Postgres 16 skips it silently), so the new `bizcity_refresh_stats(regclass)` function runs it with the migration owner's rights. It only accepts tables in `public` / `mod_*` and returns `not_owner` rather than pretending. A failure never fails the import; it emits one `BIZCITY_REFRESH_STATS` warning. The migration is reversible (`down/0027_…`).
- **Trust:** PS-01 now seeds its 10 000 rows through the import action. DEEP on linux-ref after the change: 3 of 5 seeds pass (positive p95 42.9–57.8 ms; all 15 systematic variants pass). PS-01 stays FAIL; the remaining overrun is CPU saturation in the create step.

<!-- [2026-12-19 02:07 AM Võ Hoàng] PHASE-008 VFER-015 (đóng góp) -->
- **web-shell (i18n):** switch the UI language without reloading (VFER-015). `useLocale()` returns `{ locale, setLocale }` of the nearest `I18nProvider`: `setLocale` switches at once with the built-in strings, saves the user's `bizcity.ui.locale` preference (`core.me.meta.set`) and loads the server catalog; the latest switch wins. New `LocaleSwitch` (a `<select>` showing each language in its own name), `switchLocale(call, next)` (non-React, testable) and `applyHtmlLang`; the provider keeps `<html lang>` in step with the language. `useT()` is unchanged; without a provider `setLocale` does nothing.
- **web-shell (i18n debt):** counts on the import sheet and list (`import-sheet.tsx`, `components.tsx`) go through the shared `num` formatter instead of `toLocaleString`, paying the 22 I18N-FORMAT findings that VFER-017 had moved; i18n debt ledger 676 → 654.

<!-- [2026-12-19 01:39 AM Võ Hoàng] PHASE-008 VFER-018 (đóng góp) -->
- **Errors (i18n):** every core and MCP error code now has an English message and hint (`ErrorSpec.message_en`, `hint_en`; optional per R-ERR-10), and `@bizcity/contracts` exports `errorText(code, lang)` (VFER-018). `en…` returns the English text, falling back to Vietnamese when it is missing; other languages return Vietnamese; an unknown code returns `undefined` so the caller keeps the server's message. HTTP error responses are unchanged (`error.message` stays Vietnamese); the web picks the text by `error.code`. The English accounting wording still needs review by a qualified person (Q-I18N-5).

<!-- [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 (đóng góp) -->
- **Module SDK (i18n):** a module declares its UI text in `defineModule({ messages: { vi, en } })` (VFER-019). The catalog is checked first (new `messageErrors`, split out of `defineMessages`; a bad catalog stops the module from loading and registers nothing) and then registered under the module key as namespace, so `core.i18n.catalog` serves it to the web and `labelKey: '<key>:…'` (VFER-014) resolves. The SDK re-exports `defineMessages`, `isMessageId`, `messageErrors`; `WebMenuItem` takes an optional `labelKey` that must belong to the module's namespace.

<!-- [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 (đóng góp) -->
- **Platform (i18n):** declared labels can be translated (VFER-014, Q-I18N-1). Entity fields, entities, screens, document screens and menu entries take an optional `labelKey` (`<namespace>:<key>`, checked at declaration) next to `label`. `core.meta.screens` and `core.meta.menu` translate them for the caller's locale (new `callerLocale(ctx)`, same order as `core.i18n.catalog`: user, tenant, `vi`). `vi` always shows the declared `label`; a locale without that message falls back to `label`. New helpers `isMessageId`, `translateLabel`, `localizeScreenMeta`, `labelKeysOf`. Apps that declare no `labelKey` get the same output and no extra query.

<!-- [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 (đóng góp) -->
- **Web shell (i18n):** numbers and money follow the chosen UI language (VFER-017). New `intlLocale(lang)` (`vi` ⇒ `vi-VN`, `en` ⇒ `en-US`), new `FormatProvider({ timeZone })` sets the unit time zone, and `useFormat(own?)` returns the context format options (number locale from `I18nProvider`) with a component's own `format` prop winning. `DataGrid`, `Money`, `DocumentSummary`, `NumInput`, `Modal`, `KpiStrip` and `ResetPasswordSheet` use the context when no `format` is passed; counts inside list / import sentences use the chosen language. Without a provider nothing changes (vi-VN, Asia/Ho_Chi_Minh); dates stay dd/MM/yyyy in both languages (Q-I18N-2), and the server `formatDate('en', …)` now gives DD/MM/YYYY too (was ISO).

<!-- [2026-12-18 11:06 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 Q-STAB-5 A -->
- **Docs:** ADR-0020 (proposed) for Q-STAB-5 option A, chosen by the owner: refresh table statistics after imports of 1 000 rows or more. The app runtime role cannot run `ANALYZE` on Postgres 16 (it is silently skipped), so the proposal is a core `SECURITY DEFINER` function. That privileged mechanism waits for owner approval; the core work is handed to lane R (CLAIMS PERF-PS01-R). PS-01 stays FAIL.

<!-- [2026-12-18 10:47 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 -->
- **Trust (measurement):** PS-01 latency is broken down per step on linux-ref (`packages/platform/test/inspect/do-ps01.mjs`, real query plans via `inspect/do-ps01-plan.mjs`). Most of the overrun comes from the list step running on stale table statistics right after the 10 000-row seed: Postgres reads and sorts every row of the tenant (5.1 ms) instead of using the existing `(tenant_id, code)` index (0.17 ms after `ANALYZE`). The rest is CPU saturation (4 workers on 2 CPUs). PS-01 stays FAIL; the fix needs owner decision Q-STAB-5 in `docs/trust/STABILITY-BLOCKED-DECISIONS.md`.

<!-- [2026-12-18 10:16 PM Johnny Chu - Chu Hoàng Anh] STAB BC-03 -->
- **Trust:** BC-03 has a verifier (Q-STAB-4 A). It certifies `personal-assets` on the two newest release tags: the app's own suite on the released core (`tools/app-tren-ban-phat-hanh.mjs`) plus a smoke on the same core, `examples/personal-assets/test/smoke/restore.smoke.mjs`. The smoke creates and reads back an asset, checks the request and audit ledgers, backs up, restores into an isolated database and compares data fingerprints. No stability property is declared BLOCKED any more.

<!-- [2026-12-18 10:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-7 — cờ --pr-body / --assets -->
- **CLI (fix):** `bizcity tool run silk.gate --pr-body <file>` and `tool run intake.start --assets <…>` no longer fail with "unexpected argument(s)" (0.9.6: the parser did not know these value flags). A test now checks that every value flag in the tool allowlist is a value flag of the parser.

<!-- [2026-12-18 09:05 PM Johnny Chu - Chu Hoàng Anh] STAB RS-01 / PS-01 -->
- **Trust:** RS-01 (heap / RSS) and PS-01 (latency / errors) have verifiers that read the owner-approved budgets (Q-STAB-1/2 A) and run the golden module in a separate process. Positive and systematic cases count only on the linux-ref machine (a container limited to 2 CPU + 4 GiB with Postgres inside, `sh tools/stab-linux-ref.sh`); elsewhere they are skipped, so the property is BLOCKED, never PASS. Mutants (kept ~4 KB heap per round, 10 % slow rounds, one failing round) are caught on any machine. PS-03 (queue / retry / drain after a dispatcher is killed and restarted) gets the same treatment (Q-STAB-3 A). Fixed L-214: a `skip: null` option made node:test report a case that ran as SKIP. `stability-maturity --only=ID,…` runs a few properties and merges them into the existing evidence, recording machine and commit.

<!-- [2026-12-18 10:04 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-7 — sửa cờ lặp -->
- **CLI (fix):** `bizcity tool run silk.new --contributor gh:x --from @sha` no longer fails with "--contributor is not allowed" (0.9.6 bug: the parser gave a string, the operation wanted a list). `--contributor` / `--from` stay a single string when given once (`intake.report`, `migrate meta` unchanged) and become a list when repeated; list operations accept one value too. `silk.shadow --business-path` now takes its value (it was parsed as a switch). A one-value flag given twice is refused with "takes one value". New test `scg7-cli-flags.test.mjs` goes through the real parser (`main`).

<!-- [2026-12-18 08:51 PM Johnny Chu - Chu Hoàng Anh] STAB Q-STAB A -->
- **Trust:** the owner approved option A for Q-STAB-1…4. The stability catalog (0.7-draft) records each budget, SLO and app list in `approved_budget` { by, date, decision, source }, and `stability-maturity` rejects an incomplete one. RS-01, PS-01, PS-03 and BC-03 stay BLOCKED until a verifier reads the budget and a DEEP run on a linux-ref machine (PS-03: after one measuring run, as option A requires).

<!-- [2026-12-18 08:41 PM Johnny Chu - Chu Hoàng Anh] STAB gỡ blocker -->
- **Docs:** `docs/trust/STABILITY-BLOCKED-DECISIONS.md` — the four BLOCKED stability properties (RS-01, PS-01, PS-03, BC-03) need an owner-approved budget, SLO or app list; the page proposes each one (marked unapproved), names the existing tool it reuses and how to record approval, with dev-machine reference numbers from `inspect/do-moc.mjs` that are not evidence.

<!-- [2026-12-18 08:05 PM Johnny Chu - Chu Hoàng Anh] STAB DEEP refresh — RL-02 generator -->
- **Tests:** the RL-02 systematic verifier no longer depends on how many steps the release gate has. After UIU-07b added a step, seed 3 produced no eligible (ĐẠT) report and the property failed with no counterexample; half of the generated reports are now built eligible. Seeds 1000–1059: 7/60 failed before, 0/60 after (`LOI-DA-GAP` L-213).
- **Tools:** `stability-maturity --run` reruns a seed once when `node` dies at startup on Windows (exit `3221226505` = 0xC0000409, no test ran — L-160) and keeps the crashed run_id as `crash_run_id`; a second crash, or any run that ran tests, keeps its result.

## [0.9.6] — 2026-12-18

<!-- [2026-12-18 07:01 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.6 -->
Additive over 0.9.5: apps on 0.9.x move their pins straight up. Signed like 0.9.5 (`release-manifest.json.sig`). Carries the Silk Completion Gate through `bizcity tool run` (Platform pin `d4570b76`: `silk.gate --pr-body`, `silk.shadow`, `intake.assets`, `silk.new --contributor/--from`; advisory only, no `--strict`), the evidence gate answering UNKNOWN when a run crashed with no failed case, `bizcity-test --shadow-since` and `shadowIgnore`, and `DataGrid` `sortTrigger` and icon CSS hooks.

<!-- [2026-12-18 07:22 PM Johnny Chu - Chu Hoàng Anh] CONTRIB-START — giữ evidence ra ngoài container -->
- **Docs:** the Linux recipe in `CONTRIBUTOR-START.md` keeps the run evidence outside the container (`--root /out/evidence` → `../linux-evidence`); the one `sync-pull.test.mjs` failure could not be read because its evidence was deleted with the container, and 12 runs under load did not reproduce it.

<!-- [2026-12-18 06:57 PM Johnny Chu - Chu Hoàng Anh] CONTRIB-START — Linux và Windows phủ ca khác nhau; công thức chạy trên Linux -->
- **Docs:** `CONTRIBUTOR-START.md` lists which `packages/platform` cases only Windows or only Linux runs (measured: 0 failed on both) and how to run the suite on Linux from Windows with the `postgres:16` image and Node 22.

<!-- [2026-12-18 06:51 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-6b -->
- **@bizcity/cli:** Platform tooling pin moves to `d4570b76` (bizcity-platform #298). `silk.gate` no longer counts a Silk that changed only through merging another branch as the PR's decision: it does not make the PR INVALID and does not cover it (warning `INHERITED_VIA_MERGE`). The shadow rerun is in `57-SCG-SHADOW-REPORT.md` §5b: no false alarm among the 28 flagged PRs (one debatable, #1899).

<!-- [2026-12-18 06:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-6 -->
- **Docs:** `57-SCG-SHADOW-REPORT.md` — Silk Completion Gate run in shadow on 122 merged open-ketoan PRs (16–18/12): 22 flagged, 20 right, 1 debatable, 1 false alarm; 18 of 32 business PRs had no Silk decision. Proposes enforcement in steps for the owner to approve; nothing is enabled.

<!-- [2026-12-18 04:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-4b -->
- **@bizcity/cli (additive):** Platform tooling pin moves to `f3886a49` (bizcity-platform #294–#297, Silk Completion Gate). `bizcity tool run silk.gate` takes `--pr-body <file in the app>` and reads the PR's `Silk:` field. An empty field, `NO-OP` with no reason or with the template text, a changed Silk without a version bump, `REUSE` of a rule that does not exist, and a cross-repo `REUSE` that cannot be resolved are now MISSING, INVALID or UNKNOWN, never a pass. New operations: `silk.shadow <prs.json>` re-checks merged PRs and only reports (`--business-path` for a trial path), and `intake.assets` checks one decision per Business / Trust Silk (exit 1 ⇒ INVALID). `intake.start` takes `--assets`. `silk.new` takes `--contributor gh:<login>` and `--from [owner/repo]#PR[@sha]|@sha`, and a retrospective Silk without both is refused. The managed AGENTS block and the PR template now carry the `Silk:` line (block `86205f1b`). `--strict` is not in the allowlist: turning the gate into a block is the project owner's decision.

<!-- [2026-12-18 04:18 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM — #678 có test, chỉ chạy trên POSIX -->
- **Docs (correction):** the #678 row of the `shadow_missed` measurement said no test catches that fix. `backup-access-retry.test.mjs` does, on Linux: undoing #678 there fails it (`0o644` instead of `0o600`); on Windows the case is skipped. `CONTRIBUTOR-START.md` now says to run the suite on Linux before calling a fix covered.

<!-- [2026-12-18 03:18 PM Võ Hoàng] PHASE-008 SUC-01d (đóng góp) -->
- **@bizcity/web-shell (additive):** `DataGrid` gives apps CSS hooks for icons, with no new prop and no visual change. Each toolbar button keeps `.bz-grid-btn` and gets its own class: `.bz-grid-btn-clear` (toolbar and slim footer), `.bz-grid-btn-export`, `.bz-grid-btn-export-all`, `.bz-grid-btn-export-page`, `.bz-grid-btn-columns`, `.bz-grid-btn-expand`, `.bz-grid-btn-collapse`. The group-row arrow (▾ / ▸) is now inside `<span class="bz-grid-caret" aria-hidden="true">` instead of a bare text node, so an app can swap it for an icon (open-ketoan S047-45).

<!-- [2026-12-18 03:16 PM Johnny Chu - Chu Hoàng Anh] CONTRIB-START -->
- **Docs:** `docs/guides/CONTRIBUTOR-START.md` — where framework contributors with write access start: claim a lane row, the checks to run locally while CI is off, Trust Silk pins (two commits, merge commit), and where optimising pays off first. Linked from `CONTRIBUTING.md`.

<!-- [2026-12-18 02:51 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM đo shadow_missed — lỗi thật cài lại -->
- **Docs:** `ADAPTIVE-TEST-RUNNER.md` records `shadow_missed` on five past fixes undone on `main`: the Trust Silk proposal missed every failing file (5 of 5) and marked itself not confident each time; linking by direct imports would catch 2 of 5, transitive imports 4 of 5 while proposing 62–79 % of the files. Nothing may be skipped on this proposal.

<!-- [2026-12-18 01:49 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-3 -->
- **@bizcity/testing (additive):** `bizcity.test.json` takes `shadowIgnore` (`{ path, reason }`: `dir/`, `*.ext` or one file) for paths that cannot break a test; `--shadow-since` lists them as `ignored` instead of `unmapped`. Code, package files, lockfiles, data files, the Silk folder and test roots are refused. A Trust Silk whose text changed only in its `commit:` line counts as re-pinned (`pin_only`), not changed. Still nothing is skipped.

<!-- [2026-12-18 01:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b — gate không CLEAR khi lượt mới sập -->
- **Fix (@bizcity/testing):** `compareRuns` / `bizcity-evidence gate` now answer **UNKNOWN** when the candidate run failed (exit ≠ 0) but its JUnit report has no failed case, e.g. a crashed vitest worker that left cases unrun. It used to answer CLEAR (seen on open-ketoan #2004 and open-cake #63). A baseline like that still compares: its missing cases can only make a new failure count as NEW.

<!-- [2026-12-18 01:33 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 -->
- **@bizcity/testing (additive, opt-in):** `bizcity-test plan|run --shadow-since REF` records which test files the repository's Trust Silks would pick for the change since REF (the file changed, a Silk names it with a changed file, or the Silk changed) and which they would defer. The run still runs every file and reports `shadow_impacted`, `shadow_deferred` and `shadow_missed` (failing files the proposal would have deferred). Changed files no Silk names are listed as `unmapped` and the proposal is marked not confident. Nothing is skipped (Adaptive Test Memory step b).

<!-- [2026-12-18 08:58 AM Võ Hoàng] PHASE-008 SUC-01c (đóng góp) -->
- **@bizcity/web-shell (additive):** `DataGrid` gets `sortTrigger?: 'header' | 'button'`. `'header'` (default) is unchanged: the header text is the sort button. `'button'` puts a separate ↕ button after the header (↑ / ↓ and highlighted on the sorted column, server mode shows the multi-sort order) and clicking the header text does nothing — for apps whose users click headers to select or drag columns (open-ketoan S047-43 / S047-45). Works in client and server mode; `noSort` columns get no button. New CSS class `.bz-grid-sort-btn`.

<!-- [2026-12-17 01:05 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — đo lần hai -->
- **Docs:** `ADAPTIVE-TEST-RUNNER.md` records a second measurement of `bizcity-test --prioritize` (migration checksum regression): the regression's files finished at 4.4 s / 21 s instead of 198 s / 290 s, none missed; one run, one regression, no time saving claimed.

## [0.9.5] — 2026-12-17

<!-- [2026-12-17 11:44 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.5 -->
Additive over 0.9.4: apps on 0.9.x move their pins straight up. Signed like 0.9.4 (`release-manifest.json.sig`). Carries `bizcity migrate meta` (UIU-07b), the phase scoreboard receipts (UIU-09b), `bizcity-evidence gate --setup` output on stderr (UIU-06b fix) and `bizcity-test --prioritize` (ONE-SILK ATM-1).

<!-- [2026-12-17 09:25 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 -->
- **@bizcity/testing (additive, opt-in):** `bizcity-test plan|run --prioritize` runs first the test files that the repository's Trust Silks name (`docs/silk/*.silk.md`, `kind: trust`), files linked to known failures before the others. Scope is unchanged: every planned file still runs and `PASS (full)` keeps its meaning. `plan.json` records which Silk (id, version, commit, digest) moved which file; a retry whose order differs from the original run is refused. Every run now records `ended_ms` per batch and, when a batch fails, the metric `first_failure_ms`. No cache and no test selection yet (Adaptive Test Memory step a).

<!-- [2026-12-17 09:22 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b -->
- **CLI (additive):** `bizcity migrate meta` (S005-UC-2). Each migration folder now has `migrations.meta.json` (`bizcity_migrations@0`): for every file, `since` (first stable release that ships it), `reversible` and its sha256 at that release. The check needs no database: every file is listed, a released file is unchanged (CRLF ⇒ LF is not a change; a deliberate change the runner already accepts is listed in `accepted_changes` with its reason and shown as a warning), versions follow file order, `reversible: true` points at an undo script the runner never picks up, and an irreversible migration that is not released yet needs an owner-approved plan (`approval: { plan, approved_by, approved_at }`, the plan file must exist) — a warning by default, an error with `--strict`. `--from A --to C` lists the files an upgrade runs and which are irreversible. `--write` adds new files (version from `--since` or `--from-tags`) and never rewrites a released entry. `release check` SC-UC-3 runs it with `--strict`.
- **@bizcity/platform:** `db/migrations/migrations.meta.json` and `db/control-migrations/migrations.meta.json` for the 26 + 7 core migrations, generated from the release tags; every file is `reversible: false` (the core has no undo scripts — a migrated database comes back from a verified backup). No migration file changed; 0.9.2 → 0.9.4 runs no core migration.

<!-- [2026-12-17 12:10 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b -->
- **CLI (additive):** `bizcity upgrade apply --plan <f> --receipt <file>` writes an apply receipt outside the app: app, plan commit, plan digest, status, files written, digest. `phase scoreboard --apply-receipt <file>` (repeatable) ⇒ **Idempotency**: every applied plan needs a second apply of the same plan that is ALREADY_APPLIED with 0 files written. A missing repeat gives UNKNOWN; a repeat that still writes is measured as not idempotent. Edited receipts are rejected.

<!-- [2026-12-17 12:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b -->
- **CLI (additive):** `phase scoreboard --app-ledger <app>/.bizcity/evidence` (repeatable) ⇒ **New Required Regressions**. It takes each app's newest committed run that has a baseline (`bizcity-evidence gate`) and was made at a clean commit. The core's own `bizcity-evidence` verifies both runs and re-computes the comparison; a printed result is never trusted. An edited ledger, only dirty-tree runs or no ledger at all give UNKNOWN, never 0. Failures already in the baseline stay listed.

<!-- [2026-12-16 11:53 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b -->
- **CLI (additive):** `bizcity tool run <op> --receipt <file>` writes a receipt outside the app: app, commit and whether the tree is clean, operation, pinned tool commit, status, output, digest. `phase scoreboard --tool-receipt <file>` (repeatable) reads `silk.check` receipts ⇒ **Knowledge Integrity** (findings of the pinned Silk checker, per app). An app with no Silk file is listed as "not counted", never as 0 findings. Edited, dirty-tree, unpinned or duplicate receipts are rejected with the reason.

<!-- [2026-12-16 11:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b -->
- **CLI (additive):** `bizcity phase scoreboard … --plan <upgrade plan.json>` (repeatable, one per app) reads `bizcity upgrade plan --out` receipts and measures Core/Tool Pin Drift, Managed Instruction Drift and Verified Inheritance Coverage (verified and configured shown separately; a read-only plan is never VERIFIED). A receipt is rejected, with the reason, when its digest does not match its content, it was planned on a dirty tree, a second plan names the same app, or the format is wrong. A block compared with a floating Platform checkout leaves instruction drift UNKNOWN. `upgrade apply` / `rollback` still take exactly one `--plan`.

<!-- [2026-12-16 10:09 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-06b -->
- **@bizcity/testing (fix):** `bizcity-evidence gate --setup …` now sends the setup command's output to stderr, so `--json` stdout stays one JSON object (0.9.4 mixed `npm ci` / `pnpm install` output into it). Seen in the open-ketoan pre-push hook.

<!-- [2026-12-16 09:27 PM Johnny Chu - Chu Hoàng Anh] STAB-P0 / P1 -->
- **Trust (additive, chỉ test + công cụ):** Stability Maturity — catalog 30 thuộc tính ổn định (`docs/trust/stability-properties.json`), bảng máy sinh `docs/trust/STABILITY-MATURITY.md` bằng `node tools/stability-maturity.mjs [--run|--check]` (dùng lại `checkResult` của trust-scoreboard và `recordCommand` của sổ bằng chứng), năm pilot có seed + đột biến bị bắt: TS-01, TS-03, SI-01, SM-01, FP-02. Không đổi mã chạy, không đổi trọng số Trust. Xem `docs/trust/STABILITY.md`.

## [0.9.4] — 2026-12-16

<!-- [2026-12-16 08:17 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.4 -->
Additive over 0.9.3: apps on 0.9.x move their pins straight up. Signed like 0.9.3 (`release-manifest.json.sig`).

<!-- [2026-12-16 08:13 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-06b -->
- **@bizcity/testing (additive):** `bizcity-evidence gate --base origin/main -- <test command>`, one call for an app's pre-push hook or CI. It reuses or builds (in a detached worktree at the merge-base, with `--setup`) the baseline run, runs the candidate linked to it, and compares failed cases: exit 0 CLEAR, 1 REGRESSION, 3 UNKNOWN. Also exported as `gateRun` / `findBaseline` from `@bizcity/testing/evidence`.

<!-- [2026-12-16 08:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04b -->
- **CLI (additive):** Platform pin `028fbc9` (bizcity-platform #289). The managed AGENTS block (sha `651ce1e4…`) now points agents at `bizcity tool run …` (`agents-block.write`, `code-quality.check`, `lint.check`, `silk.<cmd>`), so tools run at the Platform commit the app pins instead of a floating `../bizcity-platform` checkout. Apps see `agent_runtime` DRIFT until they sync the block, which needs `@bizcity/cli` >= 0.9.3. The block keeps the old path for older CLIs and for `reconcile --write`, `symbol-inventory`, `i18n-check` and `library-agent --receipt`.

## [0.9.3] — 2026-12-16

<!-- [2026-12-16 05:41 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.3 -->
The first published signed release. Its content is 0.9.1 plus a release-only signing key. The 0.9.2 key could not be unlocked when signing, because its passphrase was not the one the owner meant to set, so the key was replaced again before any signed release was published.
- **CLI:** `packages/cli/release-signers` holds the key `SHA256:NKTwkvmV3J22PVNUmVJWbGbwo9bAHn5iTL3A8foviEs`. Signatures are still required from 0.9.1 on.
- **Templates:** pins move to the v0.9.3 release URLs.

## [0.9.2] — 2026-12-16

> Tag `v0.9.2` exists, but no GitHub Release was published: it was never signed (see 0.9.3). Use 0.9.3.

<!-- [2026-12-16 05:01 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.2 -->
The first published signed release. Its content is 0.9.1 plus one change: **the release signing key changed** (Q009-18). The key recorded for 0.9.1 was a shared personal key whose (encrypted) contents were exposed while signing, so it was replaced before any signed release was published. The new key is used only for signing releases.
- **CLI:** `packages/cli/release-signers` holds the new public key (fingerprint `SHA256:I+Ghs4GjgZ2qYa8f3cB8LtPhQ/xet+xIZkw8/uDrHag`). Signatures are still required from 0.9.1 on.
- **Templates:** pins move to the v0.9.2 release URLs.

## [0.9.1] — 2026-12-16

> Tag `v0.9.1` exists, but no GitHub Release was published: it was never signed (see 0.9.2 and 0.9.3). Use 0.9.3.

<!-- [2026-12-16 03:13 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.1 -->
Additive over 0.9.0: no breaking change, so apps on 0.9.x move their pins straight up. This is the first release signed by the publisher (UIU-01b): verify it with `bizcity upgrade plan --release <folder>`, which runs `ssh-keygen -Y verify`. The entries are listed below.

<!-- [2026-12-16 03:12 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-AT-20 -->
- **CLI (additive):** Platform tooling pin moved to `94749dbf` (bizcity-platform #286, #287, #288).
  - `tool run silk.new` accepts `--repo-name owner/name` (required when the repository has no remote; one that differs from the remote is refused) and `--origin native|retrospective` (Never Waste Discovery). It no longer writes `repo: unknown/unknown`.
  - The managed AGENTS block template changed (sha `9db16cd7…`): apps show `agent_runtime` DRIFT until their block is synced (UIU-04b).

<!-- [2026-12-16 03:09 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b -->
- **CLI (UIU-01b, Q009-18):** release publisher signatures. `release-manifest.json.sig` is an SSH signature (`ssh-keygen -Y`, namespace `opensilk-release`) checked against `packages/cli/release-signers`. From 0.9.1 on, `upgrade plan --release` and `kiem-ban-phat-hanh` block when the signature is missing, bad or unverifiable (`kiem-ban-phat-hanh --chua-ky` checks a folder before the owner signs it). Releases up to 0.9.0 are unsigned and only noted.

<!-- [2026-12-16 03:06 PM Johnny Chu - Chu Hoàng Anh] DSG-LEAN -->
- **Inheritance profile:** Platform pin `b847343d` (bizcity-platform #286, Dual Silk Growth lean — Never Waste Discovery): `silk new --origin retrospective`; the managed block gains one line on keeping old business rules a task had to research. Block digest `9db16cd79e29…`; `tools/kiem-ke-thua.mjs` ĐẠT. open-silk `AGENTS.md` block synced with `agents-block.mjs --write`.

<!-- [2026-12-16 03:04 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-AT-20 -->
- **Docs:** UIU-AT-20 met technically. The Starter pilot was rerun with `tool run silk.new`, and the Silk was created and committed without any hand edit; the intake report shows `routine_silk_authoring` 0. Evidence runs are listed in the PHASE-009 CHECKLIST. It is an owner pilot with no independent review, so it is not native contributor evidence (UIU-05b).

<!-- [2026-12-16 02:39 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-AT-20 -->
- **CLI (additive):** `bizcity tool run silk.new` (UIU-AT-20, bizcity-platform #284) creates a Silk by command from rules whose sources exist at HEAD. It writes `docs/silk/<id>.silk.md` and, with `--task`, a scaffold receipt. `--rule` is repeatable, and `tool run` now passes repeatable flags declared by an operation. The Platform tooling pin moved to `a1e3bf20` (bizcity-platform #284, #285) (managed block unchanged).

<!-- [2026-12-16 02:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09a -->
- **CLI (additive):** `bizcity phase scoreboard PHASE-009` (UIU-09a, Q009-17) generates the PHASE-009 metrics from receipts: the pinned intake.gate on the frozen cohort and close-check. Intake numbers come only from a trustworthy gate result, a zero denominator is UNKNOWN, and metrics with no receipt source yet are UNKNOWN with the reason. It is a report (exit 0), is not committed and closes nothing.

<!-- [2026-12-16 01:38 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b -->
- **CLI (additive):** `bizcity tool run intake.start` and `intake.report` (bizcity-platform #281). `start` looks up before code and writes the receipt `docs/silk/intake/<task>.json` in the app; `report` prints `native-intake-report.json`, where "before code" is proven by Git ancestry. File options (`--review`) must stay inside the app, and `<file>` arguments now also refuse another drive. Platform tooling pin moved to `027e4a44` (bizcity-platform #281, #282, #283; managed block unchanged). `intake.report` gets `--platform-commit` (the pinned commit) and `--profile` (the inheritance profile digest) from the CLI, so the report never says `unknown` when the tool runs from the cache; users cannot pass either flag. On OK, `tool run intake.report` prints only the report, so `> native-intake-report.json` is valid JSON.
- **Docs:** UIU-05b cohort frozen (Q009-16, `native-intake-cohort.json`), contributor steps in the addendum.

<!-- [2026-12-16 01:28 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b -->
- **CLI (K1, additive):** UIU-05b, Native Contributor Intake as the gate for closing PHASE-009 ([addendum](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/55-NATIVE-CONTRIBUTOR-INTAKE.md), Q009-14).
  - `bizcity phase close-check PHASE-009 --cohort <frozen cohort> --evidence <ledger> --release-report <release check report>` answers eligible only when the release check report of this core commit and profile is ĐẠT 7/7 and UIU-05b is PASS. A missing report, an edited result (digest), another cohort, SKIP or UNKNOWN is never eligible. Read-only: it closes, tags and publishes nothing.
  - `bizcity tool run intake.gate <cohort> <ledger>`: the Platform scorer (bizcity-platform #280) at the pin; tool states PASS, FAIL, BLOCKED added.
  - Inheritance profile: Platform tooling pin moved to `02a5a3bb` (managed block unchanged).
  - `tool run` reads the app's core version only for operations that need it.

<!-- [2026-12-16 01:06 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-08 -->
- **Starter app fixes** (found in the [PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-08 Starter pilot):
  - **@bizcity/catalog (fix):** `catalogModule()` now returns the module with `dir` (new export `CATALOG_PACKAGE_DIR`, the package root). Before, `installModules` refused it ("thiếu băm thư mục mã"), so an app on the Universal App Runner could not install `catalog`. Apps that mount the catalog actions inside their own module (open-kiot, open-cake) are unaffected.
  - **@bizcity/testing (additive):** `freshDb(name, { loadMigrations })` takes migration sources after the core points at the test database. Sources that come from a package that loads the core (`catalogModule().sources`) can no longer freeze the old configuration.
  - **templates/tarball-app:** the copy carries its own `pnpm test` (`test/app.test.mjs`, no database, no core import). The monorepo acceptance tests moved to `packages/server/test/at01-tarball-app`, `at33-tarball-app-upgrade` and `at34-tarball-app-perf`. Before, a copied app had tests that imported `../../../packages/…` and no `test` script.

<!-- [2026-12-16 12:37 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-08 -->
- **CLI (fix):** `upgrade plan` finds installed core packages the way Node does: from each workspace that pins them, up to the app root. Before, it looked only in the root `node_modules`; pnpm installs them in the workspace (`apps/api/node_modules`), so the open-cake pilot plan said “not installed”. A wrong installed version is now reported at its real path. Plans gain an `installed[].at` field (digest changes once).

<!-- [2026-12-16 12:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-06b -->
- **@bizcity/testing/evidence (additive):** reads standard JUnit (vitest, jest-junit) ([PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-06b, found in the open-cake pilot).
  - The ledger used to read only the count comments of node:test, so a vitest run of open-cake with 221/221 passing was recorded as UNKNOWN.
  - It now counts every `<testcase>` and cross-checks the root totals; a mismatch, a missing total or a truncated file is still UNKNOWN.
  - `runner` says `vitest`; `compare` names a vitest case by the file in `classname` and treats `<error>` as a failure.
  - New exports: `parseJunit`, `junitRunner`. `parseNodeJunit` is unchanged.

<!-- [2026-12-16 12:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07a -->
- **CLI (K1, additive):** `bizcity release check` ([PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-07a, S005-UC-1).
  - Seven pre-release steps, one `bizcity_conformance_report@1` (tool `release-check`, standard `bizcity_release@1`; schema extended in bizcity-platform #272). Reuses `checkRelease`, `api-surface`, `kiem-ranh-gioi`, `kiem-khung`, the AT-19 / AT-28 / AT-32 / backup / dien-tap suites and `migration-app-tren-ung-vien`.
  - Every command runs through the Evidence Ledger; the report carries run ids, the core commit, the release commit and both inheritance-profile digests, and fails when they do not match.
  - SKIP, a missing receipt or a run with skipped cases is never PASS. Database steps run only on a local disposable server that is not the `DATABASE_URL` server; children never get `DATABASE_URL`. Nothing is tagged, pushed or published.
  - First full run: ĐẠT 7/7 on a local candidate from `b44d651c` (not published), including open-ketoan origin/dev migrations on the candidate.

<!-- [2026-12-16 11:53 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-06a -->
- **@bizcity/testing/evidence (additive):** `bizcity-evidence compare <baseline> <candidate>` and `compareRuns` / `failedCases` ([PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-06a).
  - Compares failed cases from each run's JUnit report and reports NEW / EXISTING / FIXED.
  - Exit codes: CLEAR 0, REGRESSION 1, UNKNOWN 3. A fix plus a new break with the same counts is still a REGRESSION.
  - UNKNOWN, never CLEAR, when a run has only counts, the commands differ, a receipt fails `verify`, or a run is missing.
  - `run --compare <run_id>` records `relations.comparison_run_id` (field already in `bizcity_verification_run@1`). No new store, no schema change.

<!-- [2026-12-16 11:44 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05a -->
- **CLI (K1, additive):** Native Intake through `bizcity tool` ([PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-05a):
  - `silk.gate` now always runs with `--json` and reports NOT_BUSINESS / COVERED / MISSING / INVALID / UNKNOWN. The text mode of the tool exits 0, so a MISSING decision used to show as OK.
  - New operations `silk.show`, `silk.impact` (NO_OP · IMPACTED) and `silk.readme` (writes the README block).
  - `silk.find` with hits only in the Open Library ⇒ LIBRARY_ONLY.
  - `silk.project` / `neuralese.project` ⇒ INCOMPLETE, with each gap named, when the projection carries open decisions, required invariants that could not be loaded, unresolved conflicts or changed sources. The tool alone said OK.
  - `upgrade plan` states that it compares Silk ids only and names the commands that check content.
  - New acceptance `silk-intake.test.mjs` runs the real pinned Silk tooling on a sample app (UIU-AT-09, 10, 12, 13). Without the tooling it is SKIPPED with the reason, never passed.

<!-- [2026-12-16 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04a -->
- **CLI (K1, additive):** `bizcity tool list` and `bizcity tool run <operation> …` ([PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-04a, ADR-0019 D9). Runs Silk / Neuralese / Library tooling of bizcity-platform at the commit pinned by this CLI's own `inheritance.json` (now shipped in the package, moved from `tools/`). The tool comes from a verified cache, or a checkout at the pin, or a `git archive` of the pin. It never pulls or picks another version: if none is found ⇒ UNAVAILABLE. Only allowlisted operations and flags; input is passed as argv, output is data. Explicit states: NOT_FOUND, BUDGET_TOO_SMALL, INDEX_STALE, DUPLICATES, UNSUPPORTED…
  - The tar reader of `release-check.mjs` is now `tarEntries` (also reads pax `x` headers); `tgzEntries` is unchanged for callers.
  - Live on copies: open-ketoan `silk.project` budget 40 ⇒ BUDGET_TOO_SMALL, card at 400 ⇒ OK; `library.search` for open-cake (core 0.8.1) ⇒ INDEX_STALE: the Open Library has no index for 0.8.1 / 0.9.0 yet.

<!-- [2026-12-16 11:01 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-03b -->
- **Docs:** PHASE-009 UIU-03b — open-ketoan #1916, open-cake #54 and open-kiot #48 carry the managed block of bizcity-platform `07fa723b` (dupes, reconcile). open-ketoan's own LINT-14 note, previously inside the block, now sits just after it. Q009-13 recorded.

<!-- [2026-12-16 09:33 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-03a -->
- **Inheritance profile:** Platform tooling pin moved to `07fa723b` (bizcity-platform #265: the managed block now names `silk.mjs dupes` before a new Silk and `silk.mjs reconcile` when its sources change); block digest `71040cc020ba…`. `tools/kiem-ke-thua.mjs` ĐẠT against real Platform and AgentLess checkouts. open-silk's own `AGENTS.md` block synced with `agents-block.mjs --write` (nothing outside the block changed).

<!-- [2026-12-16 09:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01a -->
- **Release (additive):** `release-manifest.json` gains an optional `inheritance` profile (`bizcity_inheritance_profile@0`, [PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-01a, ADR-0019 D2 / Q009-11). It pins Platform tooling (`a87a16c1`, tested core [0.9.0, 0.10.0)), AgentLess `v0.1.1` (`94f4d4b8`) and the managed AGENTS block digest, and lists capabilities for all six dimensions by operation ids of a CLI allowlist. `dong-goi` embeds it from `tools/inheritance.json`; `checkRelease` validates it when present; a release without it stays valid (v0.9.0's own checker passes a release that carries it; Platform's Neuralese reader returns OK for both).
  - `tools/kiem-ke-thua.mjs` checks the profile against real checkouts (origin repo, commit, block digest at that commit, AgentLess tag); a missing checkout is reported as not checked, never as passed.
  - `upgrade plan --release`: the managed block is compared with the profile's pinned digest without a Platform checkout.

<!-- [2026-12-16 08:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02c -->
- **CLI (K1, additive):** `bizcity upgrade apply --plan <file>` and `bizcity upgrade rollback --plan <file>` ([PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-02c, ADR-0019 D8). Apply re-plans with the same inputs and refuses a stale or edited plan, a dirty tree or a release without provenance; it then rewrites only the `@bizcity/*` pins, journalled in the git folder. Second apply changes nothing; an interrupted apply resumes; rollback restores only unchanged owned files. No install, commit, push or database step.
  - `upgrade plan --core <open-silk>`: release provenance = source commit equals tag `v<version>` (Q009-9); `apply.allowed` is now computed from the blocking reasons; plan changes name the file they edit (`pnpm-workspace.yaml` for catalog pins).
  - Pilot copies with real v0.9.0 assets: open-cake 3 files / 6 pins, open-kiot 5 files / 9 pins applied, re-applied (0 bytes) and rolled back to a clean tree; open-ketoan already at 0.9.0 ⇒ nothing to apply.

<!-- [2026-12-15 03:12 PM Võ Hoàng] PHASE-008 SUC-03 G5 (đóng góp) -->
- **Added (`@bizcity/web-shell` scope / filter; K1, optional parameters only):** a cleared branch / warehouse scope no longer widens on its own.
  - `ScopeValue.none`: `true` means nothing is selected; an empty `branchIds` still means every allowed branch. `scopeFromDraft()` builds the committed value; `scopeSummary()` adds `none: true` only for that case, so existing results keep their shape.
  - `ScopePanel` / `ScopeSelector` take `allowNone`. Without it, Apply is disabled while nothing is ticked (before, it committed an empty list, read as "all"). With it, Apply commits `{ none: true }`; the trigger shows "0 branches".
  - `FilterSheet` takes `resetDraftOnly`: "Clear all" empties the draft rows and applies nothing until the primary button. Default unchanged.
  - Tests: `packages/web-shell/test/suc-03-g5.test.mjs` (5). open-ketoan uses it in S047-47.

<!-- [2026-12-15 04:15 PM Võ Hoàng] PHASE-008 SUC-01a (đóng góp) -->
- **Added (`@bizcity/web-shell` `DataGrid`; K1, patch):** what open-ketoan's grid has and Silk lacked, before the open-ketoan swap (SUC-01b = S047-45).
  - `sortable`: in client mode a header button sorts ascending → descending → off; `noSort` columns excluded; `aria-sort` set. `defaultSort` opens the grid sorted. Off by default, so existing grids keep their markup. Server mode is unchanged.
  - `nextSort` (grid-model): the click cycle as a pure function.
  - `empty`: a slot drawn instead of `emptyText` when there are no rows.
  - Export of a slim grid labels the footer row like the screen ("Cộng"); `exportSheet` takes `slim`, `GridWords` gains optional `sum`. An explicit `footerLabel` still wins.
- **Fixed (`DataGrid` height fit):** the grid no longer jitters when the frame still overflows after fitting (tall → frame scrolls → shrink → fits → tall again). `fitGridHeight` shrinks by the overflow and remembers it until the window resizes. The fit also subtracts what stands below the scroll area inside the grid (the slim count bar) and below each wrapper up to the frame; fixed / absolute layers and side-by-side blocks are not counted.

<!-- [2026-12-16 12:50 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02b -->
- **CLI (K1, additive):** `bizcity upgrade plan --release <folder>` checks the downloaded release (manifest, SHA256SUMS, SBOM, sha256 + sha512 of every .tgz) with the same `checkRelease` as UAR-AT-33. Broken release, a package the app uses but the release lacks, or a manifest version ≠ `--to` ⇒ compatibility BLOCKED; a valid release ⇒ AVAILABLE with the digest of each new pin (integrity only — publisher authenticity is UIU-01). Without `--to`, the target is the manifest's version.
  - `checkRelease`, the tgz reader, SHA256SUMS helpers and `RELEASE_PACKAGES` moved from `tools/ban-phat-hanh.mjs` / `tools/kiem-ban-phat-hanh.mjs` to `packages/cli/src/release-check.mjs` (shipped with the CLI). The tools re-export them: one implementation, every existing caller unchanged. `checkRelease` split into small steps (same errors, same order) to meet `bizcity_code_quality@1` now that it lives under `packages/*/src`.
  - Pilot: real v0.9.0 assets ⇒ AVAILABLE for open-cake (6 pin changes) and open-kiot (9); the same assets with one byte changed in `bizcity-server-0.9.0.tgz` ⇒ BLOCKED naming that file.

<!-- [2026-12-16 12:05 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02a -->
- **CLI (K1, additive):** `bizcity upgrade plan [--to <version>] [--platform <dir>] [--out <file>]` — read-only upgrade plan for an app ([PHASE-009](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) UIU-02a, ADR-0019). Inventories every workspace's `@bizcity/*` pins, the managed AGENTS block, Silk index, Lint / test / hooks; states per ADR-0019 D5, never VERIFIED without a run; deterministic plan digest. Local commands of `main()` dispatch through a table (complexity 68 → lower).
  - On origin/main snapshots: open-ketoan 0.9.0 (27 pins, 19 workspaces), open-cake 0.8.1 (6 pins), open-kiot 0.8.1 (9 pins, 5 workspaces); all three managed blocks differ from the Platform template; none names `dupes` / `reconcile`.
  - PHASE-009 00-AUDIT corrected: the Platform template digest is `ed058a5500fa` (same as open-silk), not `55309b3eff27` (that one hashed a trailing newline).

<!-- [2026-12-15 11:14 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-00 -->
- **Docs (K0):** [PHASE-009 Universal Inheritance & Upgrade](docs/phases/PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) opened, with [ADR-0019](docs/adr/ADR-0019-universal-inheritance-upgrade.md).
  - UIU-00 audit: no app's managed AGENTS block matches the Platform template; open-ketoan (core 0.9.0) has the oldest guidance, Cake and Kiot (0.8.1) newer; the four kits have none; open-kiot pins core in six workspaces besides the root.
  - Owner decisions Q009-1…8 recorded; S005-UC-1/2 handed to UIU-02 / UIU-07. No code changed.

<!-- [2026-12-15 05:47 PM Johnny Chu - Chu Hoàng Anh] ON-POS -->
- **Docs (K0):** OpenSilk positioned as the open-source Neuralese framework for AI-built, accounting-connected business software (owner direction 2026-12-15). README intro, generated pitch / FAQ blocks (Open Neuralese section with the seven asset types and their status, how OpenSilk, Open Neuralese, Business Silks, Open Library and AgentLess fit), agent discovery order before research or code, AGENTS.md position + shared block synced (Open Neuralese lines), ARCHITECTURE §7 knowledge layer, one optional cross-repo lookup on the business specification page (20-section template and Silk handoff unchanged). No code change.

## [0.9.0] — 2026-12-15

<!-- [2026-12-15 02:58 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.9.0 — chủ dự án quyết 15/12: "release để open-ketoan nhận và làm tiếp" -->

**Upgrading from 0.8.x:** one breaking change. `ingestDocumentSchema`, `APPROVABLE_DOC_TYPES`, `postingModesSchema` and `DOC_TYPES` gain `payroll`; code that switches over every docType must handle it. No new core migration.

<!-- [2026-12-15 02:54 PM Johnny Chu - Chu Hoàng Anh] PHASE-008 SUC-00 -->
- **Docs (K0):** [PHASE-008 Silk UI Consolidation](docs/phases/PHASE-008-SILK-UI-CONSOLIDATION/README.md) opened.
  - SUC-00 maps eight shared UI capabilities, behaviour by behaviour, between open-ketoan and web-shell 0.8.2, with file:line evidence.
  - It records a baseline: 0 imports of `data-grid`, `list-actions`, `form-kit`, `filter-kit` or `document-kit` in open-ketoan, which keeps its own copies.
  - It splits the scope with open-ketoan PHASE-047.
  - No code changed.
<!-- [2026-12-15 01:40 PM Johnny Chu - Chu Hoàng Anh] LINT-13 -->
- **Changed (dev tooling):** `pnpm test`, and so CI, now runs OpenSilk Lint on the whole repo (`node tools/kiem-lint.mjs --in-test`). Rule warnings still never block. A failed, blocked or unmeasured Lint run fails the chain. Without a bizcity-platform checkout next to the repo, the step prints SKIP and the chain goes on on your machine, but fails in CI. No package or runtime change.

<!-- [2026-12-15 02:40 PM Johnny Chu - Chu Hoàng Anh] PAYROLL-DOC — chủ dự án duyệt nhận vào lõi (PR #722); thay đổi phá vỡ ⇒ bản phát hành kế tiếp là 0.9.0 -->
- **Added (contracts), breaking:** accounting intake document `docType: 'payroll'` (`payrollDocumentSchema`, `payrollLineSchema`, `PayrollDocument`, `PayrollLine`, `DOC_TYPES.PAYROLL`), proposed by open-ketoan PHASE-044 (HR module). It waits for approval by default (`APPROVABLE_DOC_TYPES`). Breaking: `ingestDocumentSchema`, `APPROVABLE_DOC_TYPES` and `postingModesSchema` (also `@bizcity/module-sdk › ingestDocumentSchema`) gain a member, so code that switches over every docType must handle `payroll`. The next release is 0.9.0. API snapshot `docs/scoreboard/api-surface.json` retaken (open-ketoan `dev`, open-cake `main`, plus the three `@bizcity/platform/db/*` paths of the previous snapshot). Thanks to khanhtd.

<!-- [2026-12-14 11:51 PM Johnny Chu - Chu Hoàng Anh] VFER-009…012 (#708…#711) -->
- **Added (`@bizcity/web-shell` `DataGrid`; K1):** details opened under a row (`renderDetail`), tree rows (`tree`), vertical cell merging (`Column.mergeSame`, also in the export), `bottomRows[].spans`, and keyboard row navigation (`onRowActivate`, `activeKey`, `navRef`). A grid that uses none of them behaves as before. Suggested by H-Joyy (open-ketoan PHASE-047). Guide: [docs/ui/VIEW-FRAMEWORK.md](docs/ui/VIEW-FRAMEWORK.md#rows-of-datagrid).

<!-- [2026-12-14 11:11 PM Johnny Chu - Chu Hoàng Anh] LINT-12 -->
- **Added (templates):** apps created from `templates/` and from `examples/personal-assets` start with OpenSilk Lint: `bizcity.lint.json` and an empty `tools/lint/no.json`. Warnings only. Existing apps do not change.

<!-- [2026-12-14 08:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-4 — i18n: guide, SelfCheck, invariant tests; no public API change -->
- **Added (docs, checks; K0):** [docs/guides/I18N.md](docs/guides/I18N.md), `tools/kiem-i18n.mjs` with the debt ledger `tools/i18n/no.json` (676 entries, may only go down), and tests that the same business action gives the same records in Vietnamese and English. No package API or behaviour changes.
- **Fixed (web-shell):** with `format={{ locale: 'en-US' }}`, `NumInput`, the line grid and the users list filter read `1,234.5` as 1234.5; before, `1,234` became 1.234. `parseNum` and `numTyped` take an optional `format`; without it they read Vietnamese numbers as before. <!-- [2026-12-14 11:07 PM Johnny Chu - Chu Hoàng Anh] VFER-013 -->
<!-- [2026-12-14 10:22 PM Johnny Chu - Chu Hoàng Anh] LINT-06 -->
- **Added (dev tooling, warnings only):** OpenSilk Lint (`bizcity.lint.json`, `tools/kiem-lint.mjs`, guide `docs/guides/LINT.md`). Five rules from bizcity-platform, no findings at the start. No package or runtime change.

<!-- [2026-12-14 08:45 PM Johnny Chu - Chu Hoàng Anh] BIZ-SPEC-CORE -->
- **Added (docs, skill `business-specification`):** the 20-section business specification template (English `TEMPLATE.md`, Vietnamese `KHUON.md`) now lives here for every OpenSilk repo, with the entry page `AI-READ-FIRST-BUSINESS-SPECIFICATION/` for assistants that only receive the repo link. No code or package change.

## [0.8.2] — 2026-12-14

<!-- [2026-12-14 07:51 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.2 — chủ dự án quyết 14/12: "phát hành nhé" -->

> View framework parts for `@bizcity/web-shell` (VFER-001…008, from open-ketoan PHASE-047). No new core migration.

<!-- [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-001…008 (#699–#706) -->
> From the app: open-ketoan PHASE-047 (VFER-001…008, by H-Joyy). Guide: [docs/ui/VIEW-FRAMEWORK.md](docs/ui/VIEW-FRAMEWORK.md). Additive (K1) except the two behaviour changes marked below.

- **Added (`@bizcity/web-shell`):** `dialog-host` (`confirmDialog` / `alertDialog` / `promptDialog`, `DialogHost`, `useDialogState`) and the pure `dialog-model`; `list-actions` (`ListToolbar`, `RowActionMenu`, `BulkActionBar`); `quick-view` (`QuickView`, `SplitPane`); `line-grid` (`LineGrid`); `scope-selector` (`ScopeSelector`); `document-kit` (header, field groups, tabs, summary, attachments, validation summary, action bar); `cell-kinds` (`registerCellKind`, built in: `status`, `ref`, `percent`, `bool`).
- **Added (`DataGrid`):** `aggregates` with an explicit scope (`page` / `filtered` / `selected`), `Column.kind` / `kindOptions`.
- **Changed (`DataGrid`, server mode):** a `sum` column with no server total used to add the loaded rows and call them "Total"; the value now reads "This page" / "Trang này".
- **Changed (`ListScreen`):** ticking rows on a list with sum columns adds a "Selected" line.

## [0.8.1] — 2026-12-13

<!-- [2026-12-13 10:43 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.1 — chủ dự án quyết 13/12: phát hành cho open-ketoan -->

> Bản vá dev-only: thêm lệnh `bizcity-test` (thử nghiệm) vào `@bizcity/testing`. Không migration lõi mới, không đổi mã chạy thật của app.

<!-- [2026-12-13 11:26 PM Johnny Chu - Chu Hoàng Anh] MAT-11 -->
- **Added (template `item-business-app` 0.1.1):** `docs/silk/` and a Silk Thread rule in its `AGENTS.md`: the agent keeps business rules as linked notes and searches the shared Open Library before building.


<!-- [2026-12-13 07:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — làm cứng bizcity-test -->
- **Fixed (`bizcity-test`):** Vitest cases left `pending` by a crashed worker were counted as skipped, so an `allowSkips` entry could hide them. They are now reported as `FILE_NOT_RUN` and counted as cancelled.
- **Added (`bizcity-test`):** `clean --run-id` drops the databases a killed run left behind; guide `docs/guides/ADAPTIVE-TEST-RUNNER.md`.

<!-- [2026-12-13 02:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-01…03 — bộ chạy kiểm thử song song có bằng chứng -->
- **Added (experimental, dev-only, K1):** `bizcity-test` in `@bizcity/testing` — runs `node:test` / Vitest files in batches with a bounded worker pool, one database per batch, and a parent / child record in the evidence ledger. Existing test commands are unchanged; no speed figure is claimed yet. `recordCommand` accepts `readReport` for non-node reports; a child run may point to a parent that is still open; `lock_digest` now also covers `package-lock.json` and `yarn.lock`.

## [0.8.0] — 2026-12-13

<!-- [2026-12-13 02:16 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0 — bản chính thức, chủ dự án quyết 13/12 -->

> **Bản chính thức đầu tiên của dòng 0.8** (hết beta). Gồm mọi thay đổi sau `v0.8.0-beta.22`. Nâng từ 0.7.x: đọc [docs/UPGRADING-0.8.md](docs/UPGRADING-0.8.md). Chủ dự án cho phát hành khi một số điều kiện chốt chưa đạt; phần nợ ghi ở [55-DIEU-KIEN-0-8-0 §4](docs/phases/PHASE-004-CORE-DOC-LAP/55-DIEU-KIEN-0-8-0.md).

- **Sửa (K1):** `exportInstance` / `bizcity instance export | backup` đo lược đồ, số dòng và chạy pg_dump trên **cùng một ảnh chụp** (`pg_export_snapshot` + `--snapshot`) — app đang ghi vẫn sao lưu được; trước đây lỗi `UAR_STATE` "the database changed while it was being exported". `InstancePgTools` thêm `dumpAt?` (tuỳ chọn); bộ công cụ tự viết không có nó giữ luật cũ. App nguồn: open-ketoan (S046-8 lát 3c-2). <!-- [2026-12-13 01:39 AM Johnny Chu - Chu Hoàng Anh] UAR-06a-SNAPSHOT -->

- App templates install with pnpm 9 again: `pnpm-workspace.yaml` lists `packages` (pnpm 9 failed with "packages field missing or empty"). <!-- [2026-12-13 01:14 AM Johnny Chu - Chu Hoàng Anh] -->

- Contributor rule: a new or changed exported function carries a Vietnamese `@bizcity-use` line ("when to use it"), collected by the Bizcity Open Library search. <!-- [2026-12-13 12:12 AM Johnny Chu - Chu Hoàng Anh] LCL -->

## [0.8.0-beta.22] — 2026-12-12
<!-- [2026-12-12 10:41 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.22 — lane R (chủ duyệt "đồng ý", 2026-12-12) -->

> **Pre-release.** Contains every change merged into `main` after the beta.21 tag (`5c086dc9`), up to `27524d3b`: a TSDoc summary and a `@bizcity-role` tag on every public symbol (META-2), `signIn` in `@bizcity/testing`, document schemas and types re-exported by `@bizcity/module-sdk`, and backup dumps readable by the service account only. No new core migration, no breaking change.

- `templates/tarball-app` README: optional open-agent bridge for signed work receipts; no dependency added. <!-- [2026-12-12 09:53 PM Johnny Chu - Chu Hoàng Anh] MAT-10c -->

### Added (signed-in requests in app tests; pilot PHASE-006 finding 8) <!-- [2026-12-12 05:57 PM Johnny Chu - Chu Hoàng Anh] BAS-05 — signIn -->

- `@bizcity/testing` has `signIn(url, tenantId, { role })`: it creates a user in a tenant of the test database and returns the headers of a valid session. Before, each app signed tokens with an internal function, and a numeric tenant id gave a 401 with no reason. The role is required, and an unknown role or tenant is refused with a clear message.

### Security
- `backupSite` now writes the dump and its manifest readable by the service account only (`0600`; newly created folders `0700`). Before, they followed the process umask, usually `0644`, so any local account could read the whole database. **If another account copies your backups (host cron, rsync under a different user), give it access explicitly.** Existing files keep their old permissions: run `chmod -R go-rwx <backup folder>` once. <!-- [2026-12-12 03:27 PM Johnny Chu - Chu Hoàng Anh] LCL-ASSET — quyền tệp sao lưu -->

### Tests
- Independent decimal oracle for money rounding; permission and interrupted-retry tests for site backup.

### Added (document contracts through the module SDK; pilot PHASE-006 finding 7) <!-- [2026-12-12 03:22 PM Johnny Chu - Chu Hoàng Anh] BAS-05 -->

- `@bizcity/module-sdk` now re-exports the document schemas and types of `@bizcity/contracts` (11 schemas including `ingestDocumentSchema` and `transferDocumentSchema`, 14 types), so a module no longer needs `@bizcity/contracts` as a second dependency. Additive only; no behaviour change.

### Docs (public surface snapshot updated; Trust T01.public-api) <!-- [2026-12-12 02:34 PM Johnny Chu - Chu Hoàng Anh] T01-BE-MAT -->

- `docs/trust/be-mat-cong-khai.json` now matches the core at beta.21 and the apps on their main branches: 198 removed names dropped (the `accounting-contracts` package and the accounting names that left `@bizcity/platform`), 8 signatures re-recorded (`ctx.ledger` removed, accounting tables gone from `Database` / `Db`, `required` added to module actions; the rest is union print order) and 326 names added (what open-ketoan imports from the released core, and the four `collab` actions). No runtime code changed.

### Fixed (tests no longer make the working tree dirty; L-07 again) <!-- [2026-12-12 02:25 PM Johnny Chu - Chu Hoàng Anh] L-07 -->

- Three run logs under `data/nhat-ky/` had been committed by mistake. Every test run appended to them, so the evidence recorder marked the run `dirty` and it could not be used as proof. They are no longer tracked and `/data/` is ignored.

### Docs (library metadata for `@bizcity/web-shell`; META-2 step 5, bizcity-platform LCL-META) <!-- [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 -->

- Every public symbol of `@bizcity/web-shell` (990) now has a TSDoc summary and a `@bizcity-role` tag, and its 84 source files carry `// @bizcity-layer U web-shell`. The 461 missing summaries are written in English (Q-LCL-20); existing Vietnamese summaries are kept until the translation layer exists (LCL-I18N). Comments only, no behaviour change (K0). With this step every package in the library allowlist (module-sdk, server, contracts, testing, platform, web-shell) has full summary, role and layer coverage.

### Docs (library metadata for `@bizcity/platform`; META-2 step 4, bizcity-platform LCL-META) <!-- [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 -->

- Every public symbol of `@bizcity/platform` (1,890) now has a TSDoc summary and a `@bizcity-role` tag (roles of bizcity_code_quality@1 §10.1). The 931 missing summaries are written in English (Q-LCL-20); existing Vietnamese summaries are kept until the translation layer exists (LCL-I18N). Comments only, no behaviour change (K0).

### Docs (library metadata for `@bizcity/testing`; META-2 step 3, bizcity-platform LCL-META) <!-- [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 -->

- Every public symbol of `@bizcity/testing` (94) now has a TSDoc summary and a `@bizcity-role` tag; the 42 missing summaries are written in English (Q-LCL-20). Files of `conformance/` and `server/src/backup*.ts` now carry `// @bizcity-layer`. Comments only, no behaviour change (K0).

## [0.8.0-beta.21] — 2026-12-12
<!-- [2026-12-11 11:14 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.21 — lane R (chủ duyệt "ok, phát hành nhé", 2026-12-11) -->

> **Pre-release.** Contains every change merged into `main` after the beta.20 tag (`de17fea2`), up to `faf75f23`: shared scheduled backup for apps (`bizcity instance backup | check | verify`, S046-8 step 3c-1, #656 + fix #664), English TSDoc and roles on public symbols (META-2 #658, #662), app templates pinned to the released core (BAS-08 #661) and L-206 (a restore with `--no-owner` no longer breaks module migrations, #653). No new core migration, no breaking change.

### Fixed (importing `@bizcity/server` read the core configuration too early; lane R, S046-8 step 3c-1 follow-up) <!-- [2026-12-12 12:31 AM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 sửa -->

- The shared backup added in #656 imported `@bizcity/platform/db/scratch-db` at load time, which loads the core configuration (it snapshots `process.env` on import). An app or test that imports `@bizcity/server` and sets `DATABASE_URL` afterwards then ran against the wrong database setting. `verifyBackup` now loads it only when called. Found by `server.test.mjs`, `server-app-hooks.test.mjs` and `server-production.test.mjs` in the beta.21 release run (not run before #656 was merged).

### Docs (library metadata for `@bizcity/contracts`; META-2 step 2, bizcity-platform LCL-META) <!-- [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 -->

- Every public symbol of `@bizcity/contracts` (417) now has a TSDoc summary and a `@bizcity-role` tag (roles of bizcity_code_quality@1 §10.1), and every source file carries `// @bizcity-layer`. The 210 missing summaries are written in English (Q-LCL-20); existing Vietnamese summaries are kept until the translation layer exists (LCL-I18N). Comments only, no behaviour change (K0).

### Fixed (app templates pin the current core release; BAS-08, bizcity-platform PHASE-006 pilot finding 1) <!-- [2026-12-11 11:59 PM Johnny Chu - Chu Hoàng Anh] BAS-08 -->

- `templates/tarball-app` pinned core 0.8.0-beta.6 and `templates/extension-app` 0.8.0-beta.7 at the beta.20 tag, so a copied template installed an old core. Both now pin the current release; `extension-app` checked on 0.8.0-beta.20 from the release tarballs (migrate 27, install, READY).
- `tools/kiem-mau-ghim.mjs`: `--check` (first step of `test:chuoi`) fails when a template URL differs from the root version; `--write` updates them in the release PR.

### Docs (library metadata for `@bizcity/module-sdk` and `@bizcity/server`; META-2 step 1, bizcity-platform LCL-META) <!-- [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 -->

- Every public symbol of `@bizcity/module-sdk` and `@bizcity/server` (95) now has a TSDoc summary and a `@bizcity-role` tag (roles of bizcity_code_quality@1 §10.1). The 42 missing summaries are written in English, the canonical language of the library (Q-LCL-20). Existing Vietnamese summaries are kept until the translation layer exists (LCL-I18N).
- `migrate`, `installModules`, `pendingMigrationFiles`: an English summary line is added above the change stamp that used to open their TSDoc, so the library no longer shows the stamp as the description.
- Comments only; no behaviour change (K0). The pages at bizcity.vn/open-library/ pick this up with the next release.

### Added (shared scheduled backup for apps: backup / check / verify; lane R, S046-8 step 3c-1 for open-ketoan PHASE-046 DOT-3C) <!-- [2026-12-11 10:53 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 -->

- `@bizcity/server`: `createBackup({ dir, keep, prefix })` exports the app (instance export: dump + manifest) into a folder, named `<prefix>-<UTC time>.dump`, keeps the newest `keep` (default 14) and removes older ones with their manifests. `checkBackup(file)` checks a backup without a database (manifest readable, dump complete, sha256 matches). `verifyBackup({ file, adminUrl, verify })` creates a NEW scratch database, restores into it (schema and row counts compared with the manifest), runs the app's verify command on it with `DATABASE_URL` pointing at it, and drops it — also when the restore fails. Never touches the running database.
- `@bizcity/cli`: `bizcity instance backup | check | verify` (`--latest`, `--admin-url` or `BACKUP_ADMIN_URL`, `--keep-db`); configuration in `package.json` `bizcity.backup`. A failing verify command exits 1.
- `@bizcity/platform/db/scratch-db`: `createScratchDatabase(adminUrl)` (template0, random name, `drop()` with FORCE).
- Tests: `packages/server/test/backup-3c1.test.mjs` (4 cases, real Postgres, PostgreSQL tools in the test container); removing the scratch drop on a failed restore turns the last case red. `packages/cli/test/backup-cli.test.mjs` (3 cases without a database). Runbook: `docs/uar/AT-32-XUAT-KHOI-PHUC.md` §5.

### Fixed (module migrations after a restore with `--no-owner` / `--no-acl`; lane R, L-206) <!-- [2026-12-11 07:46 PM Johnny Chu - Chu Hoàng Anh] L-206 -->

- Bug: a database restored with `pg_restore --no-owner` (as `bizcity instance restore` does, with `--no-acl`) left schema `mod_<key>` and its tables owned by whoever ran the restore. The next module migration, which runs as `mod_<key>_owner`, then stopped with `permission denied`. After `--no-acl`, `mod_<key>_rw` also lost its grants on existing tables.
- Fix: `ensureModuleDb` now hands the schema and everything in it (tables, views, standalone sequences, functions, types) back to `mod_<key>_owner`. It re-grants read / write to `mod_<key>_rw` only on tables and sequences that have no ACL at all, so a privilege revoked on purpose stays revoked.
- `runModuleMigrations` (and `bizcity migrate apply`) logs one line when this happens: "đã tự sửa quyền sở hữu … — không cần làm gì thêm". It does nothing when ownership is already right.
- Found by open-ketoan B5, the upgrade rehearsal on an anonymised copy. Test: `packages/platform/test/l206-tra-chu-module.test.mjs`.

## [0.8.0-beta.20] — 2026-12-11
<!-- [2026-12-11 05:44 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.20 — lane R (chủ duyệt "ok, phát hành beta.20", 2026-12-11) -->

> **Pre-release.** Contains every change merged into `main` after the beta.19 tag (`556406c5`, base `eb1f838a`), up to `1f7fb6fe`: SSO-CORE-1 (SSO sign-in gets a core session that logout can revoke; core migration **0026**, add-only) and S046-6 core part (`@bizcity/testing/conformance`, a shared check runner), and the code-quality debt of beta.19 and of these two changes paid back (T09-NO #646, #648). Both are for open-ketoan (PHASE-045 S045-23, PHASE-046 S046-6). No breaking change.

### Changed (code-quality debt from 0.8.0-beta.19 paid back; lane R, T09-NO) <!-- [2026-12-11 05:56 PM Johnny Chu - Chu Hoàng Anh] T09-NO -->

- beta.19 failed trust check `T09.code-quality` with 2 new and 5 worse findings. All 7 are gone, and 3 ledger entries are paid off. No behaviour change:
  - New `@bizcity/platform/db/pg-tools` holds `runTool` and `pgConnArgs`. `@bizcity/server` `instance-transfer` (export / restore) had copied both from `db/site-backup`. `db/site-backup` still exports `runTool` with the same signature.
  - `restoreInstanceFrom` is split into its checks (manifest, empty target, restored schema / row counts). Same error codes and messages, same order.
  - `loadEnv` is split into helpers for the production rules and the `SITE_MODE=multi` rules. Same messages, same order. New test `packages/platform/test/t09-env-luat.test.mjs` (9 cases); putting the site rules before the JWT rule turns one case red.
  - `@bizcity/cli`: `instance` and `module` commands move out of `local()`. Commands with a single output form are printed from a lookup table, own keys only, so an app command named like an `Object` property is not caught.
- The findings in code merged after beta.19 (`issueSession`, `packages/testing/src/conformance/{baseline,discover,run}.ts`) are paid by #648: functions split, no behaviour change. <!-- [2026-12-11 06:13 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.20 -->

### Added (shared check runner for apps — open-ketoan PHASE-046 S046-6 core part; lane R) <!-- [2026-12-11 05:37 PM Johnny Chu - Chu Hoàng Anh] S046-6 -->

- `@bizcity/testing/conformance`: `runChecks({ root, dirs, baselineFile?, contextModule?, db?, only?, lane?, jobs?, timeoutMs?, strict? })` finds `*.check.mjs` / `*.diag.mjs` (`bizcity_check@1`), runs static checks on worker threads (a check that hangs past `timeoutMs` is cut and reported as `error`), runs database checks on the main thread (skipped without a database; `planned` ones still run), and judges each check against a ratchet baseline (`bizcity_check_baseline@1`): `pass` · `debt` · `warn` · `fail` · `error` · `planned` · `skip`, `exitCode` 1 on `fail` / `error` (or, with `strict`, a fixed debt still listed). `updateBaseline(report, file, { allowIncrease? })` only shrinks the baseline unless an increase is allowed, keeps `why` / `ref`, and refuses partial runs and runs with errors. The app keeps its checks, baseline and context (`contextModule` exports `createContext(base)`).
- Moved from open-ketoan `tests/conformance/lib` (baseline, discover, pool, worker, judge). Proof: open-ketoan's 100 real checks run through this runner with the app's context give the same status and finding count as the app's own `selfcheck.mjs` (100/100). Test `packages/testing/test/conformance.test.mjs` (7 cases); turning off the "only shrinks" rule turns the ratchet case red.

### Added (SSO sign-in gets a core session that logout can revoke; lane R, SSO-CORE-1 for open-ketoan S045-23) <!-- [2026-12-11 01:14 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 -->

- `@bizcity/platform/core/auth-actions`: `issueExternalSession({ tenantId, userId, source, perms?, transport?, http?, requestId?, tx? })`. The app checks the external ticket itself (signature, expiry, audience, user match), then calls this to open a **core session**: a `user_sessions` row, a 30-minute access token with `ssn`, a rotating refresh token (cookie when `http` is given, JSON body otherwise). Before this an app signed an old-style token with no session row, so logout could not revoke a session that came in through SSO.
- `perms` given ⇒ the session's permissions are exactly that list (the external system decides). They are stored on the session (`user_sessions.granted_perms`, core migration **0026**, add-only) and every `core.auth.refresh` signs the same list again — never taken from the client. `perms` left out ⇒ permissions follow the user's roles as in a password sign-in; an empty array ⇒ no permissions.
- An inactive, pending, missing or other-tenant user ⇒ `AUTH_ACCOUNT_DISABLED`, no session opened. A malformed permission (more than 1 000, or outside `[A-Za-z0-9_.:*-]{1,120}`), a source that is not a short lowercase name, or a non-numeric id ⇒ `VALIDATION_ERROR`. Evidence `core.auth.external` records the session, transport, source and the number of granted permissions — no email, token or permission list.
- Test `packages/platform/test/auth-external.test.mjs` (8 cases on real Postgres, RLS role); removing the refresh carry-over turns the refresh case red.

## [0.8.0-beta.19] — 2026-12-11
<!-- [2026-12-11 01:06 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.19 — lane R (chủ duyệt "ok, phát hành beta.19", 2026-12-11) -->

> **Pre-release.** Contains every change merged into `main` after the beta.18 tag (`8d2c1968`, base `1253fc10`), up to `eb1f838a`: L-205 (requests rejected at validation are visible in the Inspector on the Runner — open-ketoan B4a needs it), UAR-06a export / restore, the Lean Code pilot and library advisory, DK-080 D11 (L-135, L-183, L-120, L-167, L-182) and **DK-080 D4 — BREAKING for packaging**: `fastify`, `kysely`, `zod` and `pg` are peer dependencies, so the app must declare them (see [docs/UPGRADING-0.8.md](docs/UPGRADING-0.8.md)). No new core migration.

> **Trust (rubric 0.7-draft, which adds `T09.code-quality`):** core 95.4 / 100, coverage 100 %, 1 blocker (`T01.public-api`, present since beta.14); `app:personal-assets` 100 / 100. `T09.code-quality` FAILS: code merged after the debt ledger (877 entries) added 2 new findings (`server/instance-transfer.ts` complexity, a clone in `platform/db/site-backup.ts`) and made 5 worse (`cli/cli.mjs` instance commands, `platform/config/env.ts`); to be simplified on `main`. The release gate baseline was re-recorded on rubric 0.7-draft at 95.4 with the owner's approval (2026-12-11). L-203 gate: open-ketoan `dev` runs all 234 migrations on this core. <!-- [2026-12-11 05:25 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.19 — Trust, L-203 -->

### Fixed (requests rejected at validation are visible in the Inspector on the Runner; lane R, L-205) <!-- [2026-12-11 12:48 AM Johnny Chu - Chu Hoàng Anh] L-205 -->

- `@bizcity/server` tagged the request span with the tenant at `preHandler`. A request rejected at validation (400 `VALIDATION_ERROR`) stops before that hook, so its span had no tenant and the tenant's Inspector filtered it out: "Open in Inspector" from the error's trace id returned NOT_FOUND. The hook now runs at `preValidation`. Found by open-ketoan B4a (the old runtime had this fix in its own copy; the Runner did not). Test `packages/server/test/l205-span-don-vi.test.mjs`.

### Added (move an app between two places that run the same release: export / restore; lane R, UAR-06a, AT-32 core part) <!-- [2026-12-11 12:06 AM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32) -->

- `@bizcity/server`: `exportInstance({ file, lock })` dumps the app database and writes `<file>.manifest.json` (release artifact: lock digest, core version and code digest; schema version; schema fingerprint per schema; row count per table; sha256). `restoreInstance({ file, lock, allowOtherArtifact })` restores only into an **empty** database of the same release artifact, then checks schema and row counts. New codes `UAR_BACKUP_INVALID`, `UAR_ARTIFACT_MISMATCH`, `UAR_RESTORE_TARGET_NOT_EMPTY` (the `UarCode` union grows; the API snapshot is rewritten).
- `@bizcity/cli`: `bizcity instance export <file.dump>` and `bizcity instance restore <file.dump> [--allow-other-artifact]` (reads the app's `bizcity.lock.json`). Runbook: `docs/uar/AT-32-XUAT-KHOI-PHUC.md`. AT-32 stays PARTIAL until Open-Setup calls these operations.

### Added (library advisory — Bizcity Open Library; bizcity-platform PHASE-005 · 30 V2-4) <!-- [2026-12-10 11:55 PM Johnny Chu - Chu Hoàng Anh] LCQ-04 -->

- `tools/kiem-thu-vien.mjs`: advisory check over `symbol-inventory advise` — new or re-signed public symbols in library packages (`@bizcity/module-sdk`, `@bizcity/contracts`, `@bizcity/testing`) without a TSDoc summary or `@bizcity-role` tag, compared with the latest release in bizcity-platform `library/`. Exit 0 always (advisory first, Q-LCL-8); exit 2 only when bizcity-platform is missing.

### Added (Lean Code pilot — code-quality debt ledger and trust check T09.code-quality; bizcity-platform PHASE-005 LCQ-05) <!-- [2026-12-10 10:56 PM Johnny Chu - Chu Hoàng Anh] LCQ-05 -->

- `bizcity.code-quality.json` + `tools/lean-code/`: pinned dev-only analyzers (ESLint + SonarJS, jscpd, dependency-cruiser; outside the pnpm workspace) and an initial debt ledger of **877** known findings on `881696ec`. The ledger may only shrink.
- `tools/kiem-lean-code.mjs`: wrapper for the new trust check **`T09.code-quality`** (not mandatory, weight 2 — owner to approve the weight in this PR); rubric 0.7-draft. Until the next `trust-scoreboard --run` the check is UNKNOWN, so the core score reads 95.4 instead of 97.0.

### Fixed (core P0 lessons for 0.8.0 — lane R, DK-080 D11) <!-- [2026-12-10 09:00 PM Johnny Chu - Chu Hoàng Anh] DK-080 D11 -->

- **L-135** `tools/kiem-tien.mjs`: new rule `R-MONEY-8.number` catches `Number(<money>)` and unary `+<money>` (the L-20 shape, `Number(row.so_tien)`); `so_tien` / `tien` count as money words. It found one real case: `document-spine.ts` read document totals with `Number()`; it now uses `decimalFromDb` (fails instead of returning a wrong number past 15 significant digits).
- **L-183** `tools/api-surface.mjs`: interface / class methods keep their parameters apart, with the same rule as functions — adding an optional parameter is an addition, not a type change. `docs/scoreboard/api-surface.json` rewritten in the new form (same 96 subpaths and 2 085 exports; the old tool reported 0 breaking changes on the same build).
- **L-120** `tools/kiem-dem.mjs --check` now runs in `pnpm test`. Two caches that only hold objects computed from code (`Intl.NumberFormat` in web-shell `format.ts`, permission-pattern RegExps in authz) are exempt with a reason; the ledger keeps `byHost`.
- **L-167** `tools/lib/import-scan.mjs` no longer treats `@ketoan/contracts` as a core package (it belongs to open-ketoan since 0.8.0-beta.3): `be-mat` "app uses a core name that no longer exists" drops to 0 on open-ketoan `dev`.

- **L-182** <!-- [2026-12-10 09:19 PM Johnny Chu - Chu Hoàng Anh] DK-080 D11 --> A wrong core configuration (for example an empty `JWT_SECRET` in production) now stops `node ops.mjs migrate` / `node main.mjs` with one line `UAR_CONFIG_MISSING: core configuration is invalid — … JWT_SECRET …` and the fix, instead of an `EnvError` stack trace. `@bizcity/platform` still takes its environment when it is loaded, but a wrong value is reported on first use instead of at import (new `assertEnv()`; the default `pool`, the JWT key, `SITE_MODE` and the inspector switch are read when used), and every `@bizcity/server` entry point checks the core configuration first. The app templates print UAR errors as one line.
- **L-120** `byHost` in `db/site-registry.ts` is exempt from `kiem-dem` by owner decision (it maps host names to sites before the core cache exists); the cache debt ledger is empty.

### Changed — BREAKING for packaging (shared libraries are peer dependencies; lane R, DK-080 D4 + D10) <!-- [2026-12-10 08:06 PM Johnny Chu - Chu Hoàng Anh] DK-080 -->

- `fastify`, `kysely`, `zod` and `pg` move from `dependencies` to `peerDependencies` in `@bizcity/platform` (all four), `@bizcity/server` (`fastify`, `kysely`), `@bizcity/catalog` and `@bizcity/module-sdk` (`kysely`, `zod`) and `@bizcity/contracts` (`zod`); ranges start at the versions the core is tested on (`^5.12.8`, `^0.28.20`, `^4.6.7`, `^8.13.1`). The app installs one copy; before, an app pinning another version got two copies and types / `instanceof` failed across the boundary. The packages keep the exact versions as `devDependencies` for the monorepo. `@bizcity/cli` and `@bizcity/testing` are unchanged.
- `templates/tarball-app` and `templates/extension-app` declare the four libraries at the tested versions (an auto-installed peer resolves to the newest in range, e.g. `pg` 8.23.1, which the core has not been tested on and `pnpm install --offline` cannot find); their tests (and the AT-31 fixture app) point only `@bizcity/*` at the tarballs.
- New [docs/UPGRADING-0.8.md](docs/UPGRADING-0.8.md): every 0.7 → 0.8 breaking change with the fix (peer dependencies, zod 4 / kysely 0.28, removed accounting transition code, behaviour changes, core migrations 0016–0025, apps that cover core migrations).

<!-- [2026-12-10 09:14 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.18 — hoà lại: thẻ v0.8.0-beta.18 (8d2c1968, gốc 1253fc10) KHÔNG có DK-080 D4 / D11 ⇒ hai mục trên ở [Chưa phát hành]; bản dựng từ main có D4 là 0.8.0-beta.19 -->
## [0.8.0-beta.18] — 2026-12-10
<!-- [2026-12-10 08:21 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.18 — lane R (chủ duyệt "ok, phát hành rồi tiếp", 2026-12-10) -->

> **Pre-release.** Contains every change merged into `main` after beta.17 (sections below), up to `1253fc10`: L-204 (raw database clients no longer crash the process), core roles matrix / restore and settings impact / scope for open-ketoan S046-5, web-shell DataGrid / PageHeader / KpiStrip for open-ketoan S046-9, the UIF checker in `@bizcity/cli`, and the L-203 release gate (app migrations on the candidate core). No new core migration. Not in this release: DK-080 D4 (peer dependencies), planned for the final candidate beta.

### Fixed (raw database clients no longer crash the process when the database drops them; lane R, L-204) <!-- [2026-12-10 07:37 PM Johnny Chu - Chu Hoàng Anh] L-204 -->

- L-202 covered site pools and connections borrowed from them. Core also opens raw `pg.Client`s (migrations, module migrations, runtime role, site backup / restore / create / delete / migrate, site provisioning) and a control pool. When the database closed one of them while it was idle (a site restore runs `pg_terminate_backend` on every connection to the site database; a database restart does the same), pg emitted `error` with no listener and the process exited. New `guardClient(client)` in `@bizcity/platform/db/site` attaches the same `bizcity.db.connection_lost` warn listener once; every raw client, the control pool and connections borrowed from it are wrapped. A test fails if a new unwrapped `new pg.Client(` / `new pg.Pool(` appears in core. Seen in open-ketoan `site-provisioning-trial` under load (57P01). Test `packages/platform/test/l204-client-tho.test.mjs`.
- `tools/api-surface.mjs` counted any quoted `@bizcity/...` string in an app as an import (for example the object key `'@bizcity/platform': url` in open-ketoan's packaging script), so the beta.16 snapshot recorded "app imports `@bizcity/platform`, which core does not export" and AT-10 has been red since. It now counts only import uses (`from`, `import()`, `import '…'`, `require()`, `vi.mock()`, `declare module`); snapshot re-taken (open-ketoan `origin/dev`, open-cake `origin/main`), 0 breaking.

### Changed (L-203 — release gate runs app migrations; lane R) <!-- [2026-12-10 07:33 PM Johnny Chu - Chu Hoàng Anh] L-203 -->

- Releasing now runs open-ketoan's real migrations on the freshly packed tgz before the GitHub Release is created: a step in `release.yml` after `dong-goi`, and `pnpm run kiem-migration-app -- --tgz dist-release` for releases cut locally. A new break against the core the app pins stops the release.

### Added (L-203 — app migrations on the candidate core; lane T, owner-assigned) <!-- [2026-12-10 07:20 PM Johnny Chu - Chu Hoàng Anh] L-203 -->

- `tools/migration-app-tren-ung-vien.mjs`: before releasing a core with new migrations, runs an app's real `db:migrate` (default open-ketoan, `--ref origin/dev`) on the candidate tgz (`--tgz <dir>`, or the core being edited, packed with `dong-goi --goc file:`) against a fresh database (`TEST_DATABASE_URL` needs CREATE DATABASE; the temporary database is dropped). On failure it reruns on the core the app pins to tell a new break (exit 1) from an app that is already broken (exit 3). Catches the beta.15 case: core `0025` needs a function the accounting database only gets from app migration `0041`. `--tu-kiem` runs 18 pure cases.

### Added (core roles and settings for open-ketoan S046-5c / S046-5d-2c: #577, #580; lane R) <!-- [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5 -->

- `core.roles.matrix` (#577), `GET /api/v1/roles/matrix`: every permission × every role (system roles and the tenant's own roles). Each cell gives `granted`, `from` (`role`, `base` or `allow`) and the deny rule that blocks it. It uses the same computation as `core.roles.get`. Archived tenant roles appear only with `includeArchived=1`. Guarded by `users:write`; not exposed to MCP or AI.
- `core.roles.restore` (#577), `POST /api/v1/roles/:key/restore`: re-activates an archived tenant role. A reason is required, the caller must hold every permission the role grants, and evidence is recorded as for `archive`. Existing assignments grant again at once. Calling it on an active role changes nothing. Role history shows the restore as `role_updated`, so the `RoleHistoryItem` schema is unchanged.
- `core.settings.impact` (#580), `GET /api/v1/settings/values/:key/impact`: the HTTP door for `settingImpact`, gated by `settings:write`. It previews one change without writing: retroactive date, locked period, later versions in the same scope, pending intake, and missing basis.
- `scope` and `scopeId` on `core.settings.get` and `core.settings.values` (#580): read at a base tier or an app-declared tier (for example `?scope=accounting_unit&scopeId=12`, which replaces open-ketoan's `?accountingUnitId=12`). Unknown tiers and a missing `scopeId` are rejected. Another user's `user` tier needs `settings:write`. `settingScopeKeys()` lists the tiers.
- `registerSettingsGroups(fn)` (#580): the app chooses the group of each key in `core.settings.values` and `core.settings.overview` (open-ketoan: `duyet`, `ketoan`, `nhaplieu`, `he-thong`). A function that returns `undefined` falls back to the key's domain. Also exported: `settingGroupOf` and `SettingsGroupFn`.

### Added (web-shell for open-ketoan S046-9: #594, #593, #597; lane R on behalf of lane I, owner 2026-12-10) <!-- [2026-12-10 06:40 PM Johnny Chu - Chu Hoàng Anh] S046-9 -->

- `DataGrid` (#594): four props open-ketoan added after the core copied the grid. `defaultGroups` opens the table grouped by these columns (ignored in server mode). `slim` (open-ketoan `gon`) drops the "rows · Export · Columns" bar but keeps the filter row; the total row reads "Sum"; a "Total: N" bar sits under the table, with a Clear button while filtering. `hideCount` (open-ketoan `khongChan`) hides that bar except while filtering. `columnsRef` lets a button outside the table open the column chooser; give that button `data-bz-grid-columns`. Defaults unchanged. `Modal` `wide` / `small` were already in the core (slice 4), so nothing to add there.
- `PageHeader` (#593): stable classes on the built-in buttons (`bz-page-refresh`, `bz-page-print`, `bz-page-help`), `extra` wrapped in `bz-page-extra` (`display:contents`, layout unchanged), and a `className` passthrough. Apps hide or restyle buttons by class instead of matching translated titles.
- `KpiStrip` (#597), new subpath `@bizcity/web-shell/kpi-strip`: a presentational row of KPI cards for list screens, replacing open-ketoan `KpiCards`. Items have `label`, `value` (`null` shows "…"), `tone`, `icon`, `sub`, `hint`, `money`, and `href` (with `onNavigate`) or `onClick`; an item with neither is disabled. The "as of" time shows on each card. A collapse toggle is remembered per device under `storageKey`, so an app can keep its old key. Tokens only; `ScreenStyles` includes its CSS. Pure helpers `kpiValueText` and `kpiTimeText` are exported.

### Added (UIF checker ships in @bizcity/cli; lane T, UIF-CLI-1/2) <!-- [2026-12-10 06:53 PM Johnny Chu - Chu Hoàng Anh] UIF-CLI-1 -->

- `bizcity uif check [--app <dir>] [--strict] [--write [--allow-increase]] [--platform <dir>] [--json]`: the UIF application gate (declaration, no per-type tables, no direct item-state writes, golden-path test, step event) compared with the app's `bizcity.uif-no.json`; more violations than the ledger = exit 1 (`CLI_UIF_FAILED`), a ledger write that would grow is refused (`UIF_LEDGER_WOULD_GROW`). Apps no longer need an open-silk checkout next to them. `tools/kiem-uif-ung-dung.mjs` keeps its flags and output and now calls `packages/cli/src/uif-check.mjs`.
- AC-6 (step event) also accepts the core loader `loadItemTypesFile(file, { module })`, which registers `<module>.item.stepped` itself (UIF-CLI-2). Without `module` it still fails. Fixtures `dung-nap-tep`, `sai-nap-tep-khong-module`.

## [0.8.0-beta.17] — 2026-12-10
<!-- [2026-12-10 04:57 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.17 — lane R (chủ duyệt "tiếp tục, xong tự merge và phát hành beta.17", 2026-12-10) -->

> **Pre-release.** One addition after beta.16: DU-I5b (below), assign / change / remove the item of a registered unit. No new core migration; API only grows (0 breaking). Lets open-ketoan move asset cards onto core Item Serial (ADR-0017 K2 + K3).

### Added (assign the item of a registered unit; lane R, DU-I5b, ADR-0017 §3 revised) <!-- [2026-12-10 03:48 PM Johnny Chu - Chu Hoàng Anh] DU-I5b -->

- `assignSerialItemTx` / `itemSerials.assign`: attach, change or remove the item of a registered unit. Changing or removing an attached item needs `reassign: true` (ADR-0017 D4); the flag `bizcity.serial_reassign` is set only for that statement. Unknown unit ⇒ NOT_FOUND; same item ⇒ no write (`changed: false`); serial number already used under the new item ⇒ CONFLICT `SERIAL_NO_TAKEN`; ITEM_MASTER port checks the new item.
- `serialsByIdTx` / `itemSerials.byIds`: look units up by ID without failing on missing ones.
- `@bizcity/module-sdk` exports both. Needed by open-ketoan, whose asset cards can change item after creation (K2 + K3).
- ADR-0017 §3: K2 / K3 revised from the measured open-ketoan code (every unit card becomes a core unit, quarantined when it has no item, Q-70-9; foreign key on a generated column; card code not copied).

## [0.8.0-beta.16] — 2026-12-10
<!-- [2026-12-10 03:45 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.16 — lane R (chủ duyệt "ok phát hành rồi tiếp", 2026-12-10) -->

> **Pre-release.** One fix after beta.15: L-202 (below). No new core migration, no API change. Lets open-ketoan finish PHASE-045 B4c-2 (fault injection mid-transaction).

### Fixed (a dropped database connection no longer crashes the API process; lane R, L-202) <!-- [2026-12-10 08:57 AM Johnny Chu - Chu Hoàng Anh] L-202 -->

- When a PostgreSQL connection dropped (database restart, `pg_terminate_backend`, network cut), pg emitted `error` on a client nobody listened to: pg-pool removes its listener while a connection is borrowed, and the core pool had no `pool.on('error')`. Node raised `uncaughtException` and `installProcessHandlers` exited the process, taking every in-flight request with it. Site pools now listen (`registerSitePool`), and every borrowed connection gets a listener once (`guardPoolClient`, called by `db/client.ts`); both log one warn line `bizcity.db.connection_lost`. The query on that connection still fails through its promise and the pool drops the connection. Found by open-ketoan B4c-2 fault injection. Test `packages/platform/test/l202-mat-ket-noi.test.mjs`.

## [0.8.0-beta.15] — 2026-12-10
<!-- [2026-12-10 01:15 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.15 — lane R (chủ duyệt "xong thì phát hành", 2026-12-10) -->

> **Pre-release.** Contains every change merged into `main` after beta.14 (sections below).
>
> **Item Serial and the Universal Item Framework in the SDK:** core migration **0025** (`item_serials`, `item_serial_lines`) runs on upgrade; it only adds tables. `CoreDatabase` gains these two tables (type-level addition). `@bizcity/module-sdk` now exports the item-type, item-step and item-serial APIs, and `loadItemTypes` / `loadItemTypesFile` load `bizcity.item-lifecycle.json` in core. No breaking change (api-surface: 0 breaking).

### Added (load item types from the app declaration in core; lane R, DU-I1) <!-- [2026-12-10 12:28 AM Johnny Chu - Chu Hoàng Anh] DU-I1 -->

- `loadItemTypes(declaration, { module })` and `loadItemTypesFile(file, { module })` in `core/item-types.ts`, exported by `@bizcity/module-sdk`: register every type of `bizcity.item-lifecycle.json` (parents first, in any order), then the module's `<module>.item.stepped` event. Reloading the same declaration is harmless (restart, module reload); same key and version with different content ⇒ CONFLICT (raise `version`, R-STD-UIF-8); an inheritance cycle or missing parent ⇒ VALIDATION.
- The two identical loader copies in `templates/item-business-app` and `templates/item-lifecycle-app` now call the core loader (no third copy in each new app). Test `test/item-types-load.test.mjs`.

### Added (Item Serial — one identity per physical unit; lane R, DU-I5, ADR-0017) <!-- [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 -->

- Core migration **0025** adds `item_serials` (one `item_id` → many `seri_item_id`; manufacturer serial with a normalized copy and a uniqueness scope `serial_ns`, internal tag `code`, issuing source doc / line / ordinal) and `item_serial_lines` (append-only unit ↔ document-line trace). No money, account or depreciation columns. RLS per tenant; units are never deleted; the item of a unit changes only inside an approved adjustment (`bizcity.serial_reassign = on`).
- `core/item-serials.ts`: `itemSerials.register / get / find / ofItem / history / ofDocument / states`; `registerSerialsTx` (data migration; `adoptExisting` keeps IDs already issued); optional port `ITEM_MASTER` (unknown item ⇒ NOT_FOUND; no port ⇒ `itemVerified: false`); and `recordSerialSteps`, a per-unit lifecycle step that locks the units, rejects a step whose `fromState` is not the unit's current state (`SERIAL_STATE_MISMATCH`, so no double sale, also under two concurrent sessions), reuses `recordItemSteps` for links / version / event, and replays without writing twice.
- Contracts `item-serial.ts`: `ITEM_TRACKING_MODES` (`none | lot | unit | lot_unit`), `validateUnitTracking` (unit ⇒ an integer quantity and exactly that many distinct IDs; quantity / lot ⇒ no fake serials), `normalizeSerialNo`.
- `@bizcity/module-sdk` now exports the Universal Item Framework (`defineItemType`, `assertItemCapability`, `itemTransition`, `recordItemSteps`, `ITEM_STATE`, `registerItemStepEvent`) and Item Serial, so modules no longer need `@bizcity/platform/core/*` for it.
- Test `test/item-serials.test.mjs` (PostgreSQL): 100 units of one item, scope-aware duplicate serials, all-or-nothing batches, wrong item / tenant, two-way trace, replay, double sale, concurrency, rollback. `api-surface --check` lists the two new `CoreDatabase` members as required (read-only type; re-snapshot at release).
- Plan: `docs/phases/PHASE-005-*/33-CHUYEN-GIAO-DOCUMENT-UIF.md` (spec v1.1 vs code, ownership matrix, baseline numbers, six steps).

### Added ("My tasks" in the sample app; lane I, S003-9) <!-- [2026-12-10 12:09 AM Johnny Chu - Chu Hoàng Anh] S003-9 — Việc của tôi ở app mẫu -->

- The sample app mounts the core task actions (`core.task.create`, `core.task.complete`, `core.task.mine`, `core.task.of`) and gets a "Việc của tôi" menu entry (`#/viec-cua-toi`) that renders `MyTasks`: overdue tasks first, a Done button per task, the title opens the record.
- `refTarget(refOrLink)` in `notify-bell`: turns a core ref (`vidu.tai-san:12`) or a `refLink` (`/app/vidu/tai-san/12`) into `{ entity, id }`, anything else into `null`. The sample app uses it for task titles and for bell notifications that point at a record (before, only import links opened).
- `MyTasks`: the Done button is a `Btn` (`data-act="task-done"`); CSS `.bz-tasks`, `.bz-task`, overdue line in the warning token.
- Test `test/viec-cua-toi.test.mjs` (includes HTTP); browser self-check `docs/tools/viec-cua-toi.selfcheck.js` (read-only).

### Added (Platform status screen; lane I, S003-13, mockup f5) <!-- [2026-12-09 11:39 PM Johnny Chu - Chu Hoàng Anh] S003-13 — màn Tình trạng nền tảng -->

- `PlatformStatus` (+ `PlatformStatusStyles`) shows the ERP-12 scoreboard: one % card per app (average level / 4), the version and measure date, a table of shared primitives × apps with level 0–4 badges (evidence on hover), the level legend and the biggest gaps. Four states: loading, read error (with a fix hint), invalid file (`parseScoreboard` names the item and app that is wrong), empty.
- The app supplies the data (`board`, or `load` returning the parsed `scoreboard.json`); the screen makes no network call itself. The sample app serves `/scoreboard.json` from `docs/scoreboard/` and adds "Tình trạng nền tảng" to its menu (`#/tinh-trang`).
- Model `scoreboard-model.ts`: `parseScoreboard`, `appPercent`, `SCORE_LEVELS`. i18n `ps.*` (vi, en). Test `test/tinh-trang-nen-tang.test.mjs` (reads the repo's real scoreboard); browser self-check `docs/tools/tinh-trang-nen-tang.selfcheck.js` (read-only).

### Added (export the visible columns; lane I, doc 43 §4, owner approved Q-XC-1…3) <!-- [2026-12-09 11:00 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột — chủ duyệt Q-XC-1…3, phần web-shell -->

- When the user hides list columns, `ListScreen`'s Export sends `columns=<visible>,…` in table order, and the Export menu says "Export N / M visible columns". With no hidden column nothing is sent, so the file is the same as before.
- Today's core rejects the unknown `columns` key (`VALIDATION_ERROR`, `details.field: "columns"`, measured over HTTP). Export then retries once without it, delivers the full file and says "This core cannot export chosen columns yet". Any other error is reported as before, with no retry. Once the core supports `columns` and echoes it in the result (doc 43 A1, A9), the notice disappears with no web-shell change.
- Model: `exportColumns`, `withExportColumns`, `runExport`, `isColumnsRejected`, `exportColumnsHonored`. DataGrid gains `onHiddenChange`. CSS `.bz-state.bz-warn`, `.bz-export-cols`. i18n `list.export_cols`, `list.export_cols_unsupported` (vi, en).
- Test `test/xuat-theo-cot.test.mjs` (includes HTTP); browser self-check `docs/tools/xuat-theo-cot.selfcheck.js` (read-only).
- Doc 43 corrected: `parseListQuery` rejects unknown keys; it does not ignore them.

## [0.8.0-beta.14] — 2026-12-09
<!-- [2026-12-09 10:42 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.14 — lane R (chủ duyệt "release beta.14", 2026-12-09) -->

> **Pre-release.** Contains every change merged into `main` after beta.13 (sections below).
>
> **Breaking in `@bizcity/web-shell`:** the `period-model` exports shipped in beta.13 (`PERIODS`, `Period`, `PeriodOrCustom`, `periodRange`, `periodValue`, `periodOf`, `periodPick`, `isoDay`) are removed in favour of the core period set (`date-model`; S003-15e below). open-ketoan and open-cake do not import them.
>
> **Fixes:** the API key "last used" write no longer leaks an unhandled rejection when the database closes right after a request (L-200; open-ketoan tests on UAR); `bizcity status` reads the new health envelope. **List screens (lane I):** hidden columns saved per user, filter from the column header, list footer ("Showing X of Y", rows per load, back to top), one behaviour for every sheet with ui-kit `Btn` buttons, period box on the core period set.

### Added (hidden list columns saved per user; lane I, DX-UI Q-DT-6) <!-- [2026-12-09 10:35 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 -->

- `ListScreen` / `ScreenRenderer` take `columnsKey`: a personal-preference key (type `json`) the app registers with `registerUserMetaKeys`, like `viewsKey`. The columns a user hides with "Columns" are then stored through `core.me.meta` and follow the user to any browser or device. Column widths stay per device. Without `columnsKey`, nothing changes.
- The value is a map by screen key (`{ "<screen>": ["<hidden>", "!<shown default-hidden>"] }`); "Reset" removes the screen's entry. If the read fails the list uses the device's choice; if a save fails the change is undone and the list says why (`list.columns_save_failed`).
- Model `column-prefs-model.ts`: `hiddenColumnsOf`, `withHiddenColumns`, `withoutHiddenColumns`, `nextColumnsValue`. DataGrid gains `hiddenColumns` (controlled hidden columns).
- The sample app registers `vidu.cot_an` and passes it. Test `test/cot-theo-nguoi.test.mjs` (includes HTTP); browser self-check `docs/tools/cot-theo-nguoi.selfcheck.js` (read-only).
- Not yet: export by the visible columns (doc 42 row 6, needs the `bizcity_list@1` proposal first).

### Fixed (API key "last used" write no longer leaks an unhandled rejection; lane R, L-200) <!-- [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] L-200 -->

- `core/auth` updated `api_keys.last_used_at` in the background with `void …execute()`; if the database closed right after the request (server shutdown, a test calling `closeDb()`), the failed UPDATE became an unhandled rejection ("driver has already been destroyed"). The write now goes through `touchApiKeyLastUsed(id)`, which never rejects. Test `packages/platform/test/l200-touch-api-key.test.mjs`.

### Added (filter from the column header; lane I, DX-UI Q-DT-2) <!-- [2026-12-09 10:24 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 -->

- In `ListScreen` every column listed in `filters` has a ▾ button in its header (`.bz-grid-funnel[data-col]`, lit while the URL filters that column). It opens a popover (`ColumnFilterPop`) with the same operators and inputs as the "All filters" sheet and writes the same URL keys `f.<column>.<op>`; other columns' filters, search and sort are kept, paging restarts.
- Model: `applyColumnDraft(st, row)` and `clearColumnFilter(st, field)` ("Clear this column"). DataGrid server mode gains `server.headerFilter` and an exported `PopShell` (Esc / click outside closes); grids without it are unchanged. The filter sheet's value input is now one shared function.
- i18n `grid.col_filter`, `filter.clear_col` (vi, en). Test `test/loc-cot.test.mjs` (includes HTTP); browser self-check `docs/tools/loc-cot.selfcheck.js` (read-only).

### Changed (sheet buttons are ui-kit `Btn`; lane I, DX-UI Q-DT-5 step 2b) <!-- [2026-12-09 09:49 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b -->

- The filter sheet (pin, Clear all, Cancel, Apply), the add / edit sheet (Cancel, primary), the "More information" sheet and every footer of the import sheet now render ui-kit `Btn` (`bz-btn`, `bz-btn-primary`, `bz-btn-sm`); the primary button keeps `bz-primary`; on the import sheet `aria-busy` now appears only while a step runs.
- Screens look the same with or without `UiKitStyles`: `.bz-sheet button` and `.bz-sheet .bz-primary` still style them (L-99).
- Test `test/nut-sheet.test.mjs`; browser self-check `docs/tools/sheet-chung.selfcheck.js` gains row 4 (header / footer buttons are `Btn`).

### Changed (one behaviour for every sheet; lane I, DX-UI Q-DT-5 step 2a) <!-- [2026-12-09 09:33 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2a -->

- ui-kit exports `useSheetBehavior(open, onClose, { busy, root })` with `lockScroll`, `focusFirstField` and `FIRST_FIELD`: Esc closes (not while busy), the page stops scrolling, the cursor goes to the first field. ui-kit `Sheet` and web-shell `SheetFrame` (filters, forms, edit) both use it.
- ui-kit `Sheet` now also locks page scroll and focuses the first field (before: Esc only), e.g. the invite, settings and role sheets.
- Markup and CSS of both frames are unchanged (`.bz-sheet-overlay` keeps its own CSS so screens look the same with or without `UiKitStyles`, L-99).
- Browser self-check `docs/tools/sheet-chung.selfcheck.js` (read-only). Step 2b: see above.

### Added (list footer: "Showing X of Y", rows per load, back to top; lane I, DX-UI Q-DT-1) <!-- [2026-12-09 09:22 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 -->

- `ListScreen` has a footer under the table (owner decision Q-DT-1, 2026-12-04: keep the cursor, no page numbers): **Showing X rows** + **Count all** (asks the core with `count=exact` only when clicked, one row, same filters), then **Showing X of Y rows**; **Load more**; **Rows per load** 25 / 50 / 100 / 200 (in the URL as `limit`, 50 is the core default and is not written; changing it goes back to the first page); **↑ Back to top** once more than one page is loaded.
- `model`: `ListState.limit`, `PAGE_SIZES`, `DEFAULT_PAGE_SIZE`, `pageSizeOf`, `countTotal`. `parseListUrl` drops any other `limit`. Saved views do not keep the page size. `ListProps.initial.total` (already in the type) now shows the counted total.
- Browser self-check `docs/tools/dang-xem.selfcheck.js` (read-only).

### Changed (period box uses the core period set; lane I, S003-15e) <!-- [2026-12-09 09:01 PM Johnny Chu - Chu Hoàng Anh] S003-15e -->

- The **Period** box of "All filters" now uses the same 12 periods and labels as `DateRange` (`date-model` `PERIOD_KEYS` / `periodRange` / `presetOf`, the open-ketoan set): adds This full month / quarter / year, drops "Last 7 days"; "Custom" is the empty choice, as in `DateRange`.
- Removed the duplicate `period-model` module added by S003-15c (shipped in beta.13): `PERIODS`, `periodRange` (object form), `periodValue`, `periodOf`, `periodPick`, `isoDay` and the `filter.period.*` labels. New helpers in `model`: `hasPeriod`, `draftPreset`, `draftOfPreset` (draft "from..to" ⇄ core period key).

### Fixed (`bizcity status` after the health envelope change) <!-- [2026-12-09 09:20 PM Johnny Chu - Chu Hoàng Anh] S045-13 H1/H2 -->

- `bizcity status` unwraps the BIZCITY-API-v1 envelope of `/api/v1/system/health/ready` (beta.13), so it prints and returns `{ ok, state, checks }` again instead of an empty state. Apps that still answer with the flat body keep working. Caught by AT-35 ② on the full chain.

## [0.8.0-beta.13] — 2026-12-09
<!-- [2026-12-09 07:57 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.13 — lane R (chủ duyệt "Duyệt phát hành beta.13", 2026-12-09) -->

> **Pre-release.** Contains every change merged into `main` after beta.12 (sections below).
>
> **Breaking for readers of the health body:** `@bizcity/server` health / ready now use the BIZCITY-API-v1 envelope (`data` / `error.code = NOT_READY`); status codes are unchanged. Apps add their own fields with `createServer({ healthInfo })`.
>
> **For open-ketoan PHASE-046 round C:** `mountHelpRoutes` / `mountPrintRoutes` take the action set built once, so the app can build twice in one process. Also: developer console + tools & monitoring settings in the core (round D1), site provisioning API + `site` command + control migrations (round D2), OpenTelemetry SDK as optional dependency (D1b), list toolbar per mockup f15 + bulk archive, period picker and pin-left in "All filters" (f16), action id aliases, Ctrl K search over records and actions, archive / restore on entity screens, Inspector on by default.
### Added ("Pin to the left" for "All filters"; lane I, S003-15d) <!-- [2026-12-09 08:36 PM Johnny Chu - Chu Hoàng Anh] S003-15d -->

- The "All filters" sheet has a **📌 Pin to the left** button (mockup f16). Pinned, the filter pane stays on the left of the list: not a dialog (no overlay, no scroll lock), Apply keeps it open, **Unpin** returns to the sheet. The draft follows the URL (removing a chip updates the pane).
- The choice is remembered per device (`localStorage` key `bizcity.filters.pinned`), not in the URL: it is a display preference, the filters themselves stay in the URL. Phones (≤ 640 px) never pin; "+ Add filter" opens the sheet as before.
- New pure module `filter-pin-model` (`readFilterPinned`, `saveFilterPinned`, `canPin`, `FILTER_PIN_KEY`); `ListProps.initialPinned` and `FilterSheet` props `pinned` / `onPin`.
- Browser self-check `docs/tools/ghim-loc.selfcheck.js` (read-only).

### Added (period picker in "All filters"; lane I, S003-15c) <!-- [2026-12-09 08:25 PM Johnny Chu - Chu Hoàng Anh] S003-15c -->

- The "All filters" sheet shows a **Period** box in front of From / To for every `date` filter compared "between", per the approved mockup f16: Today, Yesterday, This week (from Monday), Last 7 days, Month to date, Last month, Quarter to date, Last quarter, Year to date, Last year, Custom. Picking a period fills both dates; typing dates by hand switches the box to Custom; "— Period —" clears the date filter. `datetime` filters get no box ("to date" would cut off the last day).
- New pure module `period-model` (`PERIODS`, `periodRange`, `periodValue`, `periodOf`, `periodPick`, `hasPeriod`, `isoDay`): dates follow the user's local calendar, "today" is passed in (`FilterSheet` takes an optional `today` for tests and server rendering).
- Browser self-check `docs/tools/ky-loc.selfcheck.js` (read-only).
- Not yet: "📌 Pin left" and the org-unit tree of f16 (S003-18, needs core data).

### Added (site provisioning: Provisioning API, `site` command, control migrations — lane R, S046-15 round D2) <!-- [2026-12-09 12:20 AM Johnny Chu - Chu Hoàng Anh] S046-15 -->

- `core/sites/provisioning-routes.ts`: the Provisioning API (`bizcity_site_provisioning@1`) moves from open-ketoan into the core with the same 14 routes under `/_sites/v1/*`, the same response shapes and the same error codes, so the Hub contract does not change. It answers only when `SITE_MODE=multi` and the request host equals `SITE_ADMIN_HOST`; otherwise it returns 404 like a missing route. Callers authenticate with a `prov_…` key (stored hashed, optional IP list). Every write needs an `Idempotency-Key`: the same key with the same body returns the same job, and a different body returns 422. Mount it with `app.register(provisioningRoutes)`.
- `core/sites/provisioning.ts`: the job runner behind it. Jobs cover create site, suspend, resume, backup, restore, soft delete and owner password reset. Jobs stuck for more than 2 hours are marked failed with `JOB_INTERRUPTED`. The owner's initial password is encrypted with `SITE_SECRET_KEY` and returned once, on the first read of the finished job.
- `db/site-create.ts`: `createSiteWithOwner()` and `listSites()`. The core does not know the app's business data, so the app registers the step that sets up a new site (first tenant, owner account, sample data) with `registerSiteSeeder(fn)`. Without a registered step, creating a site is refused before any database is created.
- `core/sites/site-cli.ts`: the `site` command (`create`, `list`, `key-create`, `migrate`, `backup`, `backups`, `backup-import`, `restore`, `suspend`, `resume`, `delete`, `undelete`, `sweep`). Apps call `runSiteCli(argv, { migrateExtras, close })` from their own entry point; `migrateExtras` holds the app's extra per-site migration steps.
- `packages/platform/db/control-migrations/0001…0007`: the control database migrations ship with the core, byte-identical and with the same file names as open-ketoan's, so an existing install does not run them again. `CONTROL_MIGRATIONS_DIR` resolves in this order: the environment variable, `<app>/db/control-migrations` if it exists, then the core's copy (`PLATFORM_CONTROL_MIGRATIONS_DIR`).
### Changed (OpenTelemetry SDK is an optional dependency — lane R, S046-15 round D1b) <!-- [2026-12-08 11:55 PM Johnny Chu - Chu Hoàng Anh] S046-15 -->

- `@bizcity/platform`: the seven OpenTelemetry SDK packages (`sdk-trace`, `exporter-trace-otlp-http`, `resources`, `core`, `context-async-hooks`, `instrumentation`, `instrumentation-undici`) move from `dependencies` to `optionalDependencies`. Only `@opentelemetry/api` stays required; it is small and does nothing without an SDK.
- `initTracing()` keeps its synchronous signature and loads the SDK when called. If the SDK is missing (installed with `npm --omit=optional` or `pnpm --no-optional`), tracing turns off the same way as `OTEL_SDK_DISABLED=true`: no spans and no trace ids, and the app still runs. `traced` and `withSpan` still run their callbacks.
- New `tracingSdkMissing()` returns the reason tracing is off, or `null`. `@bizcity/server` logs it as one warning at startup (app logger, or a process warning when the logger is off).
- Installs that keep optional dependencies (the default) behave as before.
### Changed (list toolbar per mockup f15 + bulk archive; lane I, S003-15b)

- `ListScreen` toolbar follows the approved mockup f15, in a fixed order: **+ Add** | **⟳ Reload · ⬇ Export ▾ · Import…** | app slot. Several export formats sit in one "Export ▾" menu (native `details`, no new state); a single format stays one button. Reload re-reads the current page of the same filter. Buttons the viewer may not use are absent (the core sends only allowed actions).
- Bulk bar: an `archive` action declared in `bulk` now reads **Archive…** in the Active scope (asks in a centered `Confirm` with the number of rows) and **Restore** in the Archived scope (sends `restore: true`). Before, it showed the raw "Archive / restore …" label, ran without asking and always sent `restore: false`, so archived rows could not be restored in bulk.
- `runBulk(call, action, ids, common?)`: optional input merged into every row (the row `id` always wins). `ListProps.initialPicked` for server rendering.
- Not yet (need core actions): Duplicate, Print, Trash of f15/f17; org-unit tree of f16 (S003-18).

### Changed (core health follows the API envelope — lane R, open-ketoan S045-13 H1/H2) <!-- [2026-12-09 07:46 PM Johnny Chu - Chu Hoàng Anh] S045-13 H1/H2 -->

- `GET /api/v1/system/health` and `GET /api/v1/system/health/ready` of `@bizcity/server` now answer in the BIZCITY-API-v1 envelope. Health: `{ ok: true, data: { status: "up", state, time, kernel } }`. Ready: `{ ok: true, data: { status: "ready", state, time, checks } }`; not ready is 503 `{ ok: false, error: { code: "NOT_READY", message, requestId, details: { state, checks } } }` through the core error handler. Before, the bodies were `{ ok, state, core }` and `{ ok, state, checks }` with no `data` and no error code, which broke apps whose contract and monitors read `data.status` (open-ketoan B4a parity: `diagnostics`, `self-service`). **Breaking for readers of the body:** read `data.state` / `data.checks` (or `error.details` on 503); the status codes are unchanged. `core` is now `data.kernel`.
- New `createServer({ healthInfo })`: fields the app adds to `data` of both routes (app version, standard, book mode). Called on each request; must not touch the database.

### Added (Ctrl K search: "Actions" group; lane I, S003-20c)

- `MenuSearch` takes an optional `commands`: typing "add employee" shows **Add employee** under an "Actions" group (between screens and records); ↑ ↓ / Enter go across screens, actions and records. `commandsFromScreens(screens, toCreate)` builds one command per screen that has a form view and a `create` action — the core sends only actions the viewer may run, so a person without the write permission gets no command. `searchCommands` matches label and screen name, accent-insensitive, every word required, 5 at most.

### Changed (Ctrl K search: exact matches first; lane I, S003-20b)

- Record results of the Ctrl K box are ranked on screen: a record whose name, code or document number equals what was typed comes first, then those that start with it, then the rest in the core's order; a source with an exact match moves above the others. Comparison ignores accents, case, spaces, dashes, dots and slashes ("pt 0012" matches "PT-0012"), so Enter right after typing a document number opens that document. Nothing is dropped. New `matchRank` / `rankGroups` in `record-search-model.ts`.

### Fixed (S046-14 — mount help / print actions once; lane R)

- `mountHelpRoutes(app, o, actions?)` and `mountPrintRoutes(app, o, actions?)` take the action set built once (`helpActions(o)`, `printProfileActions(o)`), like `mountLibraryRoutes(app, actions)`. Before, each call built new action objects, so building the app a second time in one process (an app's test suite, or the Runner path running beside the old path) threw "Trùng mã action". Without the third argument the behaviour is unchanged. Tests: `packages/platform/test/gan-action-mot-lan.test.mjs`.
### Changed (Inspector on by default for every app; open one trace from outside — lane I, S006-I5-4) <!-- [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 -->

- `INSPECTOR` empty or unset now resolves to `dev` when `NODE_ENV=development` (still off in `test` and `production`; `INSPECTOR=off` turns it off on a dev machine). New pure `resolveInspectorMode(mode, nodeEnv)`.
- `OpenSilkFooter` mounts the Inspector bar above itself by default (`inspector={false}` to opt out). In this `auto` mode the bar hides itself when the server has no `core.inspect.*`, Inspector is off, or the user lacks `devtools:read`. One bar per page; the bar ships its own CSS.
- Open the Inspector on one trace from outside: URL `?soi=<traceId>&soi_the=<tab>` (F5 keeps it, Back closes it), `openInspector(traceId, tab?)` and `inspectorHref(traceId, tab?)` from `@bizcity/web-shell/inspector-bar`; pure helpers `readSoi`, `soiHref`, `autoTab` in `inspector-model`. Without a tab the panel opens on Errors when the trace failed, otherwise Overview.

### Added (developer console + tools & monitoring settings — lane R, S046-15 round D1) <!-- [2026-12-08 10:00 PM Johnny Chu - Chu Hoàng Anh] S046-15 -->

- `core/devtools/actions.ts`: the developer console moves from open-ketoan into the core with the same 10 action ids, paths and response shapes (`core.devtools.status / trace / request / evidence / logs / traces / summary / module-errors / ops.health / ops.alerts`, all `GET /api/v1/system/devtools/*`, `devtools:read`, no MCP, AI denied). It is a read-only proxy to Tempo, Loki, Prometheus and Alertmanager. The server attaches the tenant filter, and queries are closed templates with escaped values. A trace from another tenant returns the same 404 as a missing one. Log fields and span attributes come from allow-lists, and each user can make 30 queries per minute. Ops mode requires `DEVTOOLS_OPS=true`, the tenant owner and a single-tenant install. Mount it with `mountDevtoolsRoutes(app, o)` or `app.register(devtoolsPlugin(o))`; the plugin writes one access-log line per call.
- `DevtoolsOptions` holds what depends on the app: `text` (playbook codes from the app's runbook, the layer-K sentence, where source addresses are configured, the runbook link), `probes` (default `CORE_PROBES`: API, database, event delivery) and `dashboards` (default `CORE_DASHBOARDS`). The core defaults name no app runbook and include no ledger probes. `devtoolsActions(o)` does not touch process state, so listing actions (registry, API snapshot) never changes the wording an app mounted.
- `core/devtools/cong-cu.ts`: tools & monitoring settings move with them (`core.system.cong-cu.save`, `PUT /api/v1/system/cong-cu`, plus `GET /api/v1/system/cong-cu` and `/links`; originally contributed by Nguyễn Văn Thủy to open-ketoan). Loki and Tempo addresses saved there apply to the console immediately, without a restart.
- `CongCuConfig.ketNoiIps` (allowed IPs for the connection key), matching open-ketoan.

### Added (Ctrl K search finds records too; lane I, S003-20a)

- `MenuSearch` (nav-kit) takes an optional `records: { call, hrefOf?, limit? }`: besides the screens of the menu it calls the core `core.search.query` (GET /api/v1/search) and lists matching records grouped by source (customers, items, document numbers…), below the screens. Calls only for 2–100 characters, 250 ms after typing stops; an older answer is dropped. ↑ ↓ / Enter go across screens and records; a record without a link shows dimmed and is not selectable; "more" note when a source has more. No read permission ⇒ screens only; ended session ⇒ "sign in again"; other errors ⇒ one line, screens still work.
- `record-search-model.ts`: `recordGroups`, `hrefFromScreens` (a source = the `list.action` of a screen with a detail view ⇒ link to that detail), `navOrder`, `runRecordSearch`; `MenuSearchDrop` (the drop list, renders on the server).
- Browser self-check `docs/tools/tim-ban-ghi.selfcheck.js` (one read-only call to /api/v1/search).

### Added (archive / restore on entity screens; lane I, S003-15a)

- `DetailScreen`: an entity with `lifecycle: 'archive'` shows **Archive…** (asks in a centered `Confirm` and states the consequence: leaves the Active list, data and history stay, restorable) or **Restore** (one click) depending on the record; the raw "Archive / restore …" button that called the core without asking is gone. After either, the record and its Activities are read again. Core errors show a specific sentence and a fix (`archive.reason.*` / `archive.fix.*`).
- `ListScreen`: an **Active / Archived** scope next to the filter chips for entities the core marks `list.archived`. It lives on the URL as the core parameter `f.archived_at.null=false` (F5 and shared links land on the same scope), is not a chip, and is kept by the All-filters sheet, column filters, chip removal and saved views. Empty Archived scope has its own sentence.
- `ListState.archived` (optional), `archive-model.ts` (`withScope`, `archiveVerbFor`, `runArchive`, …), `archive.*` texts in Vietnamese and English.
- Browser self-check `docs/tools/luu-tru.selfcheck.js` (read-only).
- Not yet: purge (no core action), toolbar / org-unit tree of S003-15.

### Added (action id aliases — lane R, S046-4 part 3)

- `ActionDef.aliases?: readonly string[]` — former, already released ids of an action (e.g. `core.notification.read` → `core.notify.read`), for moving app actions into the core without breaking callers. `callAction` and the new `findAction(id)` resolve an old id; MCP `tools/call` accepts the old tool name while `tools/list` shows only the new one; an `Idempotency-Key` already used with an old id (within 7 days) is **replayed** under the new id (same response and receipt, the handler does not run twice), a different input or caller with that key ⇒ IDEMPOTENCY conflict. `defineAction` rejects a malformed alias or one equal to the id; `registerActions` rejects an alias that is another action's id or alias. Declare an alias only when the old contract is still compatible. Test: `packages/platform/test/s046-4-bi-danh.test.mjs`.

## [0.8.0-beta.12] — 2026-12-08
<!-- [2026-12-08 08:05 PM Johnny Chu - Chu Hoàng Anh] S046-12 — PHÁT HÀNH 0.8.0-beta.12 — lane R (chủ duyệt "duyệt phát hành", 2026-12-08) -->

> **Pre-release.** Contains every change merged into `main` after beta.11 (sections below).
>
> **For apps moving shared infrastructure to the core (open-ketoan PHASE-046 rounds A + B):** events / evidence / findings actions, browser-error and presence routes, library actions, MCP route, app-management actions, required modules (`LifecycleModule.required`), API key actions (S046-4 part 2), and round C: help cards, print settings, schema inspector with **core migration 0024** (tables `help_cards`, `help_places`, `print_profiles`, `print_template_settings`). Same action ids, paths and permissions as open-ketoan; the app mounts them, the core does not open routes by itself. `core.evidence.verify` now accepts real `YYYY-MM-DD` dates.
>
> Also: role screens and other web-shell kits (lane I). `kiem-tien`: three display-only lines (time text, number-input text, percentage) carry a skip note with the reason; no behaviour change. No API removed.

### Changed (phone 390 px u8a — bottom sheet and 44 px touch targets; lane I, S003-21)

- ui-kit `Sheet` on screens ≤ 640 px opens as a **bottom sheet** (anchored to the bottom, full width, up to 92% of the height, rounded top) for every app that uses it; footer buttons share the width at 44 px, the close button and the fields inside are 44 px. `Confirm` (centered dialog) is unchanged.
- 44 px touch targets (token `--control`) on phones for the sign-in button and the buttons / fields of Users, User detail, Roles & permissions (including the Allow / Deny cells) and Role history; history filters one per row; the roles change bar wraps.
- Browser self-check `docs/tools/dien-thoai-nguoi-dung.selfcheck.js` (read-only, 390 × 844): no horizontal overflow, touch targets ≥ 44 px, user list as cards, open sheet at the bottom, confirm dialog centered.

### Added (role history u6b — CSV export and links; lane I, S003-21)

- `RoleHistoryScreen`: "⬇ Export CSV" exports every row matching the filters (all pages, 200 per call, up to 5000 rows; above that it says the file was cut and to narrow the filters). Same text as on screen plus the full receipt and the row id; a UTF-8 BOM so Excel reads Vietnamese; cells starting with = + - @ get a leading ' so they never run as formulas. Locked, with its reason, when there are no rows. New prop `onDownload(name, text)` (default: browser download).
- `RolesScreen`: new prop `historyHref(roleKey)` ⇒ a real "History" link to the history of the role in view.
- `role-history-model.ts`: `csvCell`, `historyCsv`, `collectHistory`, `historyFileName`, `EXPORT_CAP`. Tested through real HTTP (all pages, the cap, the CSV rows).

### Changed (license detection and FAQ — GEO) <!-- [2026-12-08 08:04 PM Johnny Chu - Chu Hoàng Anh] GEO-2 -->

- `LICENSE` now holds only the verbatim GPL-2.0 text, so GitHub detects the license (it showed "Other / NOASSERTION"). The preamble moved to `NOTICE` and was rewritten for this repository (it had been copied from open-ketoan): what OpenSilk is (the foundation framework; business applications such as open-ketoan live in their own repositories), architecture authorship, scope, trademark notice, contact. <!-- [2026-12-08 08:13 PM Johnny Chu - Chu Hoàng Anh] GEO-2 — chủ 2026-12-08: viết lại NOTICE cho đúng open-silk --> The license terms are the same.
- README.md / README.vi.md: generated `faq` block (opensilk-growth `brand/messaging.json › faq`): what OpenSilk is, what to build, how it differs from Odoo / ERPNext, why not vibe-code from scratch, Vietnamese accounting, supported agents, cost and license.

### Added (API key actions — lane R, S046-4 part 2)

- `@bizcity/platform/core/api-key-actions`: `API_KEY_ACTIONS` — `core.api-key.list` (GET /api/v1/api-keys, prefix only, never the key), `core.api-key.create` (POST /api/v1/api-keys, 201; full key returned once, only its hash stored), `core.api-key.delete` (DELETE /api/v1/api-keys/:id, sets `revoked_at`; already revoked ⇒ NOT_FOUND). Same action ids, paths and rules as open-ketoan, so the app can drop its copy (PHASE-046 wave 2). Scopes come from the `registerApiScopes` registry (no hard-coded list); the creator must hold every permission the scopes carry, implied ones included. `users:write`; not exposed to MCP / AI. Audit: `api_key.create`, `api_key.revoke`. Not mounted by the server: the app mounts it. Test: `packages/platform/test/s046-4-api-key.test.mjs`.

### Added (help cards, print settings, schema inspector moved from open-ketoan — lane R, S046-14)

- **Core migration 0024** (`0024_platform_huong_dan_mau_in.sql`): tables `help_cards`, `help_places`, `print_profiles`, `print_template_settings`, same structure as open-ketoan (0028, 0103, 0108, 0113), RLS FORCE, plus index `help_places_card_fk_idx` (foreign key needs a leading index, LEAN-3). open-ketoan already has the four tables: it records 0024 as "already present" and adds the one index in its own migration.
- `@bizcity/platform/core/help`: `helpActions(o)` — 6 write actions `core.help.*` (card create / update / delete, place bind, import, package import) — and `mountHelpRoutes(app, o)` with the read routes (place, cards, card, export, package preview). Read and write permissions are options (default `documents:read` / `settings:write`).
- `@bizcity/platform/core/print`: `printProfileActions(o)` (`core.print-profile.save`, `core.print-profile.delete`) and `mountPrintRoutes(app, o)` (print profile by tenant → parent branch → branch; template settings by tenant / branch / user, one default per screen, self-service for one's own user scope). The app passes the profile schema, merge and compact functions and a branch lookup; the core has no branch table. Also exports `PRINT_SCOPES`, `printTemplateCode`, `printOverridesSchema`, `printSettingInputSchema`, `printScreenOf`.
- `@bizcity/platform/core/schema-inspector`: `readSchema(conn?)` (tables, columns, keys, constraints, indexes, triggers from `pg_catalog`) and `registerSchemaCatalog` for the app's table / column / trigger descriptions.
- `CoreDatabase` gains `help_cards`, `help_places`, `print_profiles`, `print_template_settings`. Their row types are exactly the ones open-ketoan already declares in `AppDatabase` (`packages/ketoan-legacy/src/db-types.ts`), so the two declarations merge without a type error; an app that declares one of these names with a different type must align it. `docs/scoreboard/api-surface.json` rewritten with the same consumer refs (open-ketoan `3d81e1e7`, open-cake `89cf459`): these four members are the only breaking entries; the other new entries are additions already on `main`.
- Same action ids, paths and permissions as open-ketoan. Tests: `packages/platform/test/s046-luot-c.test.mjs` (real HTTP, real Postgres); `nen-tang.test.mjs` lists 0024 and its four tables.

### Added (role history u6a — read-only role history screen; lane I, S003-21)

- `@bizcity/web-shell/role-history`: `RoleHistoryScreen`, the core's default "Role history" screen (mockup u6), from `core.roles.history`. One row per action — assigned, revoked, rule added / removed, role created / edited / archived, primary role changed — with At (Vietnam time), Action (colored label), Person / role, Scope · validity, By, Reason and the receipt (shortened, full value on hover). No edit / delete: history is append-only.
- Filters live in the URL (`?from&to&user&role&kind`, dates in Vietnam time, "to" includes that day); "Load more" follows the core's cursor. Four states: loading, empty (with or without filters, with Clear filters), error with retry, no permission / session ended. Person and role names come from `core.users.list` (first 200) and `core.roles.list`; unknown ones show their id.
- `role-history-model.ts` (pure): `parseHistoryUrl` / `historyUrl`, `historyInput`, `vnDayStart`, `atText`, `subjectOf`, `scopeOf`, `actorText`, `shortReceipt`. Text keys `hist.*` in Vietnamese and English. CSS `bz-rhist*` in `ScreenStyles`. Browser self-check `docs/tools/lich-su-vai.selfcheck.js`.

### Added (required modules — lane R, S046-4 part 1)

- `LifecycleModule.required?: boolean` — a module the app cannot run without (e.g. the ledger). `setModuleEnabled` / `core.module.disable` refuse to disable it for a tenant (VALIDATION); `uninstallModules` refuses to uninstall it (`UAR_MODULE_REQUIRED` in `errors`, other modules in the same run still go). `core.module.list` rows gain `required` so the Modules screen can lock the switch. Lets open-ketoan drop its own `core.module.*` copy (PHASE-046 wave 2). Test: `packages/platform/test/s046-4-module-bat-buoc.test.mjs`.

### Added (operations surface moved from open-ketoan — lane R, S046-12, S046-13)

- `@bizcity/platform/core/events-actions`: `EVENTS_ACTIONS` — `core.events.status` (GET /api/v1/system/events) and `core.events.replay` (POST /api/v1/system/events/replay, evidence, not for MCP / assistant).
- `@bizcity/platform/core/evidence-actions`: `EVIDENCE_ACTIONS` — `core.evidence.verify` (GET /api/v1/evidence/verify) and `core.evidence.get` (GET /api/v1/evidence/:id). Fix: the date pattern of `from` / `to` now uses `\d`; the open-ketoan copy rejected every valid date.
- `@bizcity/platform/core/findings-actions`: `findingsActions(permission)` — `core.findings.list` and `core.findings.explain`, read with the permission the app chooses (default `documents:read`; open-ketoan passes its own `catalog:read`),  over `FINDINGS_LIBRARY` (codes registered by the app's content package with `registerFindingsData`) plus library rule codes.
- `@bizcity/platform/core/presence`: `mountPresenceRoutes` — who is online per (site, tenant), counted by device; in process memory only, no IP stored.
- `@bizcity/platform/core/client-errors`: `mountClientErrorRoutes` — public POST /api/v1/system/client-errors, strict shape, server-side redaction, per-session and global rate limits, one line in `logs/web-client/<date>.log`.
- `@bizcity/platform/core/library-actions`: `libraryActions(o)` — the 13 `core.library.*` actions (list, get, items, validate, usage, modules, attest, attestations, config, configure, propose, proposals, proposal.update) and `mountLibraryRoutes`, which also flushes usage counts on shutdown. The app passes its read / write permissions, the modules that declare `libraries[]`, and the library that lists valid basis keys; `moduleVerdict` is exported.
- `@bizcity/platform/core/mcp`: `mountMcpRoutes(app, o)` — POST /mcp (JSON-RPC 2.0: initialize, ping, tools/list, tools/call). Tools come from the action registry, filtered by the caller's permissions; writes always preview first and need a one-time `confirm_token`. The app passes server name, title, instructions, mode labels and the alias prefix. `zodToJson` is exported.
- `@bizcity/platform/core/apps-actions`: `APP_ACTIONS` (`core.app.install`, `enable`, `disable`, `scope`, `rotate`) and `mountAppRoutes(app, o)` with the list, iframe ticket and ticket exchange routes. `o.reportedPermissions` chooses which permissions a ticket exchange reports to the external app (default: core permissions plus registered module permissions).
- Same action ids, paths, permissions and MCP flags as open-ketoan, so the app swaps its own copy for these without a route change. The core opens no route by itself: the app mounts them.
- Tests: `packages/platform/test/s046-luot-a.test.mjs`, `s046-luot-b-thu-vien.test.mjs`, `s046-luot-b-mcp.test.mjs`, `s046-luot-b-ung-dung.test.mjs` (contract tables, real HTTP, real Postgres).

### Added (roles & permissions u5c — create and archive organization roles; lane I, S003-21)

- `RolesScreen`: "＋ Create role…" at the top of the role list and "Archive…" on an active organization role (hidden without write permission; Archive is locked, with its reason, while matrix cells are marked).
- `CreateRoleSheet` (`@bizcity/web-shell/roles-sheets`): name → suggested code `r-<slug>` (accents removed, editable, fixed after creation), type Job · Privilege · Restriction with a one-line explanation, base role limited to active non-admin system roles (Restriction has none), the consequence, and a reason. A code already in use is reported on the field before calling the core. After creation the new role opens (URL) so Allow / Deny can be marked right away.
- `ArchiveRoleSheet`: states that the assignments stay for lookup but grant nothing and that nothing is deleted; reason required. Closing a sheet with input asks first.
- `roles-create-model.ts` (pure): `slugCode`, `baseChoices`, `editCreate`, `isCreateDirty`, `createProblems`, `createInput`, `runCreate`, `archiveLock`, `runArchive`; core errors get their own sentence and fix (`rolecreate.*`). Tested through real HTTP: create ⇒ row in the database at version 1 with the base role; same code again ⇒ `DB_UNIQUE_VIOLATION` sentence; archive ⇒ `is_active = false`; archiving a system role ⇒ refused.

### Added (roles & permissions u5b — edit an organization role's matrix; lane I, S003-21)

- `RolesScreen` edits an organization role by R-CONFIG-MATRIX: pressing an Allow / Deny cell only marks it (pressing again un-marks it); a sticky bar shows "N unsaved changes" with Discard and Review & save; the save sheet lists every change before → after, warns about newly allowed high-risk permissions, states the consequence (version + 1, holders recomputed) and asks a reason; one save calls `core.roles.update` with the version in view. The role name is editable in place.
- Locked cells always say why: Owner, system role, archived role, Restriction role (Deny only), already granted by the base role, denied by a pattern rule. Leaving the role or discarding with marked cells asks first (`Confirm`). New prop `canWrite` (default true) for people without role management.
- Core errors get their own sentence and fix (`roleedit.reason.*` / `roleedit.fix.*`); `VERSION_STALE` offers "Reload role".
- `roles-edit-model.ts` (pure): `roleLock`, `cellLock`, `toggleCell`, `changeCount`, `changeLines`, `saveProblems`, `updateInput`, `runSave`. Tested through real HTTP: save ⇒ version 2 and the Deny rule in the database; saving again with the old version ⇒ `VERSION_STALE`, nothing written.

### Added (roles & permissions u5a — read-only role list and permission matrix; lane I, S003-21)

- `@bizcity/web-shell/roles-screen`: `RolesScreen`, the core's default "Roles & permissions" screen (mockup u5), read-only part. Left: every role as a real link (Owner, system roles, organization roles, archived), with holder count. Right: the permission matrix of the role in view from `core.roles.get`, grouped by module, with Risk · From base role · Allow · Deny (Deny shows the rule that denies; Deny always wins). Views "All · Differs from base · High risk" and a permission search; role, view and search live in the URL (`?role=…&view=…&q=…`).
- Four states: no permission, session ended, error with retry, role not found.
- `roles-model.ts` (pure): `sortRoles`, `roleGroup`, `roleTag`, `matrixCells`, `isDiff`, `filterMatrix` (accent-insensitive), `groupByModule`, `parseRolesUrl` / `rolesUrl`, `toRoleDetail`. Text keys `roles.*` in Vietnamese and English. CSS `bz-roles*` in `ScreenStyles`.
- Tests: `test/vai-quyen.test.mjs`, including real HTTP on `core.roles.list` / `core.roles.get`. Read-only browser self-check: `docs/tools/vai-quyen.selfcheck.js`.

### Added (user management u4c — assign / revoke organization roles; lane I, S003-21)

- `@bizcity/web-shell/assign-sheets`: `AssignRoleSheet` (role — every role in use except Owner, organization roles labelled — × scope from the app's branches / warehouses × purpose × from / to dates × reason; asks the admin's own password when the role has high-risk permissions; closing with input asks first) and `RevokeRoleSheet` (which assignment, consequence, required reason).
- `UserDetail` opens these sheets itself when the app passes no `onAssign` / `onRevokeAssignment`; new prop `scopeOptions`. Assigning the exact same assignment again says so instead of adding a row (core `created: false`).
- `assign-model.ts` (pure): `assignProblems`, `assignFormInput` (reuses the invite sheet's `assignInput`), `runAssign`, `runRevoke`, `isAssignDirty`. `ProblemBox` is shared from `account-sheets`. Text keys `assign.*` and `revoke.*` in Vietnamese and English.
- Tests: `test/gan-thu-hoi-vai.test.mjs`, including real HTTP on `core.roles.assign` / `core.roles.revoke` (input shape accepted, refusal with its own sentence, no row written).

### Added (user management u4b — reset password, change primary role; lane I, S003-21)

- `@bizcity/web-shell/account-sheets`: `ResetPasswordSheet` (send a 30-minute link by email — recommended — or create a temporary password shown once with a copy button; asks the admin's own password when the core requires re-authentication) and `ChangeRoleSheet` (system roles in use, not Owner, not the current role; states the consequence: the person is signed out of N devices now).
- `UserDetail` opens these sheets itself when the app passes no `onResetPassword` / `onChangeRole`; "Change…" sits next to the primary role.
- `account-model.ts` (pure): `runReset`, `resetInput`, `runRoleChange`, `roleChoices`. `lock-model.ts` gains `problemOf(e, t, ns)` (core error ⇒ own sentence + fix from `<ns>.reason.*` / `<ns>.fix.*`); `lockProblem` now uses it. Text keys `pw.*` and `role.*` in Vietnamese and English.
- Tests: `test/dat-lai-doi-vai.test.mjs`, including real HTTP (`core.roles.list`, `core.users.reset-password`, `core.users.update`: refused with its own sentence, nothing changed).

### Added (user management u4a — user detail: profile, organization roles, open sessions; lane I, S003-21)

- `@bizcity/web-shell/user-detail`: `UserDetail`, the core's default user detail screen (mockup u4), read from `core.users.get`. Header with name, status and the actions that fit the status (none for yourself); profile (email, primary role, created, last sign-in); organization roles with scope and validity; open sessions with device name, shortened IP and "used N minutes ago".
- Writes from the screen: revoke one session or sign out everywhere (`core.users.sessions.revoke`), clear a lockout, resend or revoke an invite — each asks first with its consequence (`Confirm`); lock / unlock opens `LockUserSheet`. Reset password, change primary role and assign / revoke organization roles are slots (`onResetPassword`, `onChangeRole`, `onAssign`, `onRevokeAssignment`) filled in u4b.
- Four states: session ended, no permission, user not found (`NOT_FOUND`), error with retry.
- `user-detail-model.ts` (pure): `toDetail`, `detailVerbs`, `deviceName`, `ago`, `validity`, `detailAssignments`. Text keys `detail.*` in Vietnamese and English.
- Tests: `test/chi-tiet-nguoi-dung.test.mjs`, including real HTTP on `core.users.get`. Read-only browser self-check: `docs/tools/chi-tiet-nguoi-dung.selfcheck.js`.

### Added (user management u7 — lock / unlock with a reason, four states; lane I, S003-21)

- `@bizcity/web-shell/lock-sheet`: `LockUserSheet`, the core's default lock / unlock sheet (mockup u7). It states the consequence first, asks a reason (3–200 characters, written to the evidence), and for locking asks the locker's own password when the core requires re-authentication. Core or app refusals show inside the sheet with sentence, fix and code — last administrator, locking yourself, a role you do not hold, or the app's `user.beforeDeactivate` hook listing the person's open work.
- `UsersScreen` now opens this sheet itself when the app passes no `onLock` / `onUnlock`; a user waiting for approval gets "Approve…" (core `core.users.unlock`).
- Four states of the users screen: no permission (no retry button), session ended (`onSignIn` ⇒ "Sign in again"), error with a fix, code and retry, empty with an invite.
- `lock-model.ts` (pure, tested with a fake `call`): `runLock`, `lockInput`, `lockProblem`, `reasonProblem`, `loadKind`. Text keys `lock.*` and new `users.*` keys in Vietnamese and English.
- Tests: `test/khoa-nguoi-dung.test.mjs`, including real HTTP on `core.users.lock` / `core.users.unlock`.

### Added (user management sheet u3 — invite / create a user; lane I, S003-21)

- `@bizcity/web-shell/invite-sheet`: `InviteUserSheet`, the core's default "Invite / create user" sheet (mockup u3, approved 2026-12-07). Two ways: send an invite (`core.users.invite` — 72 hours, one use, the person sets their own password) or create now (`core.users.create` — the temporary password is shown once with a Copy button; the core asks for re-authentication, so the sheet asks for the creator's own password and sends again).
- Primary role list leaves out "Owner" and inactive roles (the core still refuses roles the inviter lacks). An optional organization role (scope from the app's `scopeOptions`, purpose, end date, reason) is assigned after the user is added through `core.roles.assign`; if that fails the user is still added and the sheet says so — it never sends the add again.
- Core errors show inside the sheet with sentence, fix and code: email taken ⇒ "Open the existing account" (`onOpenExisting`), no email channel ⇒ "Switch to temporary password". Closing with typed data asks first (core `Confirm`).
- Wire it to the u2 list: `<UsersScreen onInvite={…} onCreate={…} reloadKey={n} />` + `<InviteUserSheet open mode call onClose onDone />`.
- `invite-model.ts` (pure, tested with a fake `call`): `runAdd`, `addProblems`, `addInput`, `assignInput`, `addProblem`, `primaryRoles`, `extraRoles`, `scopeKey` / `scopeOf`. `INVITE_CSS` (tokens only) is in `ScreenStyles`; text keys `invite.*` in Vietnamese and English.
- Not yet: a reason for the invite / create itself — the core actions do not take one (request to lane T in LANES §6).
- Tests: `test/moi-nguoi-dung.test.mjs`, including real HTTP on `core.roles.list` / `core.users.invite` / `core.users.create`.

### Added (user management screen u2 — the user list; lane I, S003-21)

- `@bizcity/web-shell/users-screen`: `UsersScreen`, the core's default "Users" screen (mockup u2, approved 2026-12-07), built on DataGrid in server mode (Q-UI-5). Columns: user + email ("you" on your own row), primary role, organization roles with scope / purpose / end date, last sign-in + open sessions, status derived by the core, actions. Filters, sort and search live in the URL (R-ROUTE); saved views and CSV export (`core.users.export`) work as on other lists.
- Actions follow the status: active ⇒ Open / Lock…; invited ⇒ Resend / Revoke invite; temporarily locked ⇒ Open / Clear lockout; locked ⇒ Open / Unlock…; your own row has no edit buttons. The screen itself calls resend invite, revoke invite and clear lockout (the last two ask first through the core `Confirm`); lock / unlock (need a reason and re-authentication), invite, create and open are slots for the app (`onLock`, `onUnlock`, `onInvite`, `onCreate`, `onOpen`) until u3 / u4 / u7 land. Without `users:write` (`canWrite={false}`) write buttons are disabled with the reason.
- `users-model.ts` (pure, tested): `rowVerbs`, `toUserRow`, `sessionCount`, `extraAssignments`, `scopeText`, `usersMeta`, status tones. `USERS_CSS` (tokens only) is included by `ScreenStyles`; text keys `users.*` in Vietnamese and English.
- Not shown yet: invite expiry, end of a temporary lock, lock reason — the core list does not return them (request to lane T in LANES §6).
- Read-only browser self-check `docs/tools/nguoi-dung.selfcheck.js`. Tests: `test/nguoi-dung.test.mjs`, including real HTTP on `core.users.list` / `core.roles.list`.

### Added (UI standardization slice 6b — screen tabs and the window bar from open-ketoan; lane I)

- `@bizcity/web-shell/dock-kit` (Q-UI-3, no react-router). `TabWorkspace`: one tab per screen (pathname); every opened screen stays mounted and hidden when not shown, so filters and scroll survive switching. Click to switch, × or middle-click to close, right-click to close others / all, drag to reorder; remembered for the session (`store` / `storeKey`, command parameters such as "open a new voucher" dropped on restore via `dropOnRestore`). The app passes the current address, `onNavigate` and `render(tab)`.
- `WindowDock` + `useDockWindow` + `DockProvider` / `DockScope`: a dialog can be minimized to a bottom bar without losing what was typed (hidden, not unmounted); opening a window on a tab minimizes the other window of that tab; restoring a window from another tab switches tab. The bar marks unsaved windows, and closing unsaved windows asks once through the core `Confirm` (no `window.confirm`). `dockModalProps(d)` plugs a window into the core `Modal` (slice 4: `minimized`, `headRef`, `headExtra` with the "—" button).
- Pure helpers: `openTab`, `closeTabs`, `moveTab`, `tabLabel` (falls back to the longest parent screen + the tail, e.g. "Receipt · PT0012"), `dropParams`, `loadTabs`, `createDockStore`, `dockActive`, `dirtyOf`, `headText`. `DOCK_KIT_CSS` (tokens only) is included by `ScreenStyles`; text keys `tabs.*` / `dock.*` in Vietnamese and English.
- Not moved: keeping dialog drafts across a page reload (open-ketoan `GiuHopThoai`) stays in the app.
- Tests: `test/the-cua-so.test.mjs`.

### Added (UI standardization slice 6a — the app frame and menus from open-ketoan; lane I)

- `@bizcity/web-shell/nav-kit` (Q-UI-3, ADR-0005: no react-router). Menu entries are real `<a href>` links, so F5, shared links and Ctrl / middle-click open the right place (R-ROUTE); a plain click calls the app's `onNavigate(href)`.
- `SideNav`: one row per group (link to the group's home screen, or a button when the group has none) with a sibling › button; hovering or › opens the group's screens beside the menu (1–3 columns by length, kept inside the window); the open screen is highlighted (`activeOf`: longest match, items with `?query` win only when the address has those parameters, the preferred group wins ties); optional pins; collapse (`useCollapseHotkey`, Ctrl + B); `top` / `extra` slots for app entries.
- `MenuSearch` (Ctrl + K): digits match the numeric part of a code (`6` lists ACC6 before ACC65, never ACC165), text matches code or name without diacritics, one row per screen. `MobileNav`: slide-in menu for narrow screens with the same groups. `AppFrame`: header · menu · content · footer, with a ☰ button when the app passes `onMenu`.
- `menuFromMeta()` turns the core's `core.meta.menu` result into menu groups; the app supplies screen links and group labels.
- Pure helpers: `matchScore`, `activeOf`, `flyColumns`, `searchMenu`, `isPlainClick`. `NAV_KIT_CSS` (tokens only; the left menu hides under 900 px; print drops the menus) is included by `ScreenStyles`; text keys `nav.*` in Vietnamese and English.
- Tests: `test/khung-app.test.mjs`, including an HTTP case on the sample app's `core.meta.menu`.

### Added (UI standardization slice 5b — the code picker from open-ketoan; lane I)

- `@bizcity/web-shell/picker-kit`: `CodePicker` with the same props as open-ketoan's. Click shows "code — name" suggestions; typing filters with or without Vietnamese diacritics; ↑ ↓ Enter Esc; leaving the field keeps exactly what was typed unless `strict`; `onChange` fires only on commit. Esc with the list open closes only the list. `multiple` is tick-style with removable tags, "Clear all" and paste-many (`1561;111` Enter). `columns` turns the dropdown into a table (Code · Name · extra cells). `onAdd` adds a + button, F9 and an "Add new" row that receive the typed text. `nameFirst` shows the name for internal numeric ids.
- `ListPicker`: filters a fixed list locally (every word, diacritic-insensitive, code / name / hint; exact and prefix code matches first) and is strict by default. Cross-checked against open-ketoan's ListPicker filter: 57 cases, 0 differences.
- Pure helpers: `filterOptions`, `splitCodes`, `commitText`, `enterChoice`, `typedCodes`, `dropPlace`, `dropTableWidth`.
- The dropdown is `position: fixed` (no react-dom portal). Data-bound pickers (partners, items with stock, accounts) stay in the app and wrap `CodePicker`. `PICKER_KIT_CSS` is included by `ScreenStyles`; text keys `pick.*` in Vietnamese and English.
- Tests: `test/o-chon-ma.test.mjs`.

### Added (UI standardization slice 5a — date inputs, report period and the filter frame from open-ketoan; lane I)

- `@bizcity/web-shell/date-model` (pure): parse typed dates / times / date-times in `dd/mm/yyyy` and 24-hour `HH:mm` (strict while typing, short forms such as `1/12/26`, `1/12`, `8h30` on blur), auto-insert separators, min / max limits, a Monday-first month grid, add days / months, the 12 quick periods with `presetOf`, a period sentence (month / quarter / year / range) and remember / recall of the last period with an injectable store and key. Errors are codes with parameters, translated through `date.err_*`. Cross-checked against open-ketoan `lib/ngayNhap.ts` and `PERIOD_PRESETS`: 766 cases, 0 differences.
- `@bizcity/web-shell/filter-kit`: `DateInput` / `TimeInput` / `DateTimeInput` (drop-in for `<input type="date|time|datetime-local">`: ISO value, `onChange(e)` with `e.target.value` or `onValueChange`, calendar button, ↓ / F4, arrow keys and PageUp / PageDown in the calendar, ↑ / ↓ steps the time), `Calendar`, `DateRange` (period select + from / to), `FilterLayout` (filter panel on the left, Search applies every registered draft and stops at the first field that reports an error, Print default / replaced / removed, collapsible unless `pinned`), `CollapsibleFilter`, `useFilterPanel` / `applyDrafts`.
- The calendar is `position: fixed` (no react-dom portal); the date field wraps the input with an inline-SVG calendar button so the CSS stays token-only. `FILTER_KIT_CSS` is included by `ScreenStyles`; text keys `date.*`, `period.*`, `filter.*` in Vietnamese and English.
- Not in the core (app slots): branch / warehouse pickers, saved parameter sets, query-cache invalidation on Search (`onSearch`).
- Tests: `test/loc-ngay.test.mjs`.

### Added (UI standardization slice 4 — open-ketoan's data-entry dialog and inputs move into `@bizcity/web-shell/form-kit`; lane I)

- `Modal`: the open-ketoan data-entry dialog with the same props. An existing record opens in **view mode** (inputs locked, footer shows Edit / Exit plus `viewActions` and footer buttons marked `data-view-ok`); Edit, F2 or Enter unlocks it; Ctrl/⌘ + S presses the primary button; Esc closes only the top-most dialog; "Save and close" with `useViewAgain`; `openNextInEdit()` opens the next dialog straight in edit mode (8-second window); `wide` / `small` sizes and the `voucher` frame (large total, shortcut line).
- App-specific parts are slots, so the core pulls in no icon library or router: `onHelp(key)` with `modalHelpKey(title, path)`, `minimized` / `headRef` / `headExtra` for an app dock, `footBanner` / `onBlockedSave` for field-level error banners, `primarySelector`, `viewOk`, `lockAlso`.
- `Field` uses the same classes as `FormScreen` fields (`bz-field`, `bz-invalid`, `bz-field-error`, `bz-req`): a label ending in "(*)" or `required` shows the required star, `hint` / `tip` shows a `?` mark, `name` sets `data-field` for server field errors.
- `NumInput` keeps the text being typed (so "506.018,52" can be entered) and formats on blur; no negatives unless `allowNegative`; `step` adds ▲▼ buttons and Ctrl + ↑ ↓. Pure helpers `numText`, `numTyped`, `numStep`.
- `HelpMark` / `WarnMark` (open-ketoan `Hoi` / `CanhBao`); `Money` is the same component as the data grid's.
- `FORM_KIT_CSS` (tokens only, print and phone layouts) is included by `ScreenStyles`; text keys `modal.*`, `form.required_mark`, `form.step_up`, `form.step_down` in Vietnamese and English.
- Tests: `test/hop-thoai.test.mjs`.

### Added (UI standardization slice 3c — `ListScreen` draws its table with `DataGrid` in server mode; lane I)

- `DataGrid` gains a **server mode** (`server` prop): the rows are one loaded page, so the grid does not filter, sort or group them itself. Column headers become sort buttons (Shift adds a column, with `aria-sort` and an order mark like `↑2`); the per-column filter boxes are drafts that are sent on Enter or blur and show an error in the box when the core cannot read the value or does not offer the operator. The row count reads "N rows loaded".
- `selection` prop: a checkbox column for bulk actions. `footerRowClassName` styles the totals row.
- Every data cell carries `data-l` (the column title); under 640 px the grid becomes cards labelled by column.
- `grid-model`: `cellToCoreFilters` / `coreFiltersToCell` / `isoDay` map the open-ketoan filter text (`>10.000.000`, `01/05/2026..31/05/2026`, enum labels with diacritics, yes / no) to core list filters and back, using only the operators the field declares, so a filter survives F5 and shared links.
- `ListScreen` now renders `DataGrid` in server mode (Q-UI-1): one table renderer for the core list and for open-ketoan. Totals still come from the database for the whole filtered set (Q-DT-4).
- Tests: `test/bang-luoi-may-chu.test.mjs` (mapping both ways, server-mode markup, selection, `ListScreen`, and an HTTP case against the sample app: typed filter text ⇒ URL ⇒ list action returns the right rows).

### Added (UI standardization slice 3b — the `DataGrid` component; lane I)
- 2026-12-08 — <!-- [2026-12-08 12:26 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3b --> `@bizcity/web-shell/data-grid` adds `DataGrid`, `ValuePicker`, `Money` and `DataGridStyles`. The props match open-ketoan's `DataGrid` (133 files). All calculations come from `grid-model` (3a).
  - What it draws:
    - a toolbar with the row count ("2 / 3 rows" while filtered), clear filters, export and a column chooser;
    - a filter row under the headers and a quick-filter funnel on each column;
    - drag-to-group, drag-to-resize, pinned columns and two-level headers;
    - sticky header and total rows.
  - Long tables: above 400 rows only the visible rows are drawn. Totals and exports still cover every row, and printing draws them all.
  - App-specific parts are slots:
    - `onExport(sheet)` writes the file (Q-UI-2). Without it there is no Export button.
    - `storagePrefix` keeps open-ketoan's saved `ketoan.grid.*` settings.
    - `fitWithin` is the panel the grid fits its height into.
  - No `react-dom` dependency (ADR-0005): the quick-filter box is a fixed overlay, not a portal.
  - All text uses the `grid.*` keys in vi and en. CSS uses tokens only, with a print layout.
  - Tests: `packages/web-shell/test/bang-luoi.test.mjs` (6, server render). A mutation check turned 3 red: exportRef set without `onExport`, no virtualization, no negative colour.
  - Browser check: `test/chup/thu-bang-luoi.mjs` runs 9 interactions in Edge headless (type a filter, numeric filter, clear, quick filter, row click, hide a column). It reported **SKIP** on this machine because Edge headless returns an empty DOM here; the repo's existing `do-thu-tu-css.mjs` fails the same way.

### Added (UI standardization slice 3a — format helpers and the pure data-grid model from open-ketoan; lane I)
- 2026-12-08 — <!-- [2026-12-08 12:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3a --> This slice moves the logic of open-ketoan's `DataGrid` (133 files) and `lib/format` into the core. It is pure code: no React at run time and no network. Drawing the grid comes in 3b, and `ListScreen` switches to it in 3c.
  - `@bizcity/web-shell/format` provides these helpers:
    - `money`, `price` (4 decimals), `qty` (3 decimals) and `num`, all locale-aware;
    - `parseNum` reads numbers typed the Vietnamese way;
    - `date` and `dateTime` show dates in the tenant time zone (default `Asia/Ho_Chi_Minh`), and `excelDate` gives the matching value for exports.
  - `@bizcity/web-shell/grid-model` covers the grid's data work:
    - per-column filters: accent-insensitive text, `>1000` / `<=5` / `100..500` for numbers, `x` / `không` for check columns;
    - quick value picks, sorting, multi-level grouping, and totals over the visible rows, summed in cents;
    - saved column widths and hidden columns, with a key prefix the app chooses, so open-ketoan users keep their `ketoan.grid.*` settings;
    - pinned columns and two-level headers;
    - `exportSheet()`, the data for the `onExport` slot (Q-UI-2). The core does not depend on `exceljs`.
  - `Column<T>` has the same fields as open-ketoan, so the app can switch by changing the import.
  - Tests: `packages/web-shell/test/bang-luoi-mo-hinh.test.mjs` (8).
    - Three mutation checks turned tests red: removing accent folding, summing without cents, and using the wrong time zone.
    - A local comparison with open-ketoan's real `lib/format.ts` covered 161 cases with 0 differences.

### Added (UI standardization slice 2 — open-ketoan `PageHeader` moves into `@bizcity/web-shell/ui-kit`; lane I)
- 2026-12-08 — <!-- [2026-12-08 12:12 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 2 --> `PageHeader` takes the props open-ketoan already draws with: `title`, `code`, `subtitle` (shown on hover of an (i) mark), `note` and `actions`. open-ketoan uses it on 175 screens.
  - Parts that depend on the app become slots. The core stays free of react-query and the router (ADR-0005).
    - `onRefresh` with `refreshing` adds a Refresh button that spins while data loads.
    - `onPrint` adds a Print button; pass `true` for `window.print()`.
    - `onHelp` adds a Guide button; the app opens its own help drawer.
    - `extra` holds app buttons such as "Restore default data".
    - The menu title lookup stays in the app.
  - Each of the three buttons appears only when its handler is passed. The button order matches open-ketoan.
  - When printing, the tenant name (`orgName`) appears and the buttons are hidden.
  - Tests: `packages/web-shell/test/ui-tieu-de.test.mjs` (3). A mutation check that swapped the button order and dropped the print block turned a test red.

### Added (UI standardization slice 1 — open-ketoan state components move into `@bizcity/web-shell/ui-kit`; lane I)
- 2026-12-08 — <!-- [2026-12-08 12:02 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 1 --> `Loading`, `ErrorBox` and `Empty` now live in the core with the same names and props as open-ketoan (221 · 219 · 63 call sites there), so the app switches by changing the import.
  - `toUiError(e)` turns a string, an `Error`, a core error envelope or an app ApiError with a `details` array into one `UiError` (message · hint · help_code · code · requestId); empty input gives `null`.
  - `ErrorBox` draws nothing without an error; otherwise it shows the message, the hint and the codes. Its `fix` slot takes an app quick-fix button (open-ketoan `SuaNhanhLoi`), which receives the normalized error.
  - `Empty` keeps the small illustration and the `actions` row. Its colours come from tokens in CSS only.
  - Tests: `packages/web-shell/test/ui-trang-thai.test.mjs` (4, one over real HTTP with a core error). A mutation check turned 3 of them red.

### Added (Evidence Ledger EL-P2 — run writer, local ledger, `pnpm test` records its runs; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 — ADR-0016 D3/D5/D8, L-199 --> `@bizcity/testing/evidence` can now record runs. The new CLI is `bizcity-evidence` (`run`, `list`, `verify`, `rebuild`, `latest`, `gc`, `pin`, `import`). It wraps an existing command, keeps its exit code, and writes one immutable `bizcity_verification_run@1` record to `.bizcity/evidence/` (gitignored). It adds no runner, service or table.
  - **Write-once records:** temp file → fsync → hard link. The index is append-only under a lock file and can be rebuilt from the manifests.
  - **Interrupted runs:** a killed wrapper leaves `running.json` and no manifest, so the run reads as `ABORTED`, never as a pass.
  - **Exit code 0 is not enough for PASS.** The run also needs a readable test summary, no failed or cancelled cases, a known commit, and no "KẾT LUẬN: KHÔNG ĐẠT" line from the tool. Timeouts, Ctrl+C, commands that cannot start, missing or truncated reports, and zero-case runs each get their own status and reason.
  - **Redaction before writing:** secrets, machine paths and the host name are removed. Artifacts are private by default.
  - **Test counts** come from the summary that `node:test` already prints. A JUnit file is read only when the command writes one itself (`--report-file`). Injecting reporters through `NODE_OPTIONS` crashed child tools that call `node --test --test-reporter=tap`, such as `kiem-uif` (lesson L-199; ADR-0016 D5 updated).
  - **`pnpm test`** now builds the subpath and runs the old chain (`test:chuoi`) through `node tools/ghi-bang-chung.mjs --kind test`.
  - **Tests:** `packages/testing/test/el-ghi.test.mjs` (30 cases, real processes) covers EL-AT-02, 03, 04, 05, 06, 07, 09, 10 and 11, plus the write-cost part of EL-AT-21. Code mutations each break a test.

### Added (Evidence Ledger EL-P1 — run record format in `@bizcity/testing/evidence`; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 — ADR-0016 --> New subpath `@bizcity/testing/evidence` with `checkRun`. It checks one `bizcity_verification_run@1` record: the schema plus rules R-VR-3…11.
  - The schema and its 32 test vectors are a pinned copy of the standard in bizcity-platform (bizcity-platform#102), generated by `tools/el-sync-chuan.mjs` and hash-checked.
  - The subpath imports only `node:*` modules.
  - Test `packages/testing/test/el-chuan.test.mjs` (EL-AT-01): every vector gives the right verdict for the right rule; 10 rule-disabling mutants are caught; the pin is intact.
  - The pin is also compared with bizcity-platform when that repo is on the machine; otherwise that one case is reported as skipped, not passed.
  - Five code mutations of the built validator were each caught.

### Docs (Evidence Ledger EL-P0 — inventory and ADR-0016 proposal; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P0 — ADR-0016 --> ADR-0016 (accepted on 2026-12-07; the owner chose all four proposed options) turns every official test, benchmark and acceptance run into an immutable local record that Trust and the Failure Ledger can point to by `run_id`. It adds no new runner, service or table.
  - The inventory found what exists and what is missing. `trust-evidence.json` is overwritten on every run. FL run receipts use `trust-evidence@<at>`. `do-hieu-nang` keeps no history. In open-ketoan, selfcheck run ids have one-second resolution and writes are not atomic.
  - Two references in the source spec are not real: the lessons L-195…L-198, and `bizcity_check_result@1` / `bizcity_check_report@1` schemas. The ADR records that instead of inventing them.
  - The 22 EL acceptance tests are listed with their phase and repo. All are NOT_RUN: no code has been written yet.

### Added (S003-21 u1 · u9 — default sign-in screens in `@bizcity/web-shell`; lane I)
- 2026-12-07 — <!-- [2026-12-07 10:37 PM Johnny Chu - Chu Hoàng Anh] S003-21 u1 · u9 --> The sign-in, sign-out and forced password-change screens are now part of the core, so apps stop drawing their own (owner, 2026-12-07; mockup u1, u9 approved the same day).
  - `SignInScreen`: u1 ① sign-in (organization code, email, password; the organization field is hidden when the domain already names it — Q-U-2), ② forgot password, ③ temporary lockout with "try again at HH:MM".
  - `ChangePasswordScreen`: u9 ④ forced change of a temporary password; the core blocks every other action until it is done.
  - `SignOutButton`: calls `core.auth.logout`; the app is told only after the server has revoked the session.
  - `auth-model`: pure helpers (inputs, error by `details.reason`, retry time, password checks). `AuthStyles` / `AUTH_CSS`: tokens only, phone layout. Strings in the `shell` catalog (vi, en).
  - Test `web-shell/test/dang-nhap.test.mjs` over real HTTP and Postgres: sign-in; wrong password and unknown email get the same message; after sign-out the old token is refused (401); a temporary password leads to the change screen and is required before any other action.
  - The CSS checker caught a clash during the work: `.bz-auth` was already used by the data-authority screen. The new classes use `bz-signin-*`.

### Added (S003-21 u9 ①②③ · u1 ③ — invitation, password reset and expired-link screens; lockout countdown; lane I)
- 2026-12-07 — <!-- [2026-12-07 11:09 PM Johnny Chu - Chu Hoàng Anh] S003-21 u9 ①②③ · u1 ③ --> Second slice of the default sign-in screens in `@bizcity/web-shell`. The starting point is open-ketoan's own `LoginPage` (owner, 2026-12-07: move from open-ketoan so there is one implementation; open-ketoan PHASE-046 S046-9).
  - `AcceptInviteScreen` (u9 ①): reads the invitation (`core.auth.invite.inspect`), sets the password (`core.auth.invite.accept`) and signs in.
  - `ResetPasswordScreen` (u9 ②): new password from the emailed link (`core.auth.password.reset`); a weak password keeps the link usable.
  - `AuthLinkInvalid` (u9 ③): one message for expired, used and wrong links.
  - `SignInScreen`: the lockout card now counts down and unlocks the button by itself (u1 ③). From open-ketoan: remembers the last organization code on this device, a slot for another sign-in button (`altSignIn`, e.g. SSO), a `footer` slot.
  - `auth-model`: `parseAuthLink` (`#/dang-nhap/moi`, `#/dang-nhap/dat-lai`), `isTokenInvalid`, `lockLeft`, `mmss`, `passwordMeter`, `rememberedTenant` / `rememberTenant`. `PasswordMeter` component.
  - Test `web-shell/test/dang-nhap-lien-ket.test.mjs` (7 tests, 2 over real HTTP and Postgres). Checked by breaking the built code: without the lock, or without the switch to the expired-link card, the tests fail.

## [0.8.0-beta.11] — 2026-12-07
<!-- [2026-12-07 08:56 PM Johnny Chu - Chu Hoàng Anh] UAR-05B V4 — PHÁT HÀNH 0.8.0-beta.11 — lane R -->

> **Pre-release.** Contains every change merged into `main` after beta.10 (sections below).
>
> **For apps on the Runner:** a CORS preflight no longer needs authentication (UAR-05B V4, open-silk #465). open-ketoan PHASE-045 needs this to make the Runner path its default; it moves from beta.7 to this release (S045-19).
>
> Also: `bizcity --version`; module keys with `-` can define entities and screens; evidence without the input's personal data (L-03); template and test fixes. No API removed. Trust re-measured for this tag.

### Changed (TPL-4 in the repo names the files; lane R)
- 2026-12-07 — <!-- [2026-12-07 08:36 PM Johnny Chu - Chu Hoàng Anh] L-194 --> When a template in the repo fails TPL-4, `packages/platform/test/khuon-mau.test.mjs` now names the template files changed since the commit that last wrote its digest (new uncommitted files included) and prints the exact `digest <dir> --write` command. Before, it only said "digest không khớp". It happened twice on 2026-12-07 (#469, #472). Only the test message changes; `tools/opensilk-template.mjs` (used outside the repo, maybe without git) is unchanged.

### Fixed (template digest after #472; lane R)
- 2026-12-07 — <!-- [2026-12-07 08:27 PM Johnny Chu - Chu Hoàng Anh] L-194 --> #472 added `examples/personal-assets/test/modules-lock.test.mjs` without rewriting the template digest, so `packages/platform/test/khuon-mau.test.mjs` failed on `main` (TPL-4). Digest rewritten with `tools/opensilk-template.mjs digest examples/personal-assets --write`.

### Added (test: example module lock matches its code; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] L-194 --> New test without a database, `examples/personal-assets/test/modules-lock.test.mjs`: every module in the committed `modules.lock.json` must have the code hash of the committed module folder. On a mismatch it prints the command that fixes it. The re-lock itself landed in #471; this test makes the next drift fail fast instead of silently skipping the module (L-194).

### Fixed (example insurance module skipped since #434; lane R)
- 2026-12-07 — <!-- [2026-12-07 07:32 PM Johnny Chu - Chu Hoàng Anh] DT-UI-2 --> #434 changed `examples/personal-assets/modules/insurance/module.mjs` (`requires.core` range) without reinstalling it, so the code hash no longer matched `modules.lock.json`. The drop-in loader skipped the module, as designed, and the trust summary had no `module.insurance`: DT-UI-2 failed. The module is reinstalled (owner approved 2026-12-07; same version 1.0.1, same migration, 10 actions); the lock records the new hash. `run.mjs modules discover` no longer warns "code changed since install".

### Fixed (real-browser test on new Edge; lane R)
- 2026-12-07 — <!-- [2026-12-07 07:19 PM Johnny Chu - Chu Hoàng Anh] DX-UI --> `examples/personal-assets/test/browser-check.mjs` found the DevTools port only from the `DevTools listening on` line on stderr. Edge on Windows (November 2026) no longer prints it, so the mockup test in a real browser failed with `Unexpected end of JSON input` (the browser "did not start in 20 s"). It now also reads `<user-data-dir>/DevToolsActivePort` (the way Puppeteer and Playwright do), whichever comes first, and the timeout error shows the browser's stderr. Template digest of `examples/personal-assets` rewritten.

### Added (LOI-DA-GAP L-03 — evidence without the input's personal data; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-03 — nối lại PR #167 --> New optional member `defineAction({ evidenceInput })` decides what `audit_logs.after_data.input` keeps (STD-EVD-5):
  - `'full'` (default, unchanged): the input as today, with password and key fields masked.
  - `'hash'`: only `{ ref: 'in:sha256:<hash>' }`, the same hash as `inputHash`, so the original body can still be matched.
  - `'none'`: no input at all.
  - It applies to successful evidence and to `result_ok = false` evidence. Notes written with `ctx.evidence.note` are kept. Actions that take verification codes, message text or customer details should declare `'hash'`; open-cake can then drop its own hashing adapter (open-cake #16).
  - It is a top-level member, not `evidence.input`: a new field inside the inline `evidence` type counts as a breaking change for the API gate (AT-10), and a new optional member does not.

### Fixed (module key with `-`; lane R)
- 2026-12-07 — <!-- [2026-12-07 06:51 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 --> A module whose key has `-` (`bizcity_module@1` allows it) can now define entities and screens: `defineEntity` / `defineScreen` accept `stock-count.item` (same pattern as action ids, event types, permissions); the table lives in `mod_stock_count`. `bizcity module new stock-count` no longer refuses the key. Tests: `packages/platform/test/{entity,screen}.test.mjs`, `packages/cli/test/module-new.test.mjs` (real migration on Postgres).

### Added (`bizcity --version`; lane R)
- 2026-12-07 — <!-- [2026-12-07 06:45 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) --> `bizcity --version` / `bizcity version` exit 0 and print the CLI version, the core (`@bizcity/server`) version the app has installed, and Node. Before, `--version` printed the usage and exited 2, so open-kiot #13 and open-cake #25 had to call `help` to check the CLI was installed. `--help` still wins when both are given. Test: `packages/cli/test/version.test.mjs`.

### Fixed (UAR-AT-31 — fixture Distribution có trong git; lane R)
- 2026-12-07 — <!-- [2026-12-07 06:31 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 --> `packages/server/test/at31-version-matrix.test.mjs` hỏng trên mọi bản clone (ENOENT): fixture Distribution nằm ở `fixtures/at31/dist/`, khớp luật `dist/` của `.gitignore` nên chưa từng vào git. Fixture chuyển sang `fixtures/at31/distribution/` (năm tệp gốc, không đổi nội dung); test đổi đường dẫn. AT-31 chạy thật: 1/1.

### Fixed (UAR-05B V4 — CORS preflight on the Runner path; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-05B V4 --> A CORS preflight (`OPTIONS` with `Access-Control-Request-Method`) no longer needs authentication. Browsers never send a session or key with a preflight, so the core auth hook answered 401, and web pages on another origin (for example a Vite dev server) could not call the API.
  - The bug only showed on the Runner path. `createServer` installs the auth hook before the app's `extend`, so an app that registers `@fastify/cors` there cannot run it first. open-ketoan PHASE-045 found it (V4).
  - Only true preflights are skipped: an `OPTIONS` request with that header that reaches the CORS catch-all route, or no route at all (then 404).
  - An `OPTIONS` route the app declares itself, an `OPTIONS` request without the header, and any other method still require authentication. New export `isCorsPreflight` in `@bizcity/platform/core/auth` (L-193).

### Added (UAR AT-26 — open-cake on the Runner, measured from the core; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-26 --> `createServer` now mounts the read actions of the Inspector (`core.inspect.traces / trace / caches / links / pack`), as the Runner contract already said (`docs/uar/30-TUONG-THICH-CHUYEN-DOI.md` §2). Without them, open-cake hosted by `createServer` failed its Inspector test (404). The write action `core.inspect.sample` is not mounted. Opt out with the new optional `createServer({ inspectorActions: false })`.
- `tools/do-open-cake-runner.mjs` measures open-cake on the Runner without changing the open-cake repo.
  - It clones open-cake into a temp folder and points `@bizcity/*` at the given core tarballs, the same way the core packages point at each other. This avoids two copies of the core in one app.
  - It runs the whole open-cake test suite three ways: the current path, every action through the core `runAction`, and the app hosted by `createServer`.
  - A mutation checks that the Runner path is really used. The tool exits 1 when the Runner or core path fails a test the current path passes.
- Result on open-cake `b0d6296`: 211 of 212 on all three paths. The one failure is a Windows-only bug in an open-cake test, which also fails on the current path. 73 HTTP-level tests go through `createServer`. Report for the open-cake maintainer: `docs/uar/AT-26-OPEN-CAKE-TREN-RUNNER.md`. AT-26 stays PARTIAL until open-cake switches its own start path to `createServer`.

### Added (UAR AT-23 — SelfFix of the Runner, ADR-0015; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-23 (ADR-0015) --> Core actions `core.repair.list`, `core.repair.plan` and `core.repair.apply` (REST under `/api/v1/system/repair/*`, and MCP). `@bizcity/server` mounts them by default. Turn them off with the new optional `createServer({ repairActions: false })`.
  - `plan` is a dry run: it runs the check and returns a plan, and changes nothing. The tenant comes from the session.
  - `apply` checks the plan, applies an **F1** recipe once, then rechecks on its own. **F2 / F3** plans can be made but not applied (`BLOCKED`).
  - A database advisory lock per (check, tenant) stops two app instances from applying the same fix at once.
  - Both actions write their result, including the app instance, into the audit evidence (hash chain). No new table.
- `bizcity repair list | plan | apply` in `@bizcity/cli` calls the same actions. `plan --out <file>` saves the plan. `apply <file|->` exits 1 unless the result is `VERIFIED`.
- `inspect/repair` is no longer experimental. Plans are now signed with HMAC (a key derived from `JWT_SECRET`) instead of a plain sha256, because callers over HTTP could recompute a plain hash. `applyRepair` accepts an optional `tryLock`. Plans made before this change no longer verify; make a new plan (they expire after 15 minutes anyway).
- Test `packages/cli/test/at23-repair.test.mjs` uses a real app process (production profile, unprivileged runtime role), real Postgres and the real CLI. 11 of 11 mutations are caught. UAR acceptance: 31 of 35 cases verified, score 88.5.

### Fixed (tests)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-23 (ADR-0015) --> `packages/cli/test/doctor.test.mjs` changed a shared fixture module in place to test "code changed after install". A CLI test running at the same moment then saw `MODULE_IMMUTABLE`. The doctor test now edits a copy (L-191).

## [0.8.0-beta.10] — 2026-12-07
<!-- [2026-12-07 10:54 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — PHÁT HÀNH 0.8.0-beta.10 — lane R -->

> **Pre-release.** Contains every change merged into `main` after beta.9 (sections below).
>
> **New package `@bizcity/cli`** (`bizcity` / `opensilk`, experimental, ADR-0014, case `cll:0002`). It is now in the release tarballs: `bizcity-cli-0.8.0-beta.10.tgz`, with `@bizcity/server` pointing to the same release. Commands: `status`, `module list | enable | disable | install | uninstall | new | check`, `migrate plan | apply`, `doctor`, `doctor --tim`, `dev link-core`, `template list | check | digest | create`, and app commands. Install it in an app as a dev dependency: `"@bizcity/cli": "https://github.com/hoanganh8389/open-silk/releases/download/v0.8.0-beta.10/bizcity-cli-0.8.0-beta.10.tgz"`. `doctor --tim` and `template` also need an open-silk checkout (`--core`).
>
> **From apps: open-ketoan** (`packages/cli` @ `d2311968`). open-ketoan keeps its own local `@bizcity/cli` until it renames it (ADR-0014 D4). No API change for apps; Trust re-measured for this tag.

### Changed (release packaging — `@bizcity/cli` is released; lane R)
- 2026-12-07 — <!-- [2026-12-07 10:54 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — phát hành 0.8.0-beta.10 --> `tools/dong-goi.mjs` and `tools/kiem-ban-phat-hanh.mjs` now pack and require 8 packages, adding `cli` after `server`. A package with no `build` script (`cli` ships `.mjs` as is) is not required to have `dist`. `packages/cli/package.json` is no longer `private`.
- `packages/platform/test/at33-release-check.test.mjs` checks the 8 packages and the CLI tarball: `bin` entries, `@bizcity/server` pointing to the same release, `src/template.mjs` present, no tests shipped.


### Added (S005-ML-3 — `bizcity module check`; lane R)
- 2026-12-07 — <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 module check --> `bizcity module check <key|dir>` checks a module without a database.
  - It applies the install-time manifest rules (`inspectModuleDir` from the app's `@bizcity/module-sdk`).
  - It loads `module.mjs` in both shapes the core accepts: a static `defineModule` object, and a drop-in `(sdk) => defineModule(…)` called the way the dev loader calls it.
  - It compares manifest and code: declared actions must be defined (entity-generated actions count, MOD-1.7), and keys must match.
  - It warns when the module is not in the app's module list. Exit 1 (`CLI_OPERATION_FAILED`) lists every error.
- On any failed operation with several errors, human output now lists all of them, not only the first.
- CLI tests: the runtime roles of the doctor and AT-35 tests carry the same worktree suffix as their test databases. A role belongs to the whole shared Postgres cluster, so two worktrees running the same test interfered (L-190). The doctor test retries once, logged, on the Windows exit crash 0xC0000409 (L-189, root cause not found yet).
- From apps: open-ketoan (`packages/cli` `moduleCheck` @ `3fce2964`): a new module must pass the check before more is written. The open-ketoan steps (selfcheck, typecheck, vitest, accounting check) stay in that repo.

### Added (S005-ML-3 wave 4 — `bizcity template`; ADR-0014 §4 complete; lane R)
- 2026-12-07 — <!-- [2026-12-07 10:46 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 4 --> `bizcity template list | check | digest | create` brings the template tool into the core CLI.
  - The CLI loads `tools/opensilk-template.mjs` (lane I, TPL-0.1, `bizcity_template@1`) from the open-silk checkout and calls its exports: `listTemplates`, `checkTemplate`, `computeDigest`, `createApp`. **The tool is unchanged**, so the rules and the `TPL-1` to `TPL-7` codes are the same as running it directly.
  - The CLI adds the shared JSON output and exit codes, a repeatable `--param k=v`, and paths resolved from the folder the command runs in.
  - `list` exits 1 with `CLI_TEMPLATE_INVALID` when a template is not usable. `check` exits 1 with `TPL-3` when the core does not match. A checkout without `tools/opensilk-template.mjs` exits 2 with `CLI_CORE_NOT_FOUND`; an unbuilt one fails with `CLI_CORE_NOT_BUILT`.
- Tests (real processes): `packages/cli/test/template.test.mjs`, 4/4. `list`, `check` and the `create` plan match the tool's functions; `create` writes the planned files, renders `{{appName}}`, writes the lock file and refuses to overwrite; a changed file gives `TPL-4`; `digest --write` changes only the digest field; usage errors exit 2.

### Added (S005-ML-3 wave 3 — `bizcity module new` and `bizcity dev link-core`; ADR-0014 §4 complete except template; lane R)
- 2026-12-07 — <!-- [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 --> `bizcity module new <key> --owner @team` creates `modules/<key>/`, a drop-in module that imports nothing from the core.
  - Contents: one entity on the module's own schema `mod_<key>`, one screen, and `migrations/0001_items.sql` with `tenant_id`, row level security, FORCE and a tenant policy.
  - `requires.core` follows the installed core's minor line (prerelease lower bound, L-188).
  - It writes nothing outside the new folder and never overwrites. Usage errors exit 2; an existing folder exits 1 with `CLI_MODULE_EXISTS`.
  - Template files live in `packages/cli/templates/module/*.tpl`, so the core's SQL and JSON checks never read an unfilled template. No business strings and no default owner (R-PLAT-1).
  - From apps: open-ketoan (`packages/cli` `moduleNew` @ `d2311968`): key pattern, copy-then-substitute, refuse an existing folder.
  - **Keys with `-` are refused for now.** `bizcity_module@1` allows `-` in a module key, but `defineEntity` does not allow it before the dot (`packages/platform/src/entity/entity.ts` `KEY_RE`), so such a module cannot define an entity. Reported; not changed in this wave.
- `bizcity dev link-core <open-silk dir>` runs an app on a local open-silk checkout, on a developer machine only (PHASE-005 · 95 §2 ③, S005-BX-2).
  - The installed `node_modules/@bizcity/*` entries that exist in the checkout become links (junctions on Windows) to its `packages/*`. The pinned entries are kept in `node_modules/.bizcity-link-core/`.
  - `package.json`, the lockfile and git-tracked files are untouched. `--undo` puts the pinned packages back; if `pnpm install` already reinstalled one, it is left as is.
  - Refused when `CI` is set or `NODE_ENV=production`. An unbuilt checkout fails with `CLI_LINK_CORE_NOT_BUILT` and the build command.
- Tests (real processes):
  - `packages/cli/test/module-new.test.mjs`, 4/4: the generated module passes `inspectModuleDir`, loads with the drop-in SDK with manifest actions equal to entity actions, and its migration runs on Postgres with no D4 table problems;
  - `packages/cli/test/link-core.test.mjs`, 3/3.
  - Also tried on an open-cake worktree: linked, `@bizcity/platform` ran the local beta.9 code; after undo, the pinned beta.8; git clean.
- The template manifest lists the entity's 12 actions, including `export-start` and `import-start`. The sample `examples/personal-assets/modules/insurance/bizcity.module.json` still lists 10 (not changed here).

### Added (S005-ML-3 wave 2 — `bizcity doctor` and `bizcity doctor --tim`; lane R)
- 2026-12-08 — <!-- [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 --> `bizcity doctor` checks an app before it runs, and changes nothing.
  - Checks, in order: `node`, `core`, `env`, `app`, `db`, `role`, `migrations`, `modules` (via `installModules({ dryRun })`), and `ledger` (the failure ledger, FL-03b: unreadable or missing means `warn`, never `pass`).
  - It uses the same check contract as `examples/personal-assets/doctor.mjs`: `{ id, title, run(ctx) → { status, message, remedy } }`. Apps add their own checks through `package.json` `"bizcity": { "doctor": "./bizcity.doctor.mjs" }`.
  - Exit codes: 0 no failure · 1 failure (`CLI_DOCTOR_FAILED`, report in `error.details`) · 2 usage.
- `bizcity doctor --tim <words…>` searches the core through `search()` from `tools/tim-loi.mjs`, with the same JSON result. It needs an open-silk checkout (`--core`, `OPENSILK_CORE_DIR`, or found by walking up from the app); without one it fails with `CLI_CORE_NOT_FOUND`.
- `@bizcity/cli` now depends on `pg` (already in the core's dependency tree, ADR-0014 D5).
- New `@bizcity/server` export `closeDatabase()` closes the core's database pool after operations that don't go through `createServer`. The CLI calls it before exiting: exiting with open pool connections crashed Node on Windows (0xC0000409) about one run in four.
- The fixture app's runtime log (`packages/cli/test/fixtures/app/data/`), committed by mistake in #439, is removed and ignored.
- The `ledger` check reads the same receipts as the release lane. When a lesson's evidence is stale (for example L-188 after #434, until the 0.8.0-beta.9 re-measurement), it fails for the affected operation.

## [0.8.0-beta.9] — 2026-12-07
<!-- [2026-12-07 09:08 AM Johnny Chu - Chu Hoàng Anh] ADR-0013 phụ lục A (cll:0001) — PHÁT HÀNH 0.8.0-beta.9 — lane R -->

> **Pre-release.** Contains every change merged into `main` after beta.8 (sections below).
>
> **Đến từ app: open-ketoan.** `ensureRuntimeRole` / `migrate({ runtimeRole })` now grants the runtime role once and never re-grants rights an app revoked (ADR-0013 addendum A, case `cll:0001`). Apps that revoke rights from their runtime role, such as open-ketoan for its ledger tables, can now use the core helper. open-cake and open-kiot need no change.
>
> **Behaviour change (L-188):** `requires.core: "^0.8.0"` no longer matches a `0.8.0-beta.N` core; declare `">=0.8.0-beta.0 <0.9.0"`. Trust re-measured for this tag (`trust-scoreboard --run / --ratchet / --gate`).

### Added (UAR-AT-35 / S005-ML-3 wave 1 — core CLI `bizcity` / `opensilk`: the same operations as the API and MCP; lane R)
- 2026-12-08 — <!-- [2026-12-08 10:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 --> New package `@bizcity/cli` (`packages/cli`, experimental, ADR-0014).
- **Remote commands** call the core actions over their own HTTP routes. MCP exposes the same actions.
  - `status` reads readiness.
  - `module list | enable | disable` call `core.module.list | enable | disable`.
  - They need only `BIZCITY_SERVER` plus `BIZCITY_API_KEY` (read) or `BIZCITY_TOKEN` (operator session). No database access, no app secrets, no SSH.
  - Server errors keep the server's code and HTTP status.
- **Deploy commands** run in the app folder with the migration role, using the `@bizcity/server` the app has installed: `migrate plan | apply` and `module install | uninstall`.
- **Output:** every command takes `--json` (one line, `{ ok, data }` / `{ ok: false, error: { code, message, remedy?, details? } }`). Write commands take `--dry-run`. Exit codes: 0 ok · 1 failed · 2 usage.
- **App commands:** an app adds its own commands with `package.json` `"bizcity": { "cli": "./bizcity.cli.mjs" }`. A command that shadows a core command is refused.
- **Additive core API:**
  - `@bizcity/server` exports `pendingMigrationFiles({ migrations })`.
  - `installModules(…, { dryRun })` and the new `planUninstallModules(modules, keys)` run the same planning and per-module decision without migrations, hooks or registry writes. The report carries `planned`.
- **From apps: open-ketoan** (`packages/cli` @ `d2311968`): flag style, exit codes 0 / 1 / 2, and the `BIZCITY_SERVER` / `BIZCITY_API_KEY` variables.
- **Not yet:** `doctor`, `module new`, `dev link-core`, `template`. `@bizcity/cli` is not in the release tarballs yet. open-ketoan still has a local package named `@bizcity/cli`; it keeps working (its workspace resolves its own copy) until it renames per ADR-0014 D4.

### Changed (ADR-0013 addendum A — the runtime role is granted once; rights an app revoked stay revoked; case `cll:0001`; lane R)
- 2026-12-07 — <!-- [2026-12-07 08:57 AM Johnny Chu - Chu Hoàng Anh] ADR-0013 phụ lục A --> `ensureRuntimeRole` (`@bizcity/platform/db/runtime-role`, called by `migrate({ runtimeRole })`) now grants data rights only once.
  - **Marker.** `pg_default_acl` has a default-privilege entry on tables in `public`, set by the migrating user (`CURRENT_USER`) for the runtime role.
  - **No marker yet** (new role, or an install from before this change): the core grants on all existing objects and runs `ALTER DEFAULT PRIVILEGES` for tables, sequences and functions, in one transaction.
  - **Marker present:** the core grants nothing. Tables created by later migrations get their rights from the default privileges.
  - **Why.** On 0.8.0-beta.8, every `migrate()` re-ran `GRANT … ON ALL TABLES / ALL FUNCTIONS`. That gave back rights an app had deliberately revoked. In open-ketoan this means `DELETE` on ledger tables, `UPDATE` on amount columns and `EXECUTE` on a `SECURITY DEFINER` cost-writing function. Because of this, open-ketoan could not adopt the core helper.
  - **Defaults set by the app.** An app that sets default privileges for its runtime role in its own migrations (like open-ketoan 0032) is never granted anything by the core.
  - **Warning only.** Tables the role has no right on at all are logged as `CẢNH BÁO …` and not granted. This happens when migrations ran under another account, or when the app revoked everything on purpose.
  - **Return value.** The result gains `granted: boolean`.
- **No change needed in apps.** open-cake and open-kiot get the same rights on their first `migrate()` with this core, because their installs have no default privileges yet.
- Test `packages/server/test/cll0001-runtime-role.test.mjs` (real process, real Postgres): the 6 §4 cases plus 3 cases from addendum A.4, 9/9 pass. The new cases cover:
  - revoked `DELETE` / column `UPDATE` / `EXECUTE` survive a second `migrate()`;
  - an old install is granted once, then not again;
  - app-set default privileges mean no grant at all, plus the warning.

### Added (UAR-AT-34 — performance budget: no regression in bootstrap, latency or memory; lane R)
- 2026-12-08 — <!-- [2026-12-08 08:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-34 --> New `tools/do-hieu-nang.mjs` (`opensilk perf`) measures an installed app running in production from the outside. It records:
  - `bootstrapMs`: time to the READY line;
  - `p50Ms` / `p95Ms` for each path;
  - `rssMb`: RSS after warm-up, read from `/metrics`;
  - `rssGrowthMb`: RSS growth across the request batch.
- `--so-voi <previous app>` runs the current app and the same app on the previous core alternately (A B A B …). It fails if any metric exceeds the previous value × factor + floor. `--write` records a budget in `docs/scoreboard/perf-budget.json` (`bizcity_perf_budget@1`). Exit codes: 0 = within budget, 1 = over budget (each problem names its metric), 2 = usage error or the app did not start.
- `docs/scoreboard/perf-budget.json` holds a first baseline for `templates/tarball-app` on 0.8.0-beta.8. It was measured on one Windows machine; re-run `--write` on other machines.
- Test `templates/tarball-app/test/perf.test.mjs` compares the current core with the published 0.8.0-beta.8 (downloaded and checked against `SHA256SUMS`). It then injects three fake regressions: a start slowed by the bootstrap limit itself (a fixed 2.5 s slipped through on a busy machine), +25 ms per request, and a 1 MB leak per request. Each must be reported under the right metric, and no other metric may be flagged.

### Changed (L-188 — module version ranges now honour prerelease tags; owner chose option a; lane R)
- 2026-12-08 — <!-- [2026-12-08 05:30 PM Johnny Chu - Chu Hoàng Anh] L-188 --> `satisfies` (`@bizcity/module-sdk`, `@bizcity/platform/core/module-plan`) compares prerelease tags per semver §11: `beta.2 < beta.10 < 1.0.0`.
  - It follows node-semver: a prerelease version satisfies a range only if the same comparator set has a prerelease bound on the same major.minor.patch.
  - Before, the `-beta.N` part was ignored, so `0.8.0-beta.6` satisfied `>=0.8.0-beta.7`.
- **Behaviour change:** `requires.core: "^0.8.0"` no longer matches a `0.8.0-beta.N` core. Declare `">=0.8.0-beta.0 <0.9.0"` while the core is in beta. open-ketoan, open-cake and open-kiot-ts declare no `requires.core` (checked).
- New optional `satisfies(version, range, { includePrerelease })` compares order only. Module discovery uses it to detect upgrades to prerelease versions.
- Templates (`minimal-app`, `item-business-app`, `item-lifecycle-app`) and `examples/personal-assets` now declare `compat.core: ">=0.8.0-beta.0 <0.9.0"`. The `insurance` module declares `>=0.8.0-beta.0 <1.0.0`, and the `personal-assets` digest was rewritten.


## [0.8.0-beta.8] — 2026-12-06
<!-- [2026-12-06 11:03 PM Johnny Chu - Chu Hoàng Anh] ADR-0013 (cll:0001) — PHÁT HÀNH 0.8.0-beta.8 — lane R; bản lõi đầu tiên có điểm học từ app (sổ học năng lực, ca cll:0001) -->

> **Pre-release, no breaking change for apps.** Contains every change merged into `main` after beta.7 (sections below, lanes R / T / I).
>
> **Đến từ app: open-cake, open-kiot.** `migrate({ runtimeRole })` (ADR-0013, case `cll:0001`) creates and grants the app runtime DB role, so the two apps can delete their copied `ensureAppRole` when they move to this version.
>
> `docs/scoreboard/api-surface.json` was re-taken in #432 (`@bizcity/server › migrate` gained an optional field). Trust re-measured for this tag (`trust-scoreboard --run / --ratchet / --gate`); the beta.7 re-measure (#425) was dropped in favour of this one.


### Added (ADR-0013 — the core creates the app runtime DB role at migrate; case `cll:0001`; lane R)
<!-- [2026-12-06 10:14 PM Johnny Chu - Chu Hoàng Anh] ADR-0013 (cll:0001) -->

Đến từ app: open-cake, open-kiot.

- `migrate({ runtimeRole })` of `@bizcity/server` (default: env `APP_RUNTIME_ROLE`; the parameter wins). After the migrations it creates the role if missing (`NOLOGIN NOSUPERUSER NOBYPASSRLS`), grants it to the migration login, and grants `USAGE` on schema `public`, DML on all tables, `USAGE, SELECT` on all sequences and `EXECUTE` on all functions. No DDL, no ownership.
- The name is checked against `^[a-z_][a-z0-9_]{1,62}$` before any connection (`RUNTIME_ROLE_INVALID`); SQL is built with `format('%I')`. An existing role that is superuser or BYPASSRLS stops the step (`RUNTIME_ROLE_PRIVILEGED`). Running it twice is safe. `createServer()` / `start()` never create roles.
- New module `@bizcity/platform/db/runtime-role` (`ensureRuntimeRole`, `assertRuntimeRoleName`).
- Test: `packages/server/test/cll0001-runtime-role.test.mjs` covers ADR-0013 §4 with real processes on a real Postgres. The app runs with `DB_SET_ROLE` set to the new role; `/ready` role check passes, DDL is refused (42501), RLS hides other tenants.
- open-cake and open-kiot can now delete `ensureAppRole` and pass `runtimeRole` (their `CAKE_APP_ROLE` / `KIOT_APP_ROLE`).

### Added (UAR-AT-31 — core, Distribution and extension versioned independently, pinned in the lock; lane R)
- 2026-12-08 — <!-- [2026-12-08 03:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 --> `bizcity.lock.json` (`computeLock`) pins all three parts of a customer app:
  - the core: `core.version` plus the new optional `coreDigest`, a hash of the installed platform and server builds, so a rebuilt or replaced core with the same version number is drift;
  - the Distribution: the new optional `distribution` block, `{ id, version, digest }`;
  - every module, as before.
- `computeLock({ distribution })` and `createServer({ distribution })` are new optional inputs. `verifyLock` names the drifted part: core, Distribution, or a module. Locks without these fields are not compared on them.
- Test: `packages/server/test/at31-version-matrix.test.mjs` installs a demo Distribution and a customer extension from tarballs outside the monorepo, then:
  - upgrades the core (`0.8.1`), the Distribution (`1.1.0`) and the extension (`1.0.1`) one at a time. Each time, only that part drifts and changes in the lock, and upgrading the core changes no extension file;
  - checks that a Distribution `2.0.0` (outside the extension's `^1.0.0`) and a core `0.9.0` (outside `<0.9.0`) are refused.
- Found L-188 (open): the module semver check ignores prerelease tags, so `0.8.0-beta.6` satisfies `>=0.8.0-beta.7`.

### Docs (CLL-06 — first two Capability Learning cases decided; ADR-0013, ADR-0014; lane R)
<!-- [2026-12-06 09:20 PM Johnny Chu - Chu Hoàng Anh] CLL-06 -->

- ADR-0013 (case `cll:0001`, owner-approved 2026-12-06): `migrate({ runtimeRole })` of `@bizcity/server` will create the app runtime DB role (NOLOGIN, no BYPASSRLS, data grants only) so open-cake and open-kiot can delete their copied `ensureAppRole`. Implemented: see the ADR-0013 block above.
- ADR-0014 (case `cll:0002`): the core gets `@bizcity/cli` by extracting the generic commands of open-ketoan's CLI (doctor, `doctor --tim`, `dev link-core`, module, migrate); accounting commands stay in open-ketoan and plug in. Lane R takes S005-ML-3. Not implemented yet.
- AGENTS.md "Core First" block and PR template updated to the bizcity-platform 1.3 copy (points to `tools/tim-loi.mjs` / `tools/ung-vien-loi.mjs`).

### Added (S005-BX-1 / BX-2 lookup — core-candidate finder and core lookup; bizcity-platform PHASE-004 CLL-05a; lane T · R)
<!-- [2026-12-06 08:32 PM Johnny Chu - Chu Hoàng Anh] S005-BX-1 / CLL-05a -->

- `tools/tim-loi.mjs <keywords>` — step ① of Core First: search the core before writing. Indexes actions (`defineAction` / `defineListAction` id + title), exports of `packages/*/src` with their import path and doc line, `register*` / `define*` hooks, and CHANGELOG headings. Diacritic-insensitive, camelCase-aware, all keywords must match; common Vietnamese task words map to English code terms (`nhập` → import, `danh sách` → list…). No server, no permissions; `bizcity doctor --tim` (S005-ML-3, not built yet) will wrap its `search()`.
- `tools/ung-vien-loi.mjs --apps <dirs>` — step ② of Core First: finds core candidates in app checkouts — files marked `@bizcity-core-candidate`, functions duplicated across ≥ 2 apps after normalisation (comments dropped, local names alpha-renamed, literals folded; member names kept), app functions identical to a core function, and app tables named like core tables. Read-only, deterministic report with digest: `docs/scoreboard/UNG-VIEN-LOI.md` + `ung-vien-loi.json`; `--check` runs in the test suite. Candidates are not decisions: the tool never opens Capability Learning cases. Complements `tools/kiem-repo-khach.mjs` (UAR-AT-30): that gate blocks whole-file copies of the core in customer repos; this one is advisory and works per function, so copy-then-edit still shows up.
- First run on `main` (open-ketoan `bc4f4876`, open-cake `89cf4597`, open-kiot `4345fee4`): 1 candidate — `ensureAppRole` (NOLOGIN app DB role for RLS) copied in open-cake and open-kiot; 0 app copies of core functions; 28 open-ketoan tables share core names (legacy migrations the core took over, not a deletion task).
- Tests: `packages/platform/test/ung-vien-loi.test.mjs`, `tim-loi.test.mjs` (10 cases, incl. negative cases: test / `node_modules` / below-threshold ignored, renamed method is not a duplicate, missing app checkout exits 1).

### Added (UAR-AT-30 — customer repositories only add, never copy the core; lane R)
- 2026-12-08 — <!-- [2026-12-08 10:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 --> New `tools/kiem-repo-khach.mjs <repo> --loi <release dir | .tgz | source dir>… [--json]` (`opensilk check extension`) checks that a customer repository only adds to the core. It exits 0, 1 with the problems, or 2 on wrong usage. It fails when:
  - a file has the same hash as a file in a core or Distribution package (line endings normalized; license files and files under 64 bytes skipped);
  - SQL alters, drops, recreates, writes to, indexes, triggers, sets policies or grants on a core table, or replaces a core function;
  - a module uses a core key or declares an action outside its own prefix;
  - `defineEntity` redefines an entity the repository does not own.
- New sample `templates/extension-app` (computer-shop-extension): two actions and its own `mod_computer_specs` schema with row-level security, nothing else.
- `tools/ban-phat-hanh.mjs` exports `tgzEntries(tgz)` (all files in a tarball); `readFromTgz` now uses it.
- Test: `templates/extension-app/test/extension.test.mjs` packs the core and installs the sample outside the monorepo. It compares the public schema of a core-only database with a core-plus-extension database: they must be identical. It also checks that seven mutations are caught.
- `templates/tarball-app` migration renamed to `0100_tarball_app_notes.sql`: the runner sorts core (`00xx`) and app migrations together by file name, so `0001_` ran between core migrations (L-187). The checker now rejects app migrations that sort before the core's last one.


### Added (UAR-AT-33 — release bundle with checksums, manifest and SBOM; install and upgrade from tarball; lane R)
- 2026-12-07 — <!-- [2026-12-07 11:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-33 --> `tools/dong-goi.mjs` now writes `SHA256SUMS` (previously made by hand), `release-manifest.json` and `sbom.cdx.json` next to the tarballs, then checks the bundle and stops if the check fails.
  - The manifest (`bizcity_release_manifest@1`) records the source commit, each tarball's sha256 and npm integrity, the core migration checksums and the API-surface fingerprint.
  - The SBOM is CycloneDX 1.5 and lists every runtime dependency at its installed version, transitively. The output has no timestamps, so packing again gives the same files.
- New `tools/kiem-ban-phat-hanh.mjs <dir> [--json]` (`opensilk release check`) verifies a release folder. It checks checksums, integrity, each tarball's `package.json` (no `workspace:`, no `development` condition, `@bizcity/*` pointing at the same release) and SBOM coverage.
- `templates/tarball-app` ships `pnpm-workspace.yaml` with `blockExoticSubdeps: false`: pnpm 11 refuses URL sub-dependencies, so `pnpm install` from a GitHub Release failed (L-186). Owner decision (2026-12-07): this per-app setting is the supported install path; release packaging stays as it is.
- Tests: `packages/platform/test/at33-release-check.test.mjs`, and `templates/tarball-app/test/upgrade.test.mjs`, which installs the published 0.8.0-beta.7 and verifies its SHA256SUMS, then upgrades offline to the new bundle with data kept.


### Changed (UAR-AT-28 — restore never silently overwrites newer transactions; core upgrade drill works across 0.7 → 0.8; lane R)
- 2026-12-07 — <!-- [2026-12-07 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-28 --> `restoreSite` now compares the running database with the backup manifest after writes are blocked. **Behaviour change:**
  - If anything was written after the backup (rows, edits, schema), or the backup has no manifest, it refuses with `SiteRestoreNewerDataError` (`code: SITE_RESTORE_FAILED`, `newerData` lists the tables) and reopens the site unchanged.
  - Pass `discardNewer: true` to roll back anyway. The result lists `discarded`, and the previous database still holds the newer data (L-185).
- 2026-12-07 — `tools/dien-tap` invariant probe:
  - `H-3.users` ignores the seven columns added by 0021.
  - New checks W-9…W-11: tables new in 0011…0022 are empty, and the 0021 user columns hold their defaults except the declared `password_set_at` backfill.
  - Before this, every real 0.7 → 0.8 core upgrade drill failed B1 (L-184).
- Tests: `packages/platform/test/at28-core-upgrade-drill.test.mjs` (real Runner `migrate()` on a copy) and `at28-restore-guard.test.mjs`. Seven mutations turn them red.


### Added (UAR-AT-21 — staging never sends real invoices, payments, messages or mail; lane R)
- 2026-12-07 — <!-- [2026-12-07 06:45 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 --> New core egress gate (`@bizcity/platform/core/egress`, re-exported by `@bizcity/server`):
  - `OPENSILK_ENV=staging` neutralizes all outbound effects and cannot be overridden: `OPENSILK_EGRESS=live` on staging refuses to boot (`UAR_EGRESS_STAGING_LIVE`). `OPENSILK_EGRESS=neutral` turns it on elsewhere.
  - `OPENSILK_EGRESS_ALLOW` lists sandbox targets as `<kind>` or `<kind>:<host[:port]>` (kinds: `mail`, `notify`, `peer`, `http`). Nothing is allowed by default, not even loopback. Bad entries refuse to boot (`UAR_EGRESS_INVALID`).
  - When neutral: transactional mail is not sent but the flow continues; external notification channels are not called and no "sent" row is written; peer deliveries stay `pending` without using an attempt and are retried after 10 minutes; `fetch` and `http(s).request` (including named ESM imports) throw `UAR_EGRESS_NEUTRALIZED` before connecting.
  - The runner installs the process guard before modules load, adds `checks.egress` to readiness and `egress` to `status()`. Code that opens raw sockets calls `assertEgress(kind, target)` itself.
  - Non-breaking: `ServerStatus.egress` and `PeerDispatchResult.neutralized` are optional; `UarCode` is unchanged (config errors are `EgressConfigError` with their own `code`).
  - Runbook: `docs/trust/TE-0-KIEM-KE.md` §13c. Test: `packages/server/test/at21-staging-neutral.test.mjs` (real processes; six mutations turn it red).

### Added (FL-07 — first root-cause confirmation: L-82; lane I)
- 2026-12-06 — <!-- [2026-12-06 07:35 PM Johnny Chu - Chu Hoàng Anh] FL-07 --> `docs/trust/xac-nhan-nguyen-nhan.json`: first entry, `open-silk:L-82` (idempotency key reused by a second actor in the same unit). Proposed by an AI agent session, confirmed by the project owner (human, in the owner's own chat answer, 2026-12-06T12:24Z) on red/green control evidence (`fl-doi-chung.json`, commit 7f9a1304; the comparison is still present in `actions.ts`). `--d0`: FW01 is now `measured` as 1/1 but with `smallSample` and **no percentage printed for n < 5** (1/1 would read "100%" and mean nothing); the number appears from n = 5. FW02, FW03, FW04 and LDT-K22 stay `not_measured`. LOCAL evidence (Actions billing lock).

### Fixed (FL-03b — doctor-ledger real-ledger test; lane I)
- 2026-12-07 — <!-- [2026-12-07 05:30 PM Johnny Chu - Chu Hoàng Anh] FL-03b --> `examples/personal-assets/test/doctor-ledger.test.mjs`: the "real ledger" test (#404) wrongly assumed the real ledger never fails. A stale receipt on a risky operation is a REAL block (doctor `fail` is by design): since `migrate.test.mjs` changed after the last `trust-evidence.json` run, `migrate.apply` is blocked on `main`. The test now requires only that the tool read the ledger (no `unavailable`), and that a `fail` cites a real lesson id and says it cannot be waived. The stale evidence itself is NOT refreshed here.

### Added (FL-07 — root-cause confirmation; lane I)
- 2026-12-07 — <!-- [2026-12-07 05:00 PM Johnny Chu - Chu Hoàng Anh] FL-07 --> `tools/kiem-loi-da-gap.mjs`: `rootCauseStatus: confirmed` is set ONLY from `docs/trust/xac-nhan-nguyen-nhan.json` (append-only, new, empty) and only when an entry is valid in FORM: proposer ≠ confirmer, confirmer is not an agent name, valid `confirmedAt`, `prRef`, `rootCause`, evidence `red-green` (must match a live `controlProof`) or `alternative` (with a ref). Invalid entry ⇒ status stays `hypothesis` + `confirmationInvalid`; `revoked` entries lower the status; a broken file confirms nobody and is reported (`loadConfirmations`). `--d0` now reports `confirmations` (entries / valid / invalid / orphans / fileError); FW01 notes a small sample (n < 5); FW02 stays `not_measured` (no verified/covered timestamp yet). Convention: bizcity-platform PHASE-003 · 40 (#84). **Form check only, NOT identity**: the real guarantee is the PR review that adds the entry. No retroactive load, nothing inferred from prose; the file is empty, so every metric is unchanged. 9 tests + 11 red mutations (LOCAL; Actions billing lock).

### Added (UAR-AT-20 — isolated restore drill with reconciliation and RPO / RTO; lane R)
- 2026-12-07 — <!-- [2026-12-07 04:15 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-20 --> `backupSite` now opens a REPEATABLE READ transaction, exports its snapshot, and runs `pg_dump --snapshot` on it. Inside the same snapshot it takes a fingerprint of every table (row count plus a constant-memory sum of row hashes) and of the schema. The result is written to `<file>.manifest.json` with the dump's sha256. Writes that land during the backup are in neither the file nor the fingerprint.
  - New `drillRestore(site, { backupId?, keep? })`:
    - restores into an **isolated** database `<db>_dt_<time>` (no connect for PUBLIC, the sites' parent role or the app role);
    - reconciles it against the manifest;
    - returns `{ ok, rtoMs, rpoMs, snapshotAt, tables, rows, mismatches }`;
    - drops the database afterwards;
    - never touches the live site.
  - A dump changed after the manifest is refused before restoring. A backup without a manifest gives `SITE_BACKUP_NOT_FOUND`.
  - `PgTools` gains an optional `dumpAt(conn, file, snapshot)`. Tools without it still work but write no manifest. `backupSite({ fingerprint: false })` skips the extra scan.
  - Runbook: `docs/trust/TE-0-KIEM-KE.md` §13b. Test: `packages/platform/test/at20-drill-restore.test.mjs`.
  - L-183 (open): `api-surface` flags an optional parameter added to an interface method as breaking.

### Tests (UAR-AT-02 — one start command; shutdown releases the pool and workers; lane R)
- 2026-12-07 — <!-- [2026-12-07 03:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-02 --> New `packages/server/test/at02-shutdown.test.mjs` runs a real process against Postgres. The server is started with one leased background loop and one plain loop, and `close()` is requested while a leased job is in flight. The test checks that:
  - both in-flight jobs finish before `close()` returns, and no new round starts;
  - a second `close()` is harmless and the state is `STOPPED`;
  - the advisory lease is released and no database connection is left;
  - 300 ms after `close()`, only the test's stdio pipes are still active;
  - the process exits by itself with code 0, without `process.exit`.
  
  No product code changed. Three mutations turn it red: no pool close, no event-runtime stop, and an event runtime that does not wait for in-flight loop rounds.

## [0.8.0-beta.7] — 2026-12-06
<!-- [2026-12-06 06:32 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — PHÁT HÀNH 0.8.0-beta.7 — lane R; PHASE-004 · 50 đợt B bước 3b: xoá ba hàm no-op registerLedger* -->

> **Bản thử (pre-release) — có phá vỡ cho app còn gọi `registerLedger*`.** open-ketoan bỏ ba lời gọi ở `apps/api/src/app.ts` cùng lúc lên bản này. Gồm mọi thay đổi đã vào `main` sau beta.6 (các mục dưới, lane R / T / I).
>
> **Đã xoá (đợt B bước 3b, S004-W2-7):** `registerLedgerReader`, `registerLedgerSubmitter`, `registerLedgerCancelGate` khỏi `@bizcity/platform/core/actions` (no-op, deprecated từ beta.5). App cấp cổng sổ bằng `providePort(LEDGER, …)`; module gọi `ctx.port(LEDGER)`. Test kiểu `packages/platform/test/types/ledger-noop.ts` bỏ theo; `ports.test.mjs` kiểm `core/actions` không còn xuất các hàm này.
>
> **Bề mặt API:** `docs/scoreboard/api-surface.json` chụp lại — 3 phá vỡ có chủ đích (ba export trên), 4 thêm (`moduleDirEscapes`, `CreateServerOptions.root`, `@bizcity/server` `installModules` / `uninstallModules` — đã vào `main` sau beta.6).
>
> **Sổ nợ ranh giới:** 3 → **0** (R-SO 3 → 0). `kiem-ranh-gioi --strict` đạt: lõi sạch.

### Added (UAR-AT-22 — strict per-app deploy gate; lane R)
- 2026-12-07 — <!-- [2026-12-07 02:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-22 --> `node tools/trust-scoreboard.mjs --deploy app:<name> [--json]`, approved by the owner on 2026-12-07. The core release gate (`--gate`) still blocks only regressions against the baseline. The new deploy gate is strict for one app scope.
  - It blocks when:
    - any mandatory check is FAIL, BLOCKED, UNKNOWN or SKIPPED, or WARN without an accepted upgrade debt, including blockers already in the baseline;
    - an accepted debt is past due;
    - the scope has no checks in the rubric;
    - the evidence is missing, was measured with another rubric, or the code changed since it was measured.
  - It does not block for optional checks, N/A with a reason, or debts still within their due date.
  - Exit code 0 means deploy, 1 means do not deploy, 2 means usage error. `--json` returns `{ ok, scope, blockers, problems }` for Open-Setup.
  - Today both `app:personal-assets` and `core` are refused (existing blockers). Apps without a rubric scope (open-ketoan, open-cake) are refused until checks are declared.
  - Docs: `docs/trust/TE-0-KIEM-KE.md` §13a. Test: `packages/platform/test/at22-deploy-gate.test.mjs`.

### Added (UAR-AT-01 — an app in its own repository, core from release tarballs; lane R)
- 2026-12-07 — <!-- [2026-12-07 01:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-01 --> `@bizcity/server` now exports the deploy-time operations `installModules(modules, { by, policy? })` and `uninstallModules(modules, keys, { by })`, next to `migrate`. An app outside the monorepo no longer imports `@bizcity/platform/core/module-lifecycle` to install its modules. Start still never installs.
  - New reference app `templates/tarball-app`:
    - `package.json` lists only `@bizcity/server` and `@bizcity/module-sdk`;
    - `main.mjs` is the whole bootstrap (under 30 lines);
    - `ops.mjs` runs migrate and install;
    - one module imports only the SDK.
  - Test `templates/tarball-app/test/tarball.test.mjs`, end to end on an empty Postgres database:
    - packs the current core, installs the app in a temporary folder outside the repository with `pnpm install --offline`, then runs migrate;
    - a production start before install is refused;
    - after install, the module action answers 200;
    - installing again reports unchanged;
    - it also checks that no core code is copied into the app.
  - Known gap (L-182, open): a bad core configuration (for example a short `JWT_SECRET` in production) prints an `EnvError` stack instead of one `UAR_CONFIG_MISSING` line, because `@bizcity/module-sdk` loads the core configuration on import.

### Fixed (S004-W2-7 — test chung của đợt C; lane R)
- 2026-12-06 — <!-- [2026-12-06 04:20 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 --> `packages/platform/test/migrate.test.mjs`: test "CSDL cũ + runMigrations() không tham số" (thêm ở beta.6) đỏ trên Postgres thật vì chỉ khai `isApplied`. Hook này chỉ được `pendingMigrations` dùng; `runMigrations` ghi nhận tệp gốc qua `beforeApply`, như `ketoanLegacyHooks` vẫn làm. Test nay khai cả hai. Mã lõi không đổi. Gói tgz của beta.6 không chứa test nên không bị ảnh hưởng.

### Added (UAR-AT-10 — API surface snapshot and release gate; lane R)
- 2026-12-07 — <!-- [2026-12-07 08:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-10 --> `tools/api-surface.mjs` measures which `@bizcity/*` subpaths the real consumers import (open-ketoan `dev` and open-cake `main`, static and dynamic imports, scanned from git without touching those repos, comments ignored), adds the runner and SDK entry points, and snapshots every export of those subpaths from the built `.d.ts` files into `docs/scoreboard/api-surface.json` (declaration text hashed, so the result does not depend on which other files are loaded). `--check` reports breaking changes (removed subpath or export, changed kind or signature, removed or retyped member, optional → required, new required member or parameter) separately from additions, and exits 1 on a break. `tools/dong-goi.mjs` now runs it before packing and stops on a break unless `--cho-phep-pha-api "<reason>"` is given. Against the v0.8.0-beta.5 release it reports one break (`@bizcity/server` `UarCode` gained a code) and 56 additions.
### Security (UAR-AT-05 — module code must stay inside what is hashed; lane R)
- 2026-12-07 — <!-- [2026-12-07 10:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-05 L-181 --> **Fixed (L-181):** `hashModuleDir` hashes regular files only, so a symlink or Windows junction inside a module folder that points outside it (for example `lib` → another folder, or `index.mjs` → a file elsewhere) was not covered by the install hash or by `bizcity.lock.json`. Adding such a link after install, or changing the code it points to, left the hash unchanged, and production loaded the module. New `moduleDirEscapes(dir, root?)` in `@bizcity/platform/core/module-registry` lists links that leave the module folder, broken links and, when an artifact root is given, a module folder that resolves outside that root.
  - `@bizcity/server`: in production a module with an escape is refused (`UAR_MODULE_ESCAPE` in the details of `UAR_MODULE_NOT_INSTALLED`); in dev it loads with a warning in `status().modules`. New option `root` (default `OPENSILK_ROOT`): module code and migration folders must resolve inside it. Without a root, only escaping links are checked.
  - `installModules` no longer records a hash for a folder with an escape; the dev drop-in loader skips such a module at `load()` (install already refused links).
  - The hash itself is unchanged, so running installations see no hash drift. **Upgrade note:** a production app whose module folders contain links to outside code will stop at start: copy the files into the module folder.
  - Tests: `packages/platform/test/at05-load-policy.test.mjs`, `packages/server/test/at05-load-policy.test.mjs` (real Postgres, production and dev boots).


## [0.8.0-beta.6] — 2026-12-06
<!-- [2026-12-06 03:27 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — PHÁT HÀNH 0.8.0-beta.6 — lane R; PHASE-004 · 50 đợt C: hai tệp *-ketoan-legacy rời lõi -->

> **Bản thử (pre-release) — có phá vỡ cho app còn import hai tệp chuyển tiếp của kế toán.** open-ketoan đã giữ bản sao (open-ketoan #960) nên không bị ảnh hưởng. Gồm mọi thay đổi đã vào `main` sau beta.5 (các mục dưới, lane R / T / I).
>
> **Đã xoá (đợt C, S004-W2-7):**
> - `@bizcity/platform/core/authz-ketoan-legacy` (`ketoanAuthzPreset`: vai / quyền / phạm vi khoá kế toán) và `@bizcity/platform/db/migrate-ketoan-legacy` (`ketoanLegacyHooks`, `CORE_COVERED_BY_KETOAN`). App kế toán tự giữ và khai qua `registerRoles` / `registerModulePermissions` / `registerApiScopes` và `registerMigrationDefaults({ hooks })`.
> - Test riêng kế toán (bảng vai cũ, hook gộp gốc / đổi tên, quyết định cho từng migration lõi, 0012 sau `event_deliveries`) chuyển sang open-ketoan. Lõi giữ một test chung cho đường `runMigrations()` không tham số với đủ bốn loại hook.
> - `tools/kiem-luoc-do.mjs --hooks ketoan` nạp hook từ cây app (`<app>/packages/ketoan-legacy/dist/migrate-hooks.js` hoặc `--hooks-module <tệp>`).
>
> **Sổ nợ ranh giới:** 27 → **3** (R-VAI 22 → 0, R-TEP 2 → 0). Còn R-SO 3: ba hàm `registerLedger*` no-op — xoá ở 0.8.0-beta.7 khi open-ketoan bỏ lời gọi ở `app.ts` (dòng PHASE-045 B3a/B3b).

### Added (FL-03b — ledger lookup attached to the sample doctor; lane I)
- 2026-12-06 — <!-- [2026-12-06 07:30 PM Johnny Chu - Chu Hoàng Anh] FL-03b --> `node tools/kiem-loi-da-gap.mjs --thao-tac <start|migrate.apply|module.upgrade|action.write>` + map `docs/trust/fl-nang-luc.json`: operation → queries → usable / stale / reference_only cases and a gate (`risk_sensitive`, `blocked`, `waivable:false`). New `ledger` check in `examples/personal-assets/doctor.mjs`: ledger unreadable ⇒ **warn** (degraded, NOT a pass); risky operation with blocking evidence ⇒ **fail**, cannot be waived; no match ⇒ pass but says "not proof of safety". No remote fetch; `/ready` and `server.start()` untouched (ADR-0012). Not done: lane R must lift the check into generic `bizcity doctor` (LANES §6 request). Evidence is LOCAL (Actions billing lock); red controls run for 5 mutations.

### Fixed (FL-03 — L-181; lane I)
- 2026-12-06 — <!-- [2026-12-06 07:30 PM Johnny Chu - Chu Hoàng Anh] FL-03b --> L-181: the text cleaner in `kiem-loi-da-gap.mjs` (shipped in #400) used `/s+/g` instead of `/\s+/g` plus a stray NUL byte, turning every letter "s" in summaries into a space. Fixed with a test (red when the bug is reintroduced); `resolverFor` now resolves full test paths exactly and basenames to all duplicates (false blockers for L-142/L-143 removed).

### Added (UAR-AT-15 — soft module uninstall, Q-UAR-7; lane R)
- 2026-12-07 — <!-- [2026-12-07 04:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 L-180 --> `uninstallModules(mods, keys, { by })` in `core/module-lifecycle`: an install-time operation (like `installModules`, not run at start) that sets `module_registry.status = 'disabled'`. It never drops the module's schema, tables, roles or data, and there is no purge operation. It refuses while another installed module requires the module (`UAR_MODULE_BLOCKED`, unless both are uninstalled in the same call), runs the new optional `onUninstall` hook before recording (a failing hook leaves the registry unchanged so a retry runs it again), treats a second uninstall as `unchanged`, and reports how many tenants still had the module enabled. `installModules` gains a `reinstall` step for an uninstalled row: it runs `onInstall` again and returns to `active`, and the old data is still there.

### Fixed (UAR-AT-15 — runner ignored registry status for modules without `dir`; L-180; lane R)
- 2026-12-07 — <!-- [2026-12-07 04:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 L-180 --> `@bizcity/server` now checks `module_registry.status` for every module. Before, a module without `dir` loaded even when its status was not `active`, and in production a module with `dir` in that state stopped the start. An uninstalled module is now reported as `uninstalled` and skipped, and production still starts.

### Fixed (UAR-AT-09 — surfaces listed modules that the runner did not load; L-179; lane R)
- 2026-12-07 — <!-- [2026-12-07 01:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-09 L-179 --> When `@bizcity/server` skips a module (not installed, or code changed since install in dev), the core now treats it as disabled for every tenant: `core.meta.entities`, `core.meta.screens`, `core.meta.menu`, `core.search` and the registry snapshot no longer list its entities and screens. Before, the UI got screens whose API returned 404, and `core.search` failed with 500 for every user because it queried the missing table. `core.meta.entities` also hides entities of a module disabled for the tenant, like screens and menu already did. New `markModulesUnloaded()` / `unloadedModules()` in `core/module-registry`.

### Added (UIF-OS-4g — UIF-AT14 perf measurement; lane T)
- 2026-12-06 — `packages/platform/test/item-perf.test.mjs` + `kiem-uif` UIF-C16.perf: real PostgreSQL, published load 30 chains × 7 steps = 210 calls of `recordItemSteps`. Asserts no N+1 (7-step batch = 27 queries vs 10 for one step), latency does not grow with table size, the four trace/read queries have a usable index (EXPLAIN with seqscan off), and 0 new tables. Measured on a dev machine: p50 ~480 ms, p95 ~560 ms — that is a Windows+Docker artifact (~50 ms per write statement; a bare `pg` insert is ~6 ms), so absolute numbers are a marker of the machine, not an SLA (bound 2000 ms). UIF-C15 now covers AT14; AT09 and AT13 remain unproven in the core.
### Added (FL-02 — red/green control; lane I)
- 2026-12-06 — <!-- [2026-12-06 04:10 PM Johnny Chu - Chu Hoàng Anh] FL-02 --> `docs/trust/fl-doi-chung.json` + `controlProof`: `red-green` only when re-introducing the bug turns the declared test RED on the right case and the fix turns it GREEN, and the test file's sha256 is unchanged (`stale` otherwise, `none` without data). First control: L-82 (idempotency key shared across actors) — bug re-introduced at `actions.ts:526` ⇒ 6/7 pass, only "khoá idempotency theo người gọi" red; restored ⇒ 7/7 green. 2 new tests.

### Added (FL-02 — receipts from existing Trust evidence; lane I)
- 2026-12-06 — <!-- [2026-12-06 03:30 PM Johnny Chu - Chu Hoàng Anh] FL-02 --> `tools/kiem-loi-da-gap.mjs --json` derives run receipts from the existing `docs/trust/trust-evidence.json` (no new store): PASS needs exit 0, ≥ 1 case, all cases pass; dirty tree, a test file changed since the measurement (`stale`, sha256) or any declared test without a receipt ⇒ not `verified`. New `controlProof: 'none'` — `verified` means "test green at the recorded commit", not yet proof it catches the bug (no red-on-buggy-version control). 3 new tests.

### Added (FL-01/02 — Failure Ledger index; lane I)
- 2026-12-06 — <!-- [2026-12-06 02:45 PM Johnny Chu - Chu Hoàng Anh] FL-01 --> `tools/kiem-loi-da-gap.mjs`: records gain `failureId` (`open-silk:L-xxx`) + `aliases`, `legacyLifecycle` (unchanged heuristic), `rootCauseStatus` (never auto-`confirmed`), `testRefs` (full path; `missing` / `ambiguous` are not evidence), `missingTests`, and `learningState` — `verified` only with a run receipt (`--bien-nhan <json>`: failureId, full path, commit, runId, result PASS); otherwise `candidate`. `--json` keeps stdout pure JSON (errors → stderr). 6 new tests (FL-AT01…04, G11). No ledger rows changed; `lifecycle` field kept for existing consumers.

### Added (UIF-OS-4f — AT coverage matrix; lane T)
- 2026-12-06 — `kiem-uif` UIF-C15.coverage: maps UIF-AT01…AT16 to the core check that proves each (13), and states plainly the three the core does not prove (AT09 money lives in the app per UIF-R07; AT13 upgrade/restore and AT14 load numbers have no evidence yet). Goes red if a proving check disappears or fails.

### Added (UIF-OS-4e — AT06 value split recipe; lane T)
- 2026-12-06 — <!-- [2026-12-06 01:33 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4e --> Guide sample 4 (`docs/guides/ITEM-LIFECYCLE.md`, test in `item-guide.test.mjs`, `UIF-C10` now 4 tests): one purchase line → N unit cards, **value** split with the single existing `allocate` (R-MONEY-3: largest remainder, the remainder goes to the earlier cards; never a hand-written "last card takes the rest"). The core keeps no money (UIF-R07) and needs no new function: the gate side of AT06 (one document, many units, resend, batch split) was already covered on real PostgreSQL. Found while checking a proposed core helper; no code added to the core.
### Added (UIF-OS-2c — wire the app gate; lane T)
- 2026-12-06 — `pnpm run kiem-uif-ung-dung -- --app <thư mục>`; template `item-business-app` ships `ci/uif-gate.yml` (copy to `.github/workflows/`) so a new app fails CI on a UIF rule break. Digest rewritten.

### Fixed (UAR-AT-14 — a disabled module was still reachable through core paths; L-177, L-178; lane R)
- 2026-12-06 — <!-- [2026-12-06 10:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-177 --> When a module is disabled for a tenant, these core paths now block it too (`MODULE_DISABLED`) or hide its rows. Before, only the module's own actions were blocked:
  - `ctx.port(KEY)` for a port named `<module>.…`, called from another module's action.
  - `core.search`: sources of the disabled module are skipped.
  - Shared lists that declare `scope.modules` (such as `core.document.list` and its export) hide rows of the disabled module.
  - `core.document.detail`, `core.document.transition` and `core.document.note` check the module of the `docRef`.
  - The data is kept; enabling the module again shows everything as before.
- <!-- [2026-12-06 10:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-178 --> `core.search` now runs each source inside the list's `runAs`, like the list action. Before, a module entity with a search column in its own schema (`storage.module`) made every search fail with "permission denied for schema mod_<key>".
- Test `packages/platform/test/module-disable-matrix.test.mjs`. Removing any of the four new checks fails it.

### Fixed (UAR-AT-08 — a port provided twice by different providers was replaced silently; L-176; lane R)
- 2026-12-06 — <!-- [2026-12-06 08:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 L-176 --> `providePort(key, make, { replaces })` (`@bizcity/platform/core/ports`): providing the same port again with a different provider still replaces it, but is now recorded in `portOverrides()` and logs a warning unless `replaces` gives a reason. Providing the same provider again (same function or same source, as when an app is built several times in tests) stays silent. This follows the existing rule of `registerDiagnostics`.
- `checkRegistry()` (`core/registry-index`) now reports `UAR_REGISTRY_COLLISION` for a port or a diagnostic check replaced without `replaces`.
- `@bizcity/server` runs `checkRegistry()` after `extend` (step 7): in `production` a collision stops `createServer` with `UAR_REGISTRY_COLLISION` and closes the database pool; in `dev` readiness shows `registry: warn`. Readiness has the `registry` key only when there is a finding.
- Test `packages/server/test/at08-collision.test.mjs`: 13 core registries reject a different object under the same key and accept the same object again; real child processes cover ports, diagnostic checks and duplicate HTTP routes. Without the fix, 2 cases fail.


### Fixed (UIF-CANON-3 — gate `kiem-uif-ung-dung` found by first use on open-ketoan; lane T)
- 2026-12-06 — <!-- [2026-12-06 11:26 AM Johnny Chu - Chu Hoàng Anh] UIF-CANON-3 --> `--ghi` refused to create the FIRST debt ledger (every count looked like growth); the first write now records the current measure, only later writes compare. AC-3 no longer counts `migrations/` files (one-time backfills are history, not a running write path); AC-2 still scans them.
### Tests (UAR-AT-16 — two tenants and two sites in parallel do not mix; lane R)
- 2026-12-06 — <!-- [2026-12-06 07:20 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-16 --> `packages/server/test/at16-isolation.test.mjs` with the `fixtures/at16-server.mjs` child process: a real `@bizcity/server`, real HTTP, and a runtime role that cannot bypass RLS. The test route reads without a `tenant_id` filter on purpose.
  - Two tenants: 400 interleaved requests, 40 at a time, on a 10-connection pool. Every response sees only its own tenant, inside and outside a transaction. Writing to the other tenant is refused by RLS; writing to its own tenant works.
  - Two sites (`SITE_MODE=multi`, two databases, the same tenant id) resolved by host name: every response sees only its own database. An unknown host gets 404.
  - Background work: 60 interleaved events of two tenants; a subscriber that reads without a filter sees only the tenant of its event.
- Mutations, each on the built core and then restored: not resetting `bizcity.tenant_id` when a connection changes tenant (318/400 responses mixed), giving site B the pool of site A (150/300 mixed), dropping the tenant from the event delivery context. Each one fails its case.

### Added (UIF-OS-7 — Item Journey screen, custom-field list screen, registry kinds; lane T by owner order)
- 2026-12-06 — <!-- [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 --> `@bizcity/web-shell`: `ItemJourneyScreen` (read-only; coverage always shown, `docs-only` draws no timeline, `partial` only when the server says so, unknown steps / broken state chains flagged in words, filters + selection in the URL) and `ItemFieldsTable` (per-type custom fields: table, .xlsx export, bulk import = read CSV / Excel paste → dry run → per-row errors → write). Pure models `journey-model`, `item-fields-model`. Tests: 12 + 5 (HTTP, real PostgreSQL) + 6; code-breaking mutations turn them red. Not yet: a browser screenshot of the real screens, shortcut keys, role arrows in the chain drawer, lifecycle diagram.
- 2026-12-06 — <!-- [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 --> Registry facade (`core.meta.registry`) gains kinds `item-type` and `item-event` (key, owner module, version only — no fields, no capabilities). Touches lane R file `registry-index.ts` at the owner's request; noted in LANES.

### Added (UIF-CANON-1/2 — canon + mold + gate for business code written on UIF; lane T)
- 2026-12-06 — <!-- [2026-12-06 10:57 AM Johnny Chu - Chu Hoàng Anh] UIF-CANON-1 --> Owner decision: business code written from now on (accounting first) uses UIF from the core. Canon = standard `bizcity_item_lifecycle@1` 1.3.0 §2c, R-STD-UIF-17…22 (bizcity-platform). Gate `tools/kiem-uif-ung-dung.mjs --app <dir> [--strict|--ghi]`: static checks AC-1 declaration (+ `item-lifecycle-check --strict` when open-platform is present, else SKIP) · AC-2 no per-type tables · AC-3 no direct state/holder UPDATE outside `recordItemSteps` · AC-4 no money keys in the declaration · AC-5 golden-path test exists · AC-6 step event registered · AC-7 no copy of core runtime. Debt ledger `bizcity.uif-no.json` per rule and file: an existing app may owe, the count only goes down, a new file that breaks a rule fails; new code runs `--strict`. Self-test on 8 prepared apps (1 clean, 7 broken, each caught by exactly its rule). It is a pattern check, not proof the business is right — proof is the golden-path test on PostgreSQL.
- 2026-12-06 — <!-- [2026-12-06 10:57 AM Johnny Chu - Chu Hoàng Anh] UIF-CANON-2 --> Template `templates/item-business-app` (`bizcity_template@1`): `item-lifecycle-app` + `AGENTS.md` (seven rules for people and AI agents) + `posting.mjs` (subscriber of `<module>.item.stepped` where the app posts to its own book; money from the app's source document, never from the core; rejects money keys; idempotent by event id) + `bizcity.uif-no.json` + `test/gate.test.mjs` (runs the gate on itself). `kiem-uif` gains UIF-C13 (gate self-test + template strict) and UIF-C14 (template golden paths on real PostgreSQL).

### Added (UIF-OS-5b — custom-field list, export, bulk import; lane T)
- 2026-12-06 — <!-- [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5b --> Three `catalog.item` actions over per-type custom fields: `fields.table` (GET, `ai: read`: one type's items + field columns, keyset paging ≤ 200), `fields.export` (GET, .xlsx, ≤ 2000 rows, reusable as the import file) and `fields.import` (POST, `ai: propose`: up to 500 rows matched by item code, dry-run by default, all-or-nothing, per-row errors `ITEM_NOT_FOUND` / `TYPE_MISMATCH` / `ITEM_RETIRED` / `DUPLICATE_CODE` / `FIELD_*`; blank cell = skipped, clearing stays explicit). One validation + write rule shared with `fields.set` (no second rule). No money, no new table. Test: 6 on real PostgreSQL (+2); two code-breaking mutations (write despite errors; drop tenant filter) turn it red.

### Fixed (UAR-AT-17 — `/ready` role check misses schema rights and a privileged login role; L-175; lane R)
- 2026-12-06 — <!-- [2026-12-06 05:50 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-17 L-175 --> `checks.role` in `@bizcity/server` readiness now also reports:
  - `warn: UAR_ROLE_DDL` when the runtime role can change the schema: it owns a table, view or sequence, has `CREATE` on a schema, or has `CREATEDB` (all profiles).
  - `warn: UAR_ROLE_PRIVILEGED login role …` in `production` when the login role is superuser / BYPASSRLS / CREATEROLE and `DB_SET_ROLE` only switches down from it: `RESET ROLE` gets the privileged role back. Not reported in `dev`, where `freshDb` uses this setup on purpose.
  - Both are warnings, so existing apps that run as the table owner still deploy. The superuser / BYPASSRLS / CREATEROLE check on the runtime role is unchanged (`fail` in `production`).
- Test `packages/server/test/at17-db-roles.test.mjs`: 8 cases, one child process per role setup on a real Postgres. Each result is checked against a real action on the runtime connection (a clean role gets 42501 on CREATE / DROP / ALTER and sees no rows of another tenant; a role with the right can really do it). Without the fix, 4 cases fail.
### Changed (UIF-OS-5/6 follow-up — golden 1.2.0; lane T)
- 2026-12-06 — <!-- [2026-12-06 10:10 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5/6 --> Golden profiles synced to open-platform standard 1.2.0 (`uif-sync-golden`); `item-lifecycle-app` template declares `golden_version` 1.2.0 (digest rewritten). `kiem-uif` 12/12 on real PostgreSQL, 0 SKIP.

### Tests (UAR-AT-07 — fault injection at each start-up step of `@bizcity/server`; lane R)
- 2026-12-06 — <!-- [2026-12-06 04:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-07 --> `packages/server/test/at07-boot.test.mjs` and the `fixtures/at07-boot.mjs` child process. Each scenario runs in its own process that never calls `process.exit`, so it can only end once nothing keeps the event loop alive.
  - A failure at config, module plan, not-installed module, lock drift, registry drift, assembly (duplicate action id) or `extend` gives the right error code; the process exits on its own and the core pool has 0 connections.
  - A listen failure (busy port) gives `START_FAILED`, then `close()` gives `STOPPED`.
  - Two restarts with an installed module do not re-run its install hook and add no migration rows.
- Mutation: removing `closeDb()` on `extend` failure fails the test. It is caught by the "pool has 0 connections" check, not by "exits on its own": `pg` closes idle clients after 10 s, so the process still ends.

### Added (UIF-OS-5 — per-type custom fields; lane T)
- 2026-12-06 — <!-- [2026-12-06 01:40 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5 --> An item type may declare `fields` (≤ 20; kinds `text` `number` `date` `bool` `enum`; **no money, no relation** — UIF-R07 / SC-ENT-5). Child types inherit and may add, never retype a parent field; a new version may only add fields (stored values must not be orphaned). Values live in the existing `entity_field_values` (`type.<name>`), **no new table, no migration**. `catalog.item.fields` (GET, MCP + assistant read) returns label / kind / required / value per field plus `missing_required`, read by the item's **pinned** type version (a type not loaded ⇒ `TYPE_NOT_LOADED`, never an empty list); `catalog.item.fields.set` (PUT, MCP) validates against the pinned type (unknown field, wrong kind, out-of-enum, impossible date, over-long text, malformed decimal), `null` clears except required fields, retired items are read-only. `number` is an exact decimal string, never a float. 4 PostgreSQL tests; three mutations (drop required guard, drop version pin, drop tenant filter) each turn a test red; `kiem-uif` **UIF-C11**. Not yet: list columns from custom fields, import/export of them, the type-definition standard (`fields` in the app file — bizcity-platform 1.2.0).

### Added (UIF-OS-6 — `item-lifecycle-app` template; lane T)
- 2026-12-06 — <!-- [2026-12-06 01:45 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6 --> `templates/item-lifecycle-app` (`bizcity_template@1`, digest written with `tools/opensilk-template.mjs`, which is lane I's tool and was **not** changed): the six golden lifecycles declared as **data** in `bizcity.item-lifecycle.json` (one type per profile, 0 code, 0 DDL), `item-types.mjs` (`loadItemTypes()`: parents first, then registers the `<module>.item.stepped` event), `step.mjs` (write-action template: gate first, the app's table after), README. Acceptance `test/golden-path.test.mjs` on real PostgreSQL: UIF-AT01 (declaration has no SQL; loading six types creates no table), each profile walks its full golden path through `recordItemSteps` with every step linked to the previous document, and negative cases (skipping a state, missing previous document, type not loaded). 8/8; an app created from the template into a folder **outside** the checkout (`OPENSILK_CORE`) also passes 8/8; the declaration passes `item-lifecycle-check --app --strict` once the app name is rendered. `kiem-uif` **UIF-C12**. Not yet: a server / screens in the template (library skeleton only), try-out on a real app (open-ketoan, UIF-KT-1).

## [0.8.0-beta.5] — 2026-12-06
<!-- [2026-12-06 01:30 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.5 — lane R; PHASE-004 · 50 §2 đợt B: XOÁ bí danh ctx.ledger và kiểu sổ khỏi @bizcity/contracts. Điều kiện: open-ketoan đã chuyển module sang ctx.port(LEDGER) (open-ketoan #937) và đưa kiểu sổ về @ketoan/ledger-port (bước 3a). -->

> **Bản thử (pre-release) — có phá vỡ cho app còn dùng `ctx.ledger`.** open-ketoan dùng cổng riêng `ctx.port(LEDGER)` (`@ketoan/ledger-port`) nên không bị ảnh hưởng. Nâng từ beta.3: không migration, không đổi phụ thuộc.
>
> **Đã xoá (đợt B, S004-W2-8):**
> - `ctx.ledger.{query, submit, cancel, get, allocateDebt}` của `ActionContext` và cầu nối sang cổng tên `ledger`. App tự cấp cổng bằng `providePort(definePort(<tên>), …)` và module gọi `ctx.port(KHOÁ)`.
> - kiểu `LedgerQuery`, `LedgerQueryRow`, `LedgerQueryGroup`, `ledgerQuerySchema` (`@bizcity/contracts`) và `IngestResult`: app kế toán giữ riêng.
> - kiểu `LedgerReader`, `LedgerSubmitter`, `LedgerCancelGate`, `LedgerDocStatus`.
>
> **Còn một bản nữa:** `registerLedgerReader / Submitter / CancelGate` nay là **no-op** (@deprecated) để app còn gọi chúng lúc khởi động lên được beta.5 mà chưa sửa — xoá hẳn ở 0.8.0-beta.6.
> Chữ ký của ba hàm no-op nhận hàm / đối tượng có tham số kiểu bất kỳ (`(...args: any[]) => unknown`) để mã cũ không báo `implicit any`; có test kiểu `packages/platform/test/types/ledger-noop.ts`.
>
> **Còn lại tới đợt C:** `core/authz-ketoan-legacy.ts`, `db/migrate-ketoan-legacy.ts` (vai / quyền kế toán, hook migration).

### Đổi (S004-W2-8 — đợt B xoá; lane R)
- 2026-12-06 — <!-- [2026-12-06 01:30 AM Johnny Chu - Chu Hoàng Anh] S004-W2-8 --> Sổ nợ ranh giới `docs/scoreboard/ranh-gioi.json`: R-SO **19 → 3** (ba hàm no-op), tổng 43 → 27; còn R-VAI 22, R-TEP 2. Test `ports.test.mjs`: phép thử cầu nối `ctx.ledger` đổi thành "ctx.ledger không còn, cổng `ledger` của app chạy qua `ctx.port`, `registerLedger*` là no-op".

## [0.8.0-beta.4] — 2026-12-06

<!-- [2026-12-06 01:01 AM Johnny Chu - Chu Hoàng Anh] S004 / UAR R2 — phát hành 0.8.0-beta.4 (chủ duyệt 2026-12-06) -->
**Bản thử (pre-release), `@bizcity/server` nhãn experimental (Q-UAR-4).** Chủ dự án duyệt phát hành 2026-12-06 để open-ketoan (UAR-05B, PHASE-045 B3b) dùng được `readinessChecks` / `moduleActions: false` (V1 / V2) từ gói phát hành thay vì bản dựng tại chỗ. Các mục dưới đây (từ UAR-02b tới UAR-AT-19) là thay đổi kể từ 0.8.0-beta.3. **Chưa** bỏ `ctx.ledger` (đợt B của open-ketoan; dời sang bản sau). Cổng R2 (UAR-AT-08…25) chưa đủ hết — trạng thái từng ca ở `docs/uar/50-NGHIEM-THU.md`.

### Fixed (UAR-AT-19 — concurrent migrate jobs on an empty database; L-172; lane R)
- 2026-12-06 — <!-- [2026-12-06 12:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-19 L-172 --> `runMigrations` (`@bizcity/platform/db/migrate`) now takes `pg_advisory_lock(727001)` **before** it creates or alters `schema_migrations`. Before, `CREATE TABLE IF NOT EXISTS` and three `ALTER … ADD COLUMN IF NOT EXISTS` ran outside the lock. With two jobs on an empty database (a first deploy where two instances run the migrate job), one job failed with "duplicate key value violates unique constraint pg_type_typname_nsp_index". `IF NOT EXISTS` does not protect against concurrent creation.
- New test `packages/server/test/at19-migrate.test.mjs` runs real child processes, each a migrate job:
  - Three jobs at once on a database that already has the core: each file is applied once.
  - Three jobs at once on an **empty** database: before the fix this case failed 3 times out of 3.
  - A job killed in the middle of a file: the file is not recorded, and a job started right away waits, then applies the file exactly once. Removing the lock makes case 1 fail.
- 2026-12-06 — <!-- [2026-12-06 01:50 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-19 L-173 --> **Also fixed (L-173):** PostgreSQL does not notice a dead client while a statement is still running (`client_connection_check_interval` is 0 by default), so a crashed migrate job kept the lock until its statement ended (about 30 s in the test). `runMigrations` now sets `client_connection_check_interval = '2s'` on its own session; it is ignored on PostgreSQL < 14 or where unsupported. The re-run job now finishes in about 3 s; without the setting the test fails at 29.7 s.
### Added (UIF-OS-4d — dev guide, runnable examples, step-event registry; lane T)
- 2026-12-06 — <!-- [2026-12-06 01:24 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4d --> `docs/guides/ITEM-LIFECYCLE.md` (four steps, the write-action template, three samples, error table, optional ports) with the three samples running for real on PostgreSQL (`item-guide.test.mjs`, `kiem-uif` **UIF-C10**: goods with a customer-return reversal, tool with serial + holder, quantity conservation). `@bizcity/platform/core/item-events`: `registerItemStepEvent(module)` / `listItemStepEventTypes()` — Q-UIF-10 = C, so shared receivers (reconciliation, Trust) can subscribe to the exact `<module>.item.stepped` strings; in-process, no table; module name is validated. 3 pure tests. `kiem-uif` 10 PASS · 0 FAIL · 0 SKIP. This closes UIF-OS-4; the screen is lane I (handoff in LANES.md).

### Tests (HOTFIX-TEST — flaky throttle test; L-174; lane R for lane T)
- 2026-12-06 — <!-- [2026-12-06 02:15 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST L-174 --> `packages/platform/test/auth-token-actions.test.mjs`, case "bộ hãm forgot.email". It compared the full error body for a known and an unknown email, including `retryAfter`, which counts the seconds left in the window. Two calls a few milliseconds apart can fall into different seconds (seen 2026-12-06: 256 vs 257). The case now compares the bodies without `retryAfter` and allows `retryAfter` to differ by at most one second. Its intent is unchanged: a known and an unknown email get the same answer.

### Changed (UIF-OS-4c3 — golden profiles synced to 1.1.0; lane T)
- 2026-12-06 — <!-- [2026-12-06 01:40 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c3 --> `item-lifecycle-golden.ts` regenerated from bizcity-platform `golden-profiles.json` 1.1.0 (`tools/uif-sync-golden.mjs`): every profile now carries `state_labels` (vi/en) for all states; `UifProfile` type gains `state_labels`. `kiem-uif` 9 PASS · 0 FAIL · 0 SKIP (C1 golden match now proven against the 1.1.0 source, C8 12/12, C9 8/8).

### Added (UIF-OS-4c2 — journey fields `actor`, `stateVerified`, `partial`; lane T)
- 2026-12-06 — <!-- [2026-12-06 01:00 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c2 --> Owner-approved Q-UIF-15/16. `ITEM_JOURNEY` entries may carry optional `actor` (app user code, not a name/contact) and `stateVerified` (passed the ITEM_STATE gate or not); the result may carry `partial` that the port reports when it filtered by `branchScope`. The core passes `partial` through and never infers it. Still `.strict()` (no money). 1 new PostgreSQL test (8/8), mutation "infer partial from branchScope" turns it red. Additive and optional, so existing ports keep working.
### Fixed (HOTFIX-TEST — the root `pnpm test` chain; L-171)
- 2026-12-06 — <!-- [2026-12-06 09:55 AM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST L-171 --> The step `node tools/kiem-uif.mjs --json >/dev/null` (added in `2be1f10`) broke `pnpm test` in two ways:
  - On Windows, pnpm runs scripts with `cmd.exe`, which has no `/dev/null` ("The system cannot find the path specified.").
  - On a clean clone, and on CI, which runs only `pnpm install` then `pnpm test`, it ran **before** `pnpm run build`, so it could not load `dist` and exited with 2.
- The step now runs right after `pnpm run build`, without the redirect: its exit code is what matters.
- New test `packages/platform/test/chuoi-test.test.mjs`: no step may use `/dev/null`, and any tool that imports from `dist` must run after the build. It is a pure check with negative cases, plus a check of the repo's real chain.

### Tests (UAR-AT-25, sync inbox part — UAR-AT-25 is now VERIFIED; lane R)
- 2026-12-06 — <!-- [2026-12-06 09:10 AM Johnny Chu - Chu Hoàng Anh] UAR AT-25 sổ nhận --> `packages/server/test/at25-inbox.test.mjs` and the `fixtures/at25-inbox-worker.mjs` child process. Packages enter the inbox through the real signed receive point (`receiveDelivery`).
  - Two processes run the inbox loop on 30 packages: each package has exactly one effect and all 30 end `processed` (measured contention: 15 / 15).
  - A process killed (SIGKILL) inside a handler: the uncommitted effect is rolled back, the package stays pending, no attempt is counted, and another instance processes it exactly once.
  - Checked by mutation: dropping `FOR UPDATE SKIP LOCKED` in `sync-inbox` fails case 1, and writing outside `ctx.tx` fails cases 2 and 3.
- With the outbox part (#358), UAR-AT-25 moves to VERIFIED in docs/uar/50. Remaining limits, written there: graceful shutdown is measured on the outbox only, the order inside `close()` is not proven separately, and effects outside the database stay at-least-once.

### Added (UAR-05B V1 / V2 — app readiness checks and opt-out of core module actions in `@bizcity/server`; lane R)
- 2026-12-06 — <!-- [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V1 / V2 --> `createServer({ readinessChecks })`: the app adds its own checks to the core readiness (`checks['app:<name>']`, level `fail` or `warn`, timeout, `UAR_READINESS_INVALID` on a bad declaration). `createServer({ moduleActions: false })`: the runner does not mount `core.module.list / enable / disable` when the app keeps its own. Both found by running open-ketoan through the runner (open-ketoan PHASE-045 B3: duplicate `/api/v1/system/health` route, duplicate `core.module.enable` action). Test: `packages/server/test/server-app-hooks.test.mjs` (3 cases).

### Thêm (DT-UI-5 — biên nhận thiết lập, mockup t05; lane I / T)
- 2026-12-06 — <!-- [2026-12-06 12:15 AM Johnny Chu - Chu Hoàng Anh] DT-UI-5 --> **Lõi.** Action chỉ đọc `core.setup.receipt` (`@bizcity/platform/core/setup-receipt`, `SETUP_ACTIONS`, `registerSetupSources`): app khai nơi đọc `approval.json`, `modules.lock.json`, `bizcity.template.lock.json`; lõi chuẩn hoá và chỉ trả trường an toàn (lần duyệt gần nhất, thành phần đã khoá, khuôn nguồn). KHÔNG trả nội dung đặc tả đã duyệt, đường dẫn, tham số khuôn; không có tệp duyệt ⇒ "chưa có lần duyệt nào" (không tự sinh); nguồn lỗi / sai khuôn ⇒ `unavailable`, không chép lỗi. `ai: read`, `mcp: true`. **web-shell.** `SetupReceiptDrawer` + `setupReceiptView`: thành phần, khuôn, lần duyệt, phạm vi kế toán, điều kiện trước khi dùng thật; "đã ghi" không bao giờ thành "đã kiểm chứng", test nghiệm thu và diễn tập khôi phục hiện "chưa có nguồn đo". `TrustPanel` / `TrustCenter` nhận `onOpenSetup` (liên kết "Xem biên nhận thiết lập"). **personal-assets.** nối action và mở bằng `?setup=1`. Hai mục bề mặt `core/setup-receipt#SETUP_ACTIONS`, `#registerSetupSources` thêm tay. Test: `setup-receipt.test.mjs` (platform 3, web-shell 4), `personal-assets.test.mjs` (+1). Ảnh thật `docs/ui/mockup-shots/that-dt5-bien-nhan-thiet-lap.png`.

### Added (UIF-OS-4c-UI — Item Journey mockup; lane T)
- 2026-12-06 — <!-- [2026-12-06 12:20 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c-UI --> `docs/ui/HANH-TRINH-ITEM.md` + `docs/ui/mockup-src/hanh-trinh-item.html` (12 frames j0–j11, screenshots in `docs/ui/mockup-shots/ij*.png`): the Item Journey screen designed part by part (anatomy, timeline, serial grouping, chain drawer, step detail, docs-only mode, filters/URL, four states, type map, branch scope, phone, symbols). Every field the API does not provide is drawn dashed "chưa có". Questions Q-UIF-14…17 await the owner. **No UI code until the mockup is approved.**

### Added (UIF-OS-4c — `core.item.journey`, item journey read; lane T)
- 2026-12-06 — <!-- [2026-12-06 01:30 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c — cập nhật theo bản đã làm --> `@bizcity/platform/core/item-journey`: read-only action `core.item.journey` (`GET /api/v1/item-journey`, `documents:read`, MCP + assistant read-only; mount with `ITEM_JOURNEY_ACTIONS`) over an **optional** app port `ITEM_JOURNEY` (Q-UIF-12 = C). It reports `coverage` honestly: `by-item`, or `docs-only` with a note when the app provides no port (entries empty — never pretends). Entries are `.strict()` (no money/price/account keys: a port returning one is treated as broken), get a `known` flag (transition belongs to the pinned type version), are sorted old→new by real instant (not string order), paginated (default 50, max 200), the caller's `branchScope` is passed to the port, and tenants are isolated. No table, no copy of the journey in the core. 7 PostgreSQL tests (end-to-end with the 4b write gate: the app writes its row after the gate, the port reads it back, `core.trace.lookup` resolves the entry's `doc_ref` to the purchase chain); seven mutations each turn a test red (one exposed a gap in the ordering test, now covered). `tools/kiem-uif.mjs` + `UIF-C9.journey` (**SKIP** without `TEST_DATABASE_URL`). Not yet: foreign-app `external`/`nextApp`, the app-file `journey` declaration (needs an open-platform standard PR), the screen, 4d.

### Added (UIF-OS-4b — `recordItemStep(s)`, the lifecycle write gate; lane T)
- 2026-12-06 — <!-- [2026-12-06 12:25 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4b --> `@bizcity/platform/core/item-record`: `recordItemSteps(ctx, steps)` / `recordItemStep` run **inside the app action's transaction, gate first, app writes after** (Q-UIF-13). It validates every step purely first (nothing written on any error), checks the previous document exists in the tenant, optionally cross-checks `fromState` through the app-provided `ITEM_STATE` port (Q-UIF-9: optional; `qtyIn` returning `null` = the app does not track that cell; lines hitting the same cell are summed; `qtyInMany` once per call; `requireState` is the business layer's switch → `STATE_PORT_MISSING`), links to the previous step with the role from the golden profile (`ctx.documents.link`, `ON CONFLICT DO NOTHING`), snapshots the document version (type + pinned version + keys), and emits **one** `<module>.item.stepped` event per document and transition with a batch-numbered `dedupeKey` (Q-UIF-11). **No new table, no new column.** Verified on real PostgreSQL with a fake `uifdemo` module through `runAction`: 12 tests (7-step fixed-asset chain + `core.trace.lookup` walking back to the purchase, idempotency replay, one document → many units, service chain, tenant/module isolation, ITEM_STATE, version pinning, dry-run and rollback after the gate, atomic batch, 450 lines → 3 events). **Measured:** a 200-item event is 29,098 bytes (~145 bytes/item), so the 200 cap stays. Six mutations of the gate each turn a test red. `tools/kiem-uif.mjs` + `UIF-C8.record` (runs that suite; **SKIP** without `TEST_DATABASE_URL`). `validateItemStep` now also returns `fromInitial`. Not yet: `ITEM_JOURNEY` (4c), developer guide + event-type registration (4d).

### Tests (UAR-AT-25 — the outbox does not lose or duplicate work when a process stops; lane R)
- 2026-12-06 — <!-- [2026-12-06 06:50 AM Johnny Chu - Chu Hoàng Anh] UAR AT-25 --> `packages/server/test/at25-outbox.test.mjs` runs **real child processes** on a real PostgreSQL. It covers three cases:
  - Two processes run the dispatcher at the same time on 30 events. Each event has exactly one effect (measured contention: 16 / 14).
  - A process is killed (SIGKILL) inside a handler. The uncommitted effect is rolled back, the delivery stays pending with its attempt count unchanged, and another instance delivers it exactly once.
  - `close()` during a running handler waits for it, then commits exactly once.
- Checked by mutation: dropping `FOR UPDATE SKIP LOCKED` fails case 1, and writing outside `ctx.tx` fails cases 2 and 3a. Not caught: `close()` without awaiting the event runtime still passes, because `pool.end()` already waits for checked-out connections. This is an equivalent mutant here, and the test proves the outcome but not the order inside `close()`.
- The scope is effects written through `ctx.tx`. Effects outside the database (HTTP, messages) remain at-least-once. The sync inbox (`sync_inbox`) is not covered yet, so UAR-AT-25 stays PARTIAL.

### Thêm (DT-UI-4 — phép kiểm nghiệp vụ của app cho Trung tâm tin cậy; lane I / T)
- 2026-12-06 — <!-- [2026-12-06 08:00 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4 --> **Lõi.** `registerTrustProbes(probes)` (`@bizcity/platform/core/trust-summary`): app đăng ký phép kiểm của mình (`{ id, label, layer, required?, source, run(ctx) }`); chạy CUỐI trong giao dịch chỉ đọc, đã giới hạn đơn vị, của `core.trust.summary`, có giới hạn 5 giây, và nhận biên nhận `trust-run:<id>` như phép kiểm của lõi. Mã sai khuôn hoặc mượn tiền tố `diag.` / `module.` bị từ chối; kết quả lạ, ném lỗi, quá giờ ⇒ `unavailable` (không bao giờ "đạt"); lỗi hệ thống không chép ra chữ trả về. **web-shell.** Lớp nghiệp vụ chỉ "Đã kiểm chứng" khi phạm vi kế toán là "không áp dụng" (chưa xác định / cần / có điều kiện ⇒ tối đa "Chưa kiểm chứng"; thất bại vẫn hiện). Thẻ số khai `evidence.check` lấy trạng thái và mã bằng chứng TỪ phép kiểm đó (`DashboardScreen` thêm `trustChecks`, `trustAt`); `trust` tự khai không thắng phép kiểm đã khai. **personal-assets.** `trust.mjs`: phép kiểm `personal.totals-reconcile` so số tài sản và tổng giá mua trên màn hình với tổng từng bản ghi (cộng số nguyên BigInt trong app, kết quả không có số tiền); app khai kế toán "không áp dụng" theo `scope.json` (chủ xác nhận). Mục bề mặt `core/trust-summary#registerTrustProbes` thêm tay. Test: `trust-summary.test.mjs` (+3), `evidence.test.mjs` (+2, 12 tổng), `personal-assets.test.mjs` (+2). Ảnh thật `docs/ui/mockup-shots/that-dt4-*.png`.

### Thêm (DT-UI-3 — ngăn bằng chứng và biên nhận của một lượt kiểm; lane I)
- 2026-12-06 — <!-- [2026-12-06 05:40 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 --> `@bizcity/web-shell/evidence-model` (hàm thuần: `parseRunRef`, `kpiStatus`, `metricEvidenceView`, `runReceiptView`) và `@bizcity/web-shell/evidence` (`EvidenceDrawer`, `RunReceiptDrawer`, `RunReceiptBody`). Nút "Xem nguồn" của thẻ số mở ngăn bằng chứng: loại số liệu, nguồn, cách tính, mã bằng chứng, phạm vi kế toán, và LIỆT KÊ vì sao chưa kiểm chứng (không mã bằng chứng, chưa khai cách tính, phạm vi kế toán chưa xác định). Thẻ số không bao giờ "Đã kiểm chứng" khi thiếu mã bằng chứng, dù app truyền trạng thái gì. Trung tâm tin cậy: phép kiểm có mã đúng khuôn `trust-run:<id>` có nút "Xem biên nhận" (đọc lại lượt đã lưu bằng `core.trust.summary { runId }`, hiện mã, thời điểm, băm, đếm theo trạng thái tính theo giờ máy chủ); mã lạ không bao giờ gửi lên máy chủ; lỗi đọc chỉ hiện câu chung, không chép thông báo của máy chủ. Đổi hành vi so với DT-UI-1: nút "Xem nguồn" của thẻ mở ngăn (liên kết `href` chuyển vào trong ngăn); `KpiEvidence` thêm `calc`, `evidenceRef`; `DashboardScreen` thêm `accounting`, `onOpenTrust`, `onOpenReceipt`, `openEvidence`. personal-assets khai cách tính cho hai thẻ số; `?evidence=<mã thẻ>` và `?receipt=<mã lượt>` mở thẳng (ảnh chụp thật). Test `packages/web-shell/test/evidence.test.mjs` 10/10. Ảnh thật `docs/ui/mockup-shots/that-dt3-*.png`.

### Added (UIF-OS-4a — one lifecycle step: pure validation; lane T)
- 2026-12-05 — <!-- [2026-12-05 11:05 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4a --> Slice 4a of `docs/phases/PHASE-005-*/32-UIF-LIFECYCLE-RUNTIME.md` (owner decisions Q-UIF-9…13 recorded in §15). `@bizcity/contracts` `item-step.ts`: strict `itemStepInputSchema` (no money / account fields, UIF-R07), exact decimal `qtyCmp` / `qtyAdd` / `assertQtyConserved` (BigInt: 0.1 + 0.2 = 0.3; one line → N units conserved), `splitItemStepBatches` (one event per document, ≤ 200 items — size **not yet measured**), `itemStepDedupeKey`. `@bizcity/platform` `core/item-step.ts`: `validateItemStep` (pure: type + **pinned** version, transition + capability, trace keys, previous-document link) returning issues with a stable `reason` (`TYPE_UNKNOWN`, `BAD_TRANSITION`, `CAPABILITY_OFF`, `KEYS_MISSING`, `KEYS_UNEXPECTED`, `LINK_REQUIRED`, `LINK_UNEXPECTED`, `LINK_SELF`, `STEP_INVALID`) and `assertItemStep` (throws core `Errors.*`). `requireState` is only carried through (Q-UIF-9: strictness is the business layer's call). **Not** `recordItemStep` yet (4b: links, version snapshot, event, optional `ITEM_STATE` port). `tools/kiem-uif.mjs` + `UIF-C7.step` (40/40 mandatory transitions pass, 14 negative cases); five mutations each turn it red. Tests: `packages/platform/test/item-step.test.mjs` (10, no database).

### Sửa (L-169 + L-170 — chẩn đoán migration biết nguồn của app; mốc giờ máy chủ cho Trung tâm tin cậy; lane T / I)
- 2026-12-06 — <!-- [2026-12-06 03:25 AM Johnny Chu - Chu Hoàng Anh] L-169 --> **L-169.** `registerMigrationSources(sources)` (`@bizcity/platform/db/migrate`): app đăng ký NGUỒN migration mà nó chạy để chẩn đoán L1 (`MIGRATIONS_PENDING`, `MIGRATION_CHECKSUM`) và lời gọi không tham số dùng đúng nguồn đó; chỉ đổi nguồn, hook đã đăng ký còn nguyên. `createServer`, personal-assets, minimal-app gọi nó. Trước đây hai phép kiểm này báo "không chạy được (ENOENT)" trên mọi app có nguồn migration riêng. Trên personal-assets lớp kỹ thuật của Trung tâm tin cậy từ "Không có nguồn" thành "Đã kiểm chứng" (năm phép kiểm bắt buộc có biên nhận). Phân hệ không khai `health` không còn là phép kiểm bắt buộc (hiện "Chưa kiểm chứng", không chặn lớp).
- 2026-12-06 — <!-- [2026-12-06 03:25 AM Johnny Chu - Chu Hoàng Anh] L-169 --> **L-170.** `core.trust.summary` trả thêm `serverTime`; web-shell (`resolveTrustLoad`, `useTrustChecks`) so thời điểm quan sát / hạn với giờ máy chủ thay vì đồng hồ trình duyệt. Trước đây đồng hồ máy khách chậm hơn máy chủ khiến lượt vừa tạo bị coi là "quan sát ở tương lai" và không bao giờ xanh. Không có `serverTime` thì giữ hành vi cũ. Mục bề mặt `db/migrate#registerMigrationSources` thêm, `core/trust-summary#TRUST_ACTIONS` đổi chữ ký (thêm tay hai mục, không dùng `--ghi`). Test: `trust-summary.test.mjs` (10 + serverTime), `server.test.mjs` (L-169), `web-shell/test/trust.test.mjs` (lệch đồng hồ).

### Added (UAR-01c — background loops with a lease in `@bizcity/server`; lane R)
- 2026-12-06 — <!-- [2026-12-06 04:20 AM Johnny Chu - Chu Hoàng Anh] UAR-01c --> No new scheduler: the core already has `registerEventLoop` (`core/events.ts`), the only timer, and event jobs (`defineJob`, `defineSchedule`). This adds the missing piece for apps that still run their own `setInterval`.
  - `createServer({ loops })` registers app loops in the core event runtime (needs `events: true`). Name `<module>.<name>`, unique, `everyMs` ≥ 100; otherwise `UAR_LOOP_INVALID`, before the core is loaded.
  - `leased(name, run)` / `withLease(pool, name, fn)`: one tick at a time per name across processes on the same database, with `pg_try_advisory_lock(727002, hashtext(name))` held on one connection for the tick. A busy lease skips the tick (no waiting). The lock is released in `finally`; a crashed process drops it with its session. `727001` stays the migrate lock.
  - Found while reading open-cake: only `retryQueuedOrders` and `reconcileSentOrders` need a lease; `retryChannelCommands` already uses `FOR UPDATE SKIP LOCKED`. Earlier docs said all three were unlocked; corrected in docs/uar and LANES §8.
  - Tests: `packages/server/test/server-loops.test.mjs` (5, real PostgreSQL, including a second session that holds the lease). Forcing the lease to always succeed makes 3 of the 5 fail.

### Added (UIF-OS-4 — lifecycle runtime design; lane T, docs only)
- 2026-12-05 — <!-- [2026-12-05 10:30 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4 --> `docs/phases/PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/32-UIF-LIFECYCLE-RUNTIME.md`: **design only, no code**. A core gate `recordItemStep(s)` that runs inside the app action transaction (type version pinned, valid transition, trace keys, `document_links` to the previous step, app-prefixed `<module>.item.stepped` event with `dedupeKey`), an optional `ITEM_STATE` port to verify `fromState` (flag `stateVerified:false` when absent), an `ITEM_JOURNEY` port, reuse of `core.trace.lookup`; no new table or column. Rejected alternatives, 8 error codes, test matrix (UIF-AT04…15), four slices (4a…4d), open questions Q-UIF-9…13 for the owner.

### Added (UIF-OS-T — `tools/kiem-uif.mjs`, evidence for the Trust Engine; lane T)
- 2026-12-05 — <!-- [2026-12-05 08:05 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-T --> New check for the **core** part of the Universal Item Framework (`bizcity_item_lifecycle@1`): `UIF-C1` golden parity with the open-platform master (sha256; no master ⇒ **SKIP**, never PASS), `UIF-C2` six golden profiles + an Nth type register from config, `UIF-C3` 13 negative cases (service+stock, unknown/conflicting capability, missing required, SQL/table/handler in a definition, extra transition without link, missing trace keys), `UIF-C4` server guard error codes, `UIF-C5` versioning and ≤ 3-level inheritance, `UIF-C6` no per-type table (migrations scanned; `0912` only ALTERs `cc_items`). `--json` prints a `bizcity_conformance_report@1`. Wired into `pnpm test`. Mutation-tested: drifted golden, a `gold_items` migration, and a disabled capability guard each turn it red. It does **not** touch `docs/trust/trust-rubric.json` (weights are owner-approved) and it does not prove the six real lifecycles — those are app tests (open-ketoan, UIF-L1).

### Thêm (DT-UI-2 — `core.trust.summary`, nguồn thật cho Dual Trust UI; lane I / T)
- 2026-12-05 — <!-- [2026-12-05 07:36 PM Johnny Chu - Chu Hoàng Anh] DT-UI-2 --> `@bizcity/platform/core/trust-summary`: action chỉ đọc `core.trust.summary` (`GET /api/v1/trust/summary`, quyền `conformance:read`, MCP + AI đọc). Chạy phép kiểm kỹ thuật có sẵn của lõi (chẩn đoán L1 / L3 + sức khoẻ module), LƯU một lượt có mã (nhật ký vận hành JSONL, không bảng mới, không migration) và trả từng phép kiểm kèm `evidenceRef = trust-run:<id>`, thời điểm quan sát, hạn 24 giờ. `runId` đọc lại đúng lượt đã lưu (tách theo đơn vị). Gọi lại trong 60 giây dùng lại lượt. Phép kiểm không chạy được ⇒ unavailable / forbidden; "không có gì để xét" ⇒ chưa kiểm chứng, không bắt buộc; lưu lượt lỗi ⇒ KHÔNG mã bằng chứng. Chữ trả ra che đường dẫn máy chủ và chuỗi kết nối. `TRUST_ACTIONS` đăng ký ở personal-assets và minimal-app (khoá băm khuôn mẫu sinh lại); trang personal-assets đọc từ đây thay cho `/health/ready`. Mục bề mặt `platform/core/trust-summary#TRUST_ACTIONS` thêm vào `docs/trust/be-mat-cong-khai.json` (thêm tay đúng một mục; `--ghi` trên máy thiếu nguồn open-ketoan / open-cake sẽ làm mất hàng trăm mục). Test `packages/platform/test/trust-summary.test.mjs` 8/8 + `examples/personal-assets/test` DT-UI-2 (HTTP: 401 không khoá, 403 vai không đủ quyền, 404 sang workspace khác). Lỗi thật phát hiện: L-169.

### Added (UAR-01b — observability, event runtime and shutdown order in `@bizcity/server`; Q-UAR-6 R1b approved by the owner; lane R)
- 2026-12-06 — <!-- [2026-12-06 01:40 AM Johnny Chu - Chu Hoàng Anh] UAR-01b --> Pulled up from open-cake (`observability.ts`, 114 lines) and open-ketoan (`core/observability.ts` + `metrics.routes.ts`), which carried near-identical copies (R-CORE-10 path A). Apps delete their copy when they move to this version.
  - `registerObservability` (on by default): `X-Request-Id` on every response (`genReqId` keeps a valid caller id), `traceparent` continues the caller's trace, one `xong yêu cầu` log line per request, `bizcity_http_*` metrics, tenant and actor in the log only, `GET /metrics` (Bearer `METRICS_TOKEN` when set; runs registered collectors; pool gauges). It is open when the token is not set, as in both apps.
  - `logger: true` uses the core `loggerOptions`; new options `service`, `version`, `tracing`, `observability`, `events`.
  - `events: true` starts `startEventRuntime` after `listen`. `close()` stops it and waits for the job in flight, then closes HTTP, flushes tracing and closes the pool (the order from open-ketoan `main.ts`).
  - Tests: `packages/server/test/server-runtime.test.mjs` (6, real PostgreSQL). The event test emits an event with events off (not delivered) and then on (delivered once); disabling `events` in the built output makes it fail.

### Sửa (Trust Engine TE-1 đợt 12 — đóng blocker T02.lean-v0; lane I làm việc lane T theo chỉ đạo chủ)
- 2026-12-05 — <!-- [2026-12-05 07:40 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 12 --> **Migration lõi 0023**: 14 chỉ mục phủ 16 khoá ngoại thiếu chỉ mục (xoá / sửa dòng cha không còn quét cả bảng con). Chỉ thêm chỉ mục; `kiem-lean --strict` về 0 phát hiện, sổ nợ về 0 (**L-164** đã sửa).
  - **Hành vi đổi cho site:** `CREATE INDEX` giữ khoá ghi các bảng `user_sessions`, `user_tokens`, `notifications`… tới khi xong — site lớn chạy migration giờ thấp điểm.

### Added (UAR-03 — `assertHookIdempotent` in `@bizcity/testing`; Q-UAR-2 approved by the owner; UAR-AT-15; lane R)
- 2026-12-06 — <!-- [2026-12-06 12:10 AM Johnny Chu - Chu Hoàng Anh] UAR-03 hook --> `assertHookIdempotent(module, { watch })`: installs the module, snapshots its `mod_<key>` tables and the `watch` tables, runs `onInstall` a second time and compares. A hook that is not idempotent fails with the table, the row counts and the fix. It is the missing check behind #317, which runs hooks before the module is recorded: the hook may run again after a crash, so it must be safe to repeat. Tests: `packages/testing/test/hook-idempotent.test.mjs` (3, real PostgreSQL).

### Added (UAR-02c — registry digest in the lockfile; lane R)
- 2026-12-05 — <!-- [2026-12-05 11:50 PM Johnny Chu - Chu Hoàng Anh] UAR-02c --> `@bizcity/server`: after assembly, `server.status().registry` holds the registry snapshot digest (`core/registry-index`, #326).
  - `computeLock({ registry })` puts it in the lock, so the lock also pins the app's shape: actions, entities, screens, permissions and so on.
  - A different registry at start stops the start in `production` (`UAR_LOCK_DRIFT`) and shows `lock: warn` in `dev`. `verifyLock` compares the registry when both sides have one.
  - The server also mounts `core.meta.registry`.
  - Tests: `packages/server/test` 15/15.

### Thêm (Trust Engine TE-1 đợt 10 — cổng Trust trong lệnh phát hành; chủ chỉ đạo; lane I)
- 2026-12-05 — <!-- [2026-12-05 05:13 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 10 --> **`node tools/trust-scoreboard.mjs --gate`** chạy trong `.github/workflows/release.yml` (sau `pnpm test`, trước đóng gói) và qua script `pnpm trust`. Chặn: bằng chứng lệch thước đo, **mã đổi sau lần đo**, **thoái lui** so với `docs/trust/trust-baseline.json` (điểm / độ phủ / blocker mới), nợ nâng cấp quá hạn. **Không** đòi hết blocker; blocker còn lại luôn được in. `--ratchet` nâng baseline, không ghi thấp hơn.
  - **Hành vi đổi cho lane R:** mỗi lần gắn thẻ sau khi mã đổi phải đo lại (`--run`) rồi `--ratchet`, commit `docs/trust` — quy trình ở `docs/trust/TE-0-KIEM-KE.md` §13.

### Added (UIF-OS-2b — item type reference; lane T)
- 2026-12-05 — <!-- [2026-12-05 08:15 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2b --> **Items point at their type** (owner decision: no new table). Migration `catalog-item` `0912_cc_item_type_ref.sql` adds two nullable columns to `cc_items`: `type_key`, `type_version` (CHECK: both-or-none, key shape; no FK, no index). `catalog.item.create` / `update` accept `type_key`: the type must be registered in `core/item-types` (else VALIDATION `TYPE_UNKNOWN`), the type version is pinned at assignment (a later type version does not change existing items, R-STD-UIF-8), and the type can only change while the item is `draft` (else CONFLICT `TYPE_LOCKED`). `type_key` is a list filter. Tests: `packages/catalog/test/item-type-ref.test.mjs` (5, real PostgreSQL). Decision and lean assessment: `docs/phases/PHASE-005-*/31-*` §2b.

### Added (UIF-OS-1/2/3 — Universal Item Framework core; lane T)
- 2026-12-05 — <!-- [2026-12-05 07:40 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2 --> **Item type registry + capability guard** (open-platform standard `bizcity_item_lifecycle@1` 1.0.0). `@bizcity/contracts`: `item-lifecycle.ts` (strict `itemTypeDefSchema`, `validateItemType`, `uifTraceKeys`) and a generated `item-lifecycle-golden.ts` (six golden profiles + 30-capability ledger, synced from open-platform by `tools/uif-sync-golden.mjs`, `--check` detects drift). `@bizcity/platform`: `core/item-types.ts` — `defineItemType` (validated against the golden profile; type-to-type `extends` up to 3 levels, never dropping the parent's capabilities; re-register only with a higher `version`, old versions stay readable), `assertItemCapability` (FORBIDDEN), `availableItemTransitions` / `itemTransition` (CONFLICT on shortcuts). In-process only: no table, no DDL, no second catalog. 10 tests in `packages/platform/test/item-types.test.mjs` (sha parity with the open-platform master needs `BIZCITY_PLATFORM_DIR`, else SKIP). Audit and what is NOT done yet: `docs/phases/PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/31-UNIVERSAL-ITEM-FRAMEWORK.md`.

### Added (UAR-03 — `@bizcity/testing`, experimental; S005-ML-4; lane R)
- 2026-12-05 — <!-- [2026-12-05 10:30 PM Johnny Chu - Chu Hoàng Anh] UAR-03 testing --> New dev-only package **`@bizcity/testing`**. It is extracted from two copies that did the same job: `packages/platform/test/_csdl.mjs` and open-cake `apps/api/test/fresh-db.ts` (R-CORE-10 path A).
  - `freshDb(name, { migrations, appRole })` gives each test file one clean database (with a per-folder suffix). It applies core and app migrations through `migrate()` of `@bizcity/server` and sets up a non-privileged app role (`NOLOGIN NOSUPERUSER NOBYPASSRLS`) with DML grants and `DB_SET_ROLE`. It stops with a fix-it message if the core configuration was loaded before the test database existed (L-159).
  - Also `addTenant`, `testServer` (`createServer` with the `dev` profile), `testDbName` and `testDbSkip`.
  - DDL names are quoted server-side with `format(%I)`, as the core does (SEC-5).
  - `tools/dong-goi.mjs` packs it after `server`. Tests: `packages/testing/test/*.test.mjs` (4, real PostgreSQL).
- 2026-12-05 — <!-- [2026-12-05 11:20 PM Johnny Chu - Chu Hoàng Anh] UAR-03 L-168 --> Fixed `tools/kiem-bao-mat.mjs`: in a git repo it now also scans **untracked** files (`git ls-files --cached --others --exclude-standard`, ignored files skipped). Before, a new file with hand-built SQL passed `--check` until it was committed (L-168).

### Thêm (Trust Engine TE-1 đợt 11 — ma trận app × bản lõi phát hành; lane I làm việc lane T theo chỉ đạo chủ)
- 2026-12-05 — <!-- [2026-12-05 07:12 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 11 --> **`tools/ma-tran-ban-phat-hanh.mjs`** + `docs/trust/ma-tran-ung-dung.json`: app × N thẻ phát hành, ô trượt ở bản mới nhất làm cả ma trận trượt; repo ngoài là SKIPPED tới UAR-05.
  - `be-mat --ghi`: giữ changelog, đòi `--ly-do` khi đổi / mất chữ ký; bộ in chữ ký alias in thành phần thật. Chụp lại 28 khoá sau khi `HookDef` thành union (USERS-CORE 3b), lý do ở changelog của ảnh chụp.

### Added (UAR-02a — generated lockfile `bizcity_app_lock@1`; ADR-0012 D4; lane R)
- 2026-12-05 — <!-- [2026-12-05 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-02a --> `@bizcity/server`:
  - `computeLock({ app, modules, migrations })` builds the lock from the same inputs as `createServer`. It reuses core functions: module hash = `hashModuleDir`, migration checksum = `migrationChecksum` (CRLF = LF), file list = `planMigrations`. The digest is the `sha256` of canonical JSON, without `generatedAt`. Module order does not change the digest.
  - `verifyLock(locked, actual)` is a pure function that lists drift: code changed without a version bump, a migration changed after lock, a file or module added or removed, a core version mismatch, or a lock edited by hand.
  - `createServer({ lock })`: drift stops the start in `production` (`UAR_LOCK_DRIFT`, before the module registry is read). In `dev` it only shows `lock: warn` in readiness.
  - Tests: `packages/server/test/lock.test.mjs` (3) plus one production case and one dev case (12 in total).

### Thêm (USERS-CORE lát 3b — `core.users.*` quản trị người dùng + xác thực lại; PHASE-003 · 50 B7, B8 (phần step-up), B10; lane T)
- 2026-12-05 — <!-- [2026-12-05 05:41 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B --> **`USER_ACTIONS` thêm 13 action** (bizcity_users@1 1.2.0 §16.1, §16.3, §16.4): `core.users.list` (+ `core.users.export`, `.export-start`) · `get` · `effective-permissions` · `invite.resend` · `invite.revoke` · `create` (mật khẩu tạm) · `update` · `lock` · `unlock` · `clear-lockout` · `reset-password` · `sessions.revoke`; **`AUTH_ACTIONS` thêm `core.auth.step-up`** (`POST /api/v1/auth/step-up {password}`). Không action nào mở cho trợ lý (`mcp: false`, `ai: 'deny'`); mọi quyền gác `users:write` (thời kỳ chuyển — `users:read` / `roles:*` chưa vào `PERMISSIONS`, lane R sở hữu `KETOAN_PERMISSIONS`; cùng cách với lát 3a).
  - Danh sách `bizcity_list@1` (lọc / sắp / con trỏ / xuất csv·json): trạng thái **suy ra** bằng SQL (`pending_approval · locked · invited · temporarily_locked · must_change_password · active`), số phiên đang mở, lần gán vai còn hiệu lực theo lô (`assignments`); không băm mật khẩu / vé / mã. Hồ sơ `get` thêm phiên đang mở (`SessionInfo`); `effective-permissions` trả quyền + nguồn (vai chính / phụ / vai nền của vai đơn vị / Cho) + luật Cấm đã gỡ quyền nào (`deniedBy`).
  - Luật máy chủ R-USER-34 gom ở `core/users-admin-actions.ts`: không tự khoá / đổi vai / đặt lại mật khẩu / thu hồi phiên của mình (403 `AUTHZ_SELF_ASSIGN`; họ tên của mình sửa được) · không đụng người giữ quyền mình không có, không cấp vai quá quyền mình (403 `AUTHZ_ROLE_EXCEEDS_GRANTOR`) · còn ≥ 1 quản trị hoạt động (409 `AUTHZ_LAST_OWNER`) · vai phải có trong sổ · email trùng ⇒ `USER_EMAIL_TAKEN` kèm trạng thái. Người đơn vị khác ⇒ 404 (RLS + điều kiện đơn vị).
  - R-USER-21: đổi vai chính ⇒ `session_version++` + thu hồi mọi phiên, ghi `ctx.evidence.note('roleChange', {userId, from, to})` (lịch sử vai `primary_role_changed`), phát `core.user.role-changed`. Khoá ⇒ `is_active = false` + `session_version++` + thu hồi phiên: vé cũ chết ở yêu cầu kế, đăng nhập đúng mật khẩu ⇒ `AUTH_ACCOUNT_DISABLED`; phát `core.user.locked`. Mở khoá phát `core.user.unlocked`; mở khoá người **tự đăng ký chờ duyệt** là bước duyệt (thêm `core.user.activated`, `via: 'approval'`). Đặt lại mật khẩu (cả hai chế độ) thu hồi mọi phiên.
  - **Hook đọc đóng `user.beforeDeactivate`** (`core/hooks.ts`, `deactivationBlocks`): module trả câu chặn ⇒ `lock` từ chối (409, `details.blockedBy`); module tắt ở đơn vị không bị hỏi. `HookDef` thành hợp kiểu theo `hook`.
  - **Mật khẩu tạm** (`create`, `reset-password` `mode: 'temporary'`): lõi sinh (≥ 20 ký tự, nhóm 5, bỏ ký tự dễ nhầm, hoặc dài bằng ngưỡng đơn vị), qua `checkPassword`, trả **một lần**, `must_change_password = true`; gửi lặp nhận `***`. `mode: 'email'` dùng lại `issueToken` / `buildMail` của lát 2 (mã 30 phút, thư `password_reset`, mật khẩu cũ dùng được tới khi đặt lại). `invite.resend` dùng lại cùng đường (mã mới huỷ mã cũ); `invite.revoke` ⇒ `is_active = false`, huỷ mã mời, giữ dòng.
  - **Xác thực lại (R-USER-29)** `core/step-up.ts`: `requireStepUp(tx, me, confirmPassword?)` — còn hiệu lực (`user_sessions.step_up_at` ≤ 10 phút, gắn vào phiên `ssn`) ⇒ qua; chưa mà có `confirmPassword` đúng ⇒ ghi `step_up_at`; không ⇒ 403 `AUTH_STEP_UP_REQUIRED`. Đòi ở `lock`, `reset-password`, `create` (mật khẩu tạm); `core.auth.step-up` là cửa riêng cho màn nhập lại mật khẩu. **Có hãm**: nhập sai đếm vào `users.failed_login_count` (cùng bộ đếm tạm khoá của đăng nhập, ngưỡng của đơn vị) ⇒ tới ngưỡng 429 `AUTH_TEMPORARILY_LOCKED`; đang khoá thì đúng mật khẩu cũng chưa qua. Cùng cơ chế với `core.roles.assign` (lát 3a, `confirmPassword`).
  - Khoá cài đặt mới `bizcity.auth.lockout_threshold` (`integer[3..5]`, mặc định 5, chỉ siết): `core.auth.login` đọc theo đơn vị (`LoginFacts.threshold`, `lockoutSeconds` đã có tham số). Xuất thêm từ `auth-token-actions.ts`: `issueToken`, `buildMail`, `inviteTtlSec`, `minLengthOf`, `emailTaken`, `emailChannelMissing`, `roleLabel`, `authSetting`, `lockoutThresholdOf` (chỉ thêm `export`).
  - Không migration mới (dùng `user_sessions.step_up_at` của 0021). Kiểm: `users-admin-actions.test.mjs` 16 / 16 trên Postgres thật (vai `oc_app`); đột biến 14 bản đều bị bắt (bảng ở báo cáo PR).
  - Chưa làm: `adminVisible` ở `core.users.get` (B9, user meta), bí danh `core.user.*` của open-ketoan và app chuyển sang bộ lõi (B13–B15), `users:read` / `roles:*` vào `PERMISSIONS` (lane R), màn user-management u1–u9 (lane I — xem LANES §8).

### Thêm (DT-UI-1 — Dual Trust UI trong web-shell; lane I)
- 2026-12-05 — <!-- [2026-12-05 07:14 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 --> `@bizcity/web-shell/trust-model` (bảy trạng thái DTUI §7; xanh chỉ khi đạt + có bằng chứng + có thời điểm + còn hạn; gộp không phần trăm; phạm vi kế toán chưa xác định không thành "không áp dụng"; bộ chuyển `/health/ready`), `@bizcity/web-shell/trust` (`TrustBadge`, `AppTrustEntry`, `TrustCenter`, `TrustPanel`, `useTrustChecks`), `trust-css`; thẻ số `KpiCard.evidence` + `DashboardScreen.trust` (thêm trường, không đổi thẻ cũ). personal-assets: nút Tin cậy, Trung tâm tin cậy (`?trust=1`), thẻ số có nghĩa + nguồn, dải môi trường bỏ nền xanh. Test `packages/web-shell/test/trust.test.mjs` 7/7 (False Verified State = 0); web-shell + personal-assets 224/224. Ảnh chụp thật `docs/ui/mockup-shots/that-t0{1,3,6,7}-*.png`.

### Added (UAR-02b — read-only Framework Registry facade; ADR-0012 D8; lane R, registry owner lane T to review)
- 2026-12-05 — <!-- [2026-12-05 08:25 PM Johnny Chu - Chu Hoàng Anh] UAR-02b --> `@bizcity/platform/core/registry-index`: one read-only view over the existing registries. There is no new table and no second registry; each registry stays the source of truth.
  - `describeRegistry({ kinds })` returns one `RegistryDescriptor` per item, covering modules, actions, entities, screens, permissions, roles, document types, hooks, subscribers, jobs, settings, ports, axes, caches and diagnostics. Each descriptor has `key`, `ownerModule` (prefix, STD-ACT-6), `version`, `visibility`, `dependencies`, `requiredPermissions` and `lifecycleScope`. It carries no functions, SQL or secrets.
  - `registrySnapshot()` gives canonical JSON plus a `sha256` digest (the same registry always gives the same digest), for the artifact and the future lockfile. `diffRegistry(a, b)` lists what was added, removed or changed.
  - `checkRegistry()` reports `UAR_REGISTRY_FOREIGN` for an action registered under another module's prefix without that module declaring it, and `UAR_REGISTRY_UNMOUNTED` for an action a module declares but nobody registered.
  - Action `core.meta.registry` (`GET /api/v1/meta/registry?kinds=…`): requires `devtools:read`, not exposed to MCP or AI.
  - Also added `listHooks()` (`core/hooks`) and `listPorts()` (`core/ports`), both read-only.
  - Not yet: freezing registration after start (it needs every `register*`; next step). Tests: `packages/platform/test/registry-index.test.mjs` (5).

### Thêm (Trust Engine TE-1 đợt 10 — bề mặt công khai của lõi; lane I)
- 2026-12-05 — <!-- [2026-12-05 05:59 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 10 --> **`tools/be-mat.mjs`** + `tools/lib/import-scan.mjs`: bề mặt công khai = tên + chữ ký mà app thật sự import (examples, open-cake, open-ketoan), ảnh chụp `docs/trust/be-mat-cong-khai.json`. `--check` báo MẤT / ĐỔI / CHƯA KHAI. Thước đo `0.6-draft` (`T01.public-api`).
  - Lần đầu: open-ketoan import 9 tên lõi không còn (**L-167**).

## [0.8.0-beta.3] — 2026-12-05
<!-- [2026-12-05 05:19 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.3 — lane R; PHASE-004 · 50 §2 đợt A: XOÁ phần đã ngừng dùng ở beta.1 (điều kiện: open-ketoan chạy đạt trên lõi beta.2 — open-ketoan #915 / #922 đã vào dev). -->

> **Bản thử (pre-release) — có phá vỡ cho app còn dùng phần đã xoá.** open-ketoan đã chuyển sang bản riêng (`@ketoan/legacy`, `@ketoan/contracts`, `@ketoan/ledger-port`) nên không bị ảnh hưởng. Nâng từ beta.2: không migration, không đổi phụ thuộc.
>
> **Đã xoá (PHASE-004 · 50 đợt A, S004-W2-7):**
> - khu `@bizcity/platform/ketoan-legacy/*` (`installKetoanLegacy`, `ketoanMasterdata`, `ketoanSettingImpact`, `SYSTEM_ROLES`, `KETOAN_PERMISSIONS`, kiểu bảng kế toán, `resolveInstallation`, khoá `okti_`, ký phiếu, cảnh báo danh mục);
> - năm tệp trỏ đường cũ: `masterdata/{catalog-ensure, default-warehouse, partner.repository}`, `documents/signature.routes`, `core/catalog-warn`;
> - gói `@bizcity/accounting-contracts` (không còn trong Release; `tools/dong-goi.mjs` đóng 5 gói);
> - công cụ chuyển nguồn open-ketoan: `tools/doi-nguon/{ketoan-0.7, bat-troi}.mjs`, `docs/scoreboard/troi-ketoan.json`, phần open-ketoan của `tools/ma-tran-app.mjs` (còn open-cake).
>
> **Còn lại tới đợt C:** `core/authz-ketoan-legacy.ts`, `db/migrate-ketoan-legacy.ts` (vai / quyền kế toán, hook migration); đợt B: bí danh `ctx.ledger`, kiểu sổ trong `@bizcity/contracts`.

### Đổi (S004-W2-7 — đợt A xoá; lane R)
- 2026-12-05 — <!-- [2026-12-05 05:19 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 --> Sổ nợ ranh giới `docs/scoreboard/ranh-gioi.json`: R-CACH-LY **26 → 0** (tổng 69 → 43; còn R-SO 19, R-VAI 22, R-TEP 2); bỏ 5 dòng `chuyen_tiep` của đợt A. Test `masterdata-port`, `b15-moc` mang nhà cấp mẫu kiểu open-ketoan trong chính test (đúng câu SQL cũ) để vẫn đo cổng `MASTERDATA` và nguồn kỳ khoá / bể chờ của lõi; bỏ test `accounting-contracts`, `doi-nguon` và phép kiểm kiểu `types-ketoan`.

### Thêm (Trust Engine TE-1 đợt 9 — app chạy trên bản lõi đã phát hành; lane I)
- 2026-12-05 — <!-- [2026-12-05 03:13 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 9 --> **`tools/app-tren-ban-phat-hanh.mjs`**: chạy test của một app trong repo trên thẻ phát hành mới nhất (worktree + `OPENSILK_CORE`), bắt app lặng lẽ dựa vào lõi chưa phát hành. Thước đo Trust `0.5-draft` (`A04.matrix`).
  - Lần đầu: khuôn personal-assets trên `v0.8.0-beta.2` trượt 10 / 16 ca — cần `@bizcity/module-sdk/dev-loader` (sau thẻ) (**L-166**).
  - `kiem-lean` thêm `--no <tệp>`; sau USERS-CORE 0021 có 4 khoá ngoại mới không chỉ mục (**L-164**, 16 tổng).

### Thêm (Trust Engine TE-1 đợt 8 — gỡ blocker theo đề xuất chủ duyệt; lane I)
- 2026-12-05 — <!-- [2026-12-05 02:37 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 8 --> **Chính sách nợ nâng cấp** trong bảng điểm Trust: thay đổi phá vỡ đã công bố mà app chưa nâng ⇒ WARN tới hạn chót (không điểm, không blocker, hiện riêng), chỉ khi lỗi đúng hình đã biết; quá hạn / lỗi mới ⇒ FAIL. open-cake: nợ kysely 0.27 → 0.28 tới 2027-01-03.
  - **`tools/kiem-lean.mjs` + `db/lean-check.ts`** — DB Lean v0 tĩnh trên migration lõi: chỉ mục trùng / tiền tố thừa, khoá ngoại không chỉ mục, bảng không khoá chính, tenant_id NULL. Lõi có **12 khoá ngoại không chỉ mục** (**L-164**, sổ nợ chỉ được giảm).
  - **`kiem-loi-da-gap --app <tên>`** — bài học "đã sửa" của một app phải P ≥ 2 và tệp test còn tồn tại (personal-assets 12 / 12).
  - **Sửa PASS giả** (**L-165**): công cụ thoát 0 nhưng tự báo KHÔNG ĐẠT ⇒ FAIL; ma trận chạy `--strict`.
  - Thước đo `0.4-draft`: lõi 87,0 / 100 (độ phủ 97 %, 3 blocker, 1 nợ nâng cấp), app personal-assets 81,7 / 100 (1 blocker).

### Thêm (Trust Engine TE-1 đợt 7 — độ phủ của app personal-assets; lane I theo lệnh chủ)
- 2026-12-05 — <!-- [2026-12-05 12:21 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 7 --> Thước đo Trust `0.3-draft`: phạm vi `app:personal-assets` gán thêm bằng chứng từ test sẵn có (DX-AT-04 dữ liệu thật, DX-AT-05 cô lập, DX-AT-03 sẵn sàng nói thật); T06 · T08 N/A có lý do (chủ duyệt 2026-12-05); T04 · T09 khai còn thiếu. App **72,0 / 100** (trước 32,0), độ phủ 72 %, 2 blocker, TẠM. Không đổi trọng số trụ cột.

### Added (UAR-01 — `@bizcity/server`, experimental; S004-W3-1; lane R)
- 2026-12-05 — <!-- [2026-12-05 05:50 PM Johnny Chu - Chu Hoàng Anh] UAR-01 --> New package **`@bizcity/server`** with `createServer`: it runs a business app on the core without the app writing its own bootstrap (ADR-0012, proposed).
  - Config is checked **before** the core is loaded. `DATABASE_URL` is required, so there is no fallback to the core default database (`UAR_CONFIG_MISSING`). Core `EnvError` is mapped to the same code.
  - The module plan must be valid (`UAR_MODULE_PLAN`). Modules must already be installed; the `production` profile refuses missing or changed modules (`UAR_MODULE_NOT_INSTALLED`). Start never installs and never migrates.
  - Fastify is assembled from core pieces: zod compilers, request context, error handler, `authPlugin`, `mountActions` with app and module actions, plus `core.meta.*` and `core.module.*`. `extend(app)` adds routes that are not actions.
  - Core health routes (TE0-7): `/api/v1/system/health` is liveness and never touches the database. `/api/v1/system/health/ready` checks the database, pending migrations (`UAR_SCHEMA_PENDING`), a privileged role (`UAR_ROLE_PRIVILEGED`: fail in production, warn in dev) and module health. It answers only with codes.
  - Instance state machine `decideInstance` (pure, with vectors): `CREATED → STARTING → READY ⇄ DEGRADED → DRAINING → STOPPED`.
  - `migrate({ migrations })`: the separate migrate operation (core + app sources). `start` never calls it.
  - `tools/dong-goi.mjs` packs `@bizcity/server` after `module-sdk`. Tests: `packages/server/test/*.test.mjs` (7, real PostgreSQL).
  - External probe (UAR-AT-01, local): an app outside the monorepo with only `package.json` + a 9-line `main.mjs`, core installed from the packed tarballs. Before migrate, readiness is 503 (`schema: fail`). `migrate()` applies 20 files, and 0 on the second run. After migrate, readiness is 200.

### Thêm (USERS-CORE lát 2 — mã một lần: quên / đặt lại mật khẩu, mời + nhận lời mời, tự đăng ký; PHASE-003 · 50 B6, B10; lane T)
- 2026-12-05 — <!-- [2026-12-05 03:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 --> **`AUTH_ACTIONS` thêm 6 action** (bizcity_users@1 1.2.0 §10.1, §12): `core.auth.password.forgot` · `core.auth.password.reset` · `core.auth.invite.inspect` · `core.auth.invite.accept` · `core.auth.register` · `core.auth.signup.verify`; **`USER_ACTIONS`** mới (`@bizcity/platform/core/auth-actions`, app gắn `mountActions(app, [...AUTH_ACTIONS, ...USER_ACTIONS])`) mở đầu bằng `core.users.invite`. Không action nào mở cho trợ lý.
  - Mã một lần: 32 byte base64url, chỉ lưu băm (`tokenHash`), tra bằng băm, dùng một lần (`UPDATE … WHERE used_at IS NULL` — một lời gọi thắng), mã mới huỷ mã còn sống cùng `(người, loại)` (chỉ mục duy nhất một phần của 0022 giữ "một mã còn sống"; lời gọi song song chèn trước ⇒ không phát mã thứ hai). Sai / hết hạn / đã dùng / bị huỷ / sai loại ⇒ cùng một câu `AUTH_TOKEN_INVALID`. Mật khẩu yếu không tiêu mã.
  - Quên mật khẩu luôn trả `{accepted: true}` (email có / không có / đã khoá / của đơn vị khác / đơn vị lạ cùng hình); thư gửi **sau commit, không chờ** (cùng lớp thời gian). Đặt lại: `session_version++` + thu hồi mọi phiên, huỷ lời mời còn sống, **không** tự đăng nhập (Q-U-4). Nhận lời mời: đặt mật khẩu (+ họ tên) ⇒ đăng nhập luôn (`LoginResult`), phát `core.user.activated`.
  - `core.users.invite` (`users:write`, `Idempotency-Key` bắt buộc, 201): người dùng chưa có mật khẩu + thư mời 72 giờ (`bizcity.auth.invite_ttl_hours` chỉ rút ngắn), phát `core.user.invited`; email đã có ⇒ `CONFLICT` + `USER_EMAIL_TAKEN` kèm `status` suy ra; vai lạ ⇒ `VALIDATION_ERROR`; vai có quyền người mời không có ⇒ `FORBIDDEN` + `AUTHZ_ROLE_EXCEEDS_GRANTOR`; chưa có bộ gửi email ⇒ `VALIDATION_ERROR` + `EMAIL_CHANNEL_MISSING`.
  - Tự đăng ký **mặc định tắt** (404 `AUTH_SIGNUP_DISABLED`, cùng hình cả khi đơn vị lạ): `request` ⇒ người chờ duyệt + thông báo cho người có `users:write`; `open` ⇒ vai `bizcity.auth.self_signup_role` (vai trong sổ, không quản trị, không quyền rủi ro cao, không `users:write` / `settings:write` — sai ⇒ coi như tắt) + thư xác nhận 24 giờ (`core.auth.signup.verify`); `bizcity.auth.self_signup_domains` giới hạn tên miền (ngoài danh sách ⇒ cùng câu, không tạo). Email đã có ⇒ cùng câu.
  - Bộ hãm (§14.2) qua `auth_throttle`: `forgot.email` 3 / giờ, `register.ip` 10 / giờ, `token.ip` 30 / 15 phút ⇒ 429 `AUTH_THROTTLED` + `Retry-After`.
  - Khoá cài đặt lõi `bizcity.auth.self_signup` (`off`) · `self_signup_role` · `self_signup_domains` · `invite_ttl_hours` (1…72) · `password_min_length` (10…128; áp ở đặt lại / nhận lời mời / đăng ký) — khoảng giá trị chặn giá trị nới khi lưu (R-USER-27).
  - **Cổng thư giao dịch** `core/mailer.ts`: `registerMailer(m)` (app / add-on; lõi không giữ máy chủ thư, không khoá); không đăng ký thì dùng lại bộ gửi kênh `email` của thông báo; không có gì ⇒ `EMAIL_CHANNEL_MISSING`. `createRecordingMailer()` chỉ ghi (máy dev / test), dòng log không có liên kết / mã. Mẫu thư vi / en (`defineMessages('auth')`), tên người gửi = tên đơn vị; liên kết `<gốc>/#/dang-nhap/{moi|dat-lai|xac-nhan}?token=…` (mã sau `#`), gốc từ `registerAuthLinkBase` hoặc mục đầu `CORS_ORIGINS`.
  - Dời phần dùng chung của lát 1 sang `core/auth-session.ts` (không đổi thuật toán; `auth-actions.ts` xuất lại tên công khai cũ). `notify-rules.ts` thêm `notificationChannelSender` (chỉ thêm).
  - Không migration mới (dùng `user_tokens`, `auth_throttle` của 0022).
  - Kiểm: `auth-token-actions.test.mjs` 15 / 15 trên Postgres thật (vai `oc_app`). Đột biến 10 bản (bỏ kiểm loại mã, tiêu mã không ghi `used_at`, quên mật khẩu lộ email lạ, đặt lại không tăng `session_version`, không thu hồi phiên, phát mã không huỷ mã cũ, mời không kiểm vượt quyền, băm sai mã, bỏ bộ hãm `forgot.email`, open nhận vai rủi ro) đều bị bắt.
  - Chưa làm (lát 3): `core.users.invite.resend` / `.revoke`, `create`, `update`, `lock` / `unlock`, `clear-lockout`, `reset-password`, `sessions.revoke`, `list` / `get`, `core.roles.*`, xác thực lại (R-USER-29), duyệt người tự đăng ký chờ duyệt.

### Thêm (DX-SLO — đo SLO DX/AX đúng chuẩn §11; lane I)
- 2026-12-05 — <!-- [2026-12-05 05:16 PM Johnny Chu - Chu Hoàng Anh] DX-SLO --> `tools/do-slo-dx.mjs` (`run` / `report`): lặp n lần "clone sạch → pnpm install → build → tạo app từ khuôn `minimal-app` ngoài repo → `run.mjs dev --create-db` đến khi `/health/ready` 200 → một lần ghi + đọc lại qua API", bấm giờ từng bước, lạnh / ấm tách riêng (cold = kho pnpm mới), hồ sơ phải khớp hệ điều hành, CSDL thử `slo_<id>_dev` dùng một lần xoá sau mỗi lần. Thống kê không số giả: lần hỏng nằm trong mẫu số, lần sập native Windows (`3221226505`, L-160) là `invalid` kèm lý do, trung vị theo hạng gần nhất, p95 chỉ từ 20 lần, trạng thái `unknown` dưới 10 lần hợp lệ hoặc khi không có danh mục. Xuất số đo ZF03 / ZF04 cho `bizcity_adoption_scoreboard@1` (qua `tools/scoreboard-check.mjs` của bizcity-platform). Hướng dẫn `docs/guides/MEASURE-SLO.md`. Test `packages/platform/test/do-slo.test.mjs` 6/6 (không cài / build thật). Chạy thật hai lần, n = 1, ấm, Windows: 90,4 s và 75,8 s — chưa phải baseline.

### Thêm (USERS-CORE lát 3a — vai theo đơn vị `core.roles.*`; PHASE-003 · 50 B8, chủ duyệt 2026-12-04; lane T)
- 2026-12-05 — <!-- [2026-12-05 05:09 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3 --> **`ROLE_ACTIONS`** (`@bizcity/platform/core/role-actions`, app gắn `mountActions(app, [...ROLE_ACTIONS])`): `core.roles.list` · `get` · `permissions` · `create` · `update` · `archive` · `assign` · `revoke` · `history` đúng đường dẫn của `bizcity_users@1` 1.2.0 §16.2. Không action nào mở cho trợ lý (`expose.mcp: false`, `ai: 'deny'`); action ghi chỉ cho người đăng nhập (`AUTHZ_USER_ONLY`).
  - Vai riêng `r-<slug>` (job · privilege · restriction) trên `tenant_roles` / `tenant_role_rules` có sẵn; vai hệ thống chỉ đổi bằng bản phát hành (`CONFLICT`). Sửa vai: tên + thêm / gỡ luật (gỡ có lý do), `version` tuỳ chọn ⇒ `VERSION_STALE`; ngừng dùng không xoá, gọi lại không đổi gì.
  - Luật máy chủ R-USER-34: không cấp vai / luật có quyền mình không có, không đụng người đang giữ quyền mình không có (`AUTHZ_ROLE_EXCEEDS_GRANTOR`), không tự gán (`AUTHZ_SELF_ASSIGN`), không thu hồi người quản trị cuối ở phạm vi cả đơn vị (`AUTHZ_LAST_OWNER`, khoá giao dịch theo đơn vị). Gán vai có quyền rủi ro cao ⇒ `AUTH_STEP_UP_REQUIRED` trừ khi phiên đã xác thực lại ≤ 10 phút hoặc gửi `confirmPassword` (ghi `user_sessions.step_up_at`; đầu vào bí mật, không vào bằng chứng).
  - Gán lại đúng dòng đang mở trả dòng cũ (`created: false`); thu hồi lại trả `alreadyRevoked`. Gán / thu hồi / đổi luật có hiệu lực ở yêu cầu kế trên **cùng vé** (trigger `authz_version` + xoá đệm sau commit). Phạm vi chi nhánh / kho / tổ chức lưu và hiện đúng, không cấp quyền cả đơn vị (Q-U-11); app kiểm id phạm vi bằng `registerRoleScopeCheck`.
  - `core.roles.history` hợp nhất `user_role_assignments` · `tenant_role_rules` · `audit_logs` thành `RoleHistoryItem` (khớp vector chuẩn), kèm biên nhận bằng chứng, lọc theo người / vai / phạm vi / loại / thời gian, con trỏ keyset (micro giây). Không bảng / migration mới.
  - Sự kiện `core.role.assigned` · `core.role.revoked` · `core.role.changed` (outbox, cùng giao dịch). Thời kỳ chuyển: mọi action gác `users:write`; `users:read` / `roles:read` / `roles:write` chờ lane R (LANES §8).
  - Test: `role-actions.test.mjs` 14 / 14 (Postgres thật, vai `oc_app`, Fastify inject); 9 / 11 đột biến bị bắt (2 tương đương: xoá đệm khi đã có `authz_version`, điều kiện `tenant_id` thừa dưới RLS).

### Fixed (UAR-03 — module lifecycle; lane R)
- 2026-12-05 — <!-- [2026-12-05 04:45 PM Johnny Chu - Chu Hoàng Anh] UAR-03 --> **`installModules`** (`@bizcity/platform/core/module-lifecycle`), from the Universal App Runner audit (docs/uar/30 §3):
  - A failing `onInstall` / `onUpgrade` hook no longer leaves the module recorded as installed. Hooks now run **before** `module_registry` is written, so the next install retries the hook (hooks must be idempotent). The error is reported in `errors` instead of rejecting the whole call (L-161).
  - When a module fails at run time (missing hash, migration, hook), every module that requires it, directly or indirectly, is **blocked**: no migration, no hook. New field `InstallReport.blocked: { key, by[] }[]`. Each blocked module still gets an `errors` line starting with `<key>: `, so existing prefix filters keep working (L-162).
  - Same version with a different code hash: `policy: production` (default when `NODE_ENV=production`) refuses with `MODULE_IMMUTABLE` and keeps the old hash; `dev` still re-hashes (L-163). The step rule is the pure function `decideInstall` with test vectors.
  - `core.module.enable` / `core.module.disable` declare `ai: propose`: an assistant may only propose enabling or disabling a module (SEC-6).
  - Tests: `packages/platform/test/module-lifecycle-uar.test.mjs` (5, real PostgreSQL); existing `module-lifecycle` / `module-gate` tests unchanged and passing.

### Thêm (LIST-EXPORT-NEN — xuất danh sách lớn ở nền, R-STD-LIST-8; scoreboard P6 "xuất nền > 10 000 dòng"; lane T)
- 2026-12-05 — <!-- [2026-12-05 02:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN --> **`<module>.<thực thể>.export-start`** (`POST <path>/export-jobs`, sinh cùng `export` bởi `defineListAction`; thực thể có sẵn ở `actions.exportStart`): cùng quyền xuất + cùng đầu vào (`format` + bộ lọc), `Idempotency-Key` bắt buộc ⇒ `{ jobEventId, format, estimatedRows }`. Kiểm ngay dạng, bộ lọc, ước số dòng theo đúng phạm vi + quyền người gọi; chụp quyền (quyền xuất + quyền xem cột nhạy cảm) và phạm vi chi nhánh lúc bắt đầu; xếp việc `bizcity.platform.list-export` subject `export:<người>` (mỗi người một việc, việc sau xếp hàng). Không bảng mới, không migration.
  - Việc chạy lại đúng truy vấn của danh sách (`listEngine.exportFile`: bộ lọc, phạm vi, che cột như xuất ngay), trang 1 000 dòng; tệp vào kho tệp của lõi (loại tạm `list-export`, docRef `bizcity.export:<người>`), một dòng nhật ký `list.export` (danh sách, dạng, số dòng, `filterHash`, mã tệp — không dữ liệu dòng), chuông `link: /exports/<mã tệp>`. Lỗi ⇒ chuông kèm lý do. Giao lại việc đã xong ⇒ không làm lại.
  - Trần nền 200 000 dòng csv / json / ndjson, **100 000 dòng xlsx** (trang tính dựng trọn trong bộ nhớ), tệp ≤ 64 MB; vượt ⇒ `VALIDATION_ERROR` `EXPORT_TOO_LARGE` có `max`, `rows`, `fix: 'filter'`.
  - Xuất ngay quá 10 000 dòng vẫn từ chối (`NOT_READY` `EXPORT_TOO_LARGE`) nhưng kèm `details.background = true` + `details.action` (như nhập nền).
  - **`core.exports.list`** (`GET /api/v1/exports`: tệp của tôi chưa hết hạn kèm `expiresAt`, việc đang chờ) · **`core.exports.link`** (`POST /api/v1/exports/link`: đường dẫn ký tải). Chỉ tệp của chính người gọi; `core.files.link` cũng từ chối tệp xuất của người khác (`NOT_FOUND`). Lịch `bizcity.platform.list-export-cleanup` (hằng ngày) xoá tệp quá 7 ngày. App bật: `registerJobs(EXPORT_JOBS)` + `mountActions(app, EXPORT_ACTIONS)` (`@bizcity/platform/core/list-export`). Không mở cho trợ lý / MCP.
  - Sửa kèm: `core/xlsx.ts` dùng vòng lặp thay `Math.max(...mảng)` — đo 200 000 dòng trước đó vỡ "Maximum call stack size exceeded"; `listEngine.run` không ghi `limit` > 200 vào `meta.query`.
  - Kiểm: `list-export-nen.test.mjs` 8 / 8 trên Postgres thật, dispatcher thật (12 000 dòng đúng theo bộ lọc + che MST + phạm vi chi nhánh CN01, đơn vị khác không lẫn; xlsx mở được, 12 001 hàng; chuông; nhật ký không có dữ liệu dòng; người khác / đơn vị khác không thấy, không xin được đường dẫn; một người hai việc chạy theo thứ tự xếp; vượt trần; dọn quá hạn; `.omit` — L-138). Đột biến 6 / 6 bị bắt (bỏ chặn tệp riêng ở `core.files.link` · ở `core.exports.link` · ở `core.exports.list` · chụp mọi quyền ⇒ hết che · bỏ chụp phạm vi chi nhánh · bỏ gợi ý nền).
  - Đo (một việc, máy dev, bảng thử 8 cột không chỉ mục sắp xếp, `LIST_EXPORT_BENCH=1`): csv 200 000 dòng 36 s · đỉnh ~209 MB · tệp 11,2 MB; ndjson 32 s · ~232 MB · 20,6 MB; json 21 s · ~153 MB · 20,6 MB; xlsx 100 000 dòng 13 s · ~402 MB · 2,8 MB. Thời gian chủ yếu là truy vấn keyset trên bảng không chỉ mục.
  - Màn (đề nghị xuất nền, chuông, tải qua đường dẫn ký) là của lane I — LANES §8.

### Tài liệu (SCOREBOARD-0.1 — tầm nhìn + bảng chỉ số công khai; chủ giao 2026-12-05)
- 2026-12-05 — <!-- [2026-12-05 03:30 PM Johnny Chu - Chu Hoàng Anh] SCOREBOARD-0.1 --> README.md / README.vi.md: khối `scoreboard` sinh bằng opensilk-growth `automation/readme-blocks` (không sửa tay trong marker) — tầm nhìn "The default foundation for AI-built business applications", sứ mệnh, North Star, 9 chỉ số North Star với mục tiêu D90 / D365 (ghi rõ là mục tiêu R&D, chưa đo), liên kết tới bảng chỉ số sống (opensilk-growth `reports/scoreboard.md`) và chiến lược Agent-Centric (bizcity-platform `docs/strategy/`). Phụ thuộc: bizcity-platform #62, opensilk-growth #11.

### Thêm (USERS-CORE lát 1 — đăng nhập, phiên, đổi mật khẩu về lõi; PHASE-003 · 50 B2…B6, chủ duyệt 2026-12-04; lane T)
- 2026-12-05 — <!-- [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE lát 1 --> **`AUTH_ACTIONS`** (`@bizcity/platform/core/auth-actions`, app gắn `mountActions(app, [...AUTH_ACTIONS])`, lịch dọn `registerJobs([...AUTH_JOBS])`): `core.auth.login` · `core.auth.refresh` · `core.auth.logout` · `core.auth.me` · `core.auth.change-password` đúng đường dẫn / lý do của `bizcity_users@1` 1.2.0 §10–§11 (+ `BIZCITY-ERRORS` 1.3.0 §4d). Không action nào mở cho trợ lý (`expose.mcp: false`, `ai: 'deny'`).
  - Đăng nhập: đơn vị = mã đơn vị nếu gửi, không thì bộ giải theo tên miền của app (`registerAuthTenantResolver`), không thì đơn vị duy nhất của bản cài (Q-U-2); đặt ngữ cảnh RLS rồi mới đọc `users`. Sai mật khẩu / email không có / chưa đặt mật khẩu ⇒ cùng mã + câu + hình, email lạ vẫn chạy scrypt trên hash giả và bị đếm, tạm khoá như email có (bộ đếm băm ở `auth_throttle`). 5 lần sai ⇒ 15 phút, gấp đôi, trần 24 giờ; bộ hãm 50 lần / IP / 15 phút; 429 kèm `Retry-After` (bộ xử lý lỗi chung đặt header từ `details.retryAfter`).
  - Phiên: vé truy cập JWT **30 phút** có claim `ssn` = `user_sessions.id`; `checkSession` kiểm phiên chưa thu hồi trong CÙNG truy vấn khoá chính (không đệm). Vé làm mới 32 byte base64url, chỉ lưu băm, cookie `bizcity_rt` (HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth) hoặc thân JSON (`refreshTransport: 'body'`); xoay mỗi lần, dùng lại vé đã xoay ⇒ thu hồi cả họ + bằng chứng (`AUTH_REFRESH_REUSED`), không ân hạn (Q-USER-4). Đăng xuất máy này / mọi máy (`session_version++`). Đổi mật khẩu: kiểm mật khẩu cũ ⇒ chính sách ⇒ thu hồi mọi phiên khác ⇒ vé mới cho máy này.
  - Cổng "phải đổi mật khẩu" (R-USER-22): `authPlugin` (route) + `runAction` (mọi đường vào) chỉ cho `me` / `change-password` / `logout` ⇒ `FORBIDDEN` + `AUTH_PASSWORD_CHANGE_REQUIRED`.
  - **Thời kỳ chuyển:** vé không `ssn` (đường đăng nhập riêng của app) vẫn hợp lệ tới hết hạn — `checkSession` đi đúng câu cũ, không chạm cột của 0021 (open-ketoan chưa áp 0021 không đổi gì).
  - Hàm thuần `core/security/auth-policy.ts` chép bản tham chiếu `tools/lib/users-auth.mjs`: `checkPassword` (NFC / NFKC, thứ tự luật), `lockoutSeconds`, `tokenHash`, `normEmail` / `normIp` (IPv6 /64), `bucketHash`, `throttleDecision`, `loginOutcome`, `refreshDecision`, `oneTimeTokenDecision`, `userStatus`, `stepUpValid`. Vector chép nguyên từ bizcity-platform `8cc16cc`: `packages/contracts/vectors/users-auth-algorithms.vectors.json`, `users-auth.vectors.json`, `users-auth.schema.json`.
  - **Danh sách mật khẩu phổ biến:** `packages/platform/db/auth/common-passwords.txt` — 10 021 mục từ SecLists `xato-net-10-million-passwords-1000000.txt` (**MIT**, © Daniel Miessler; lọc 10–128 ký tự, NFKC + chữ thường, theo tần suất) + `commonSample` của chuẩn + vài mật khẩu tiếng Việt; nguồn, băm tệp nguồn và lệnh sinh lại ở `db/auth/README.md`.
  - Runtime action (chỉ thêm): `ActionDef.publicWrite { reason }` — action ghi công khai có khai báo cho cửa trước đăng nhập (bỏ qua Idempotency-Key, cấm mở cho trợ lý); `ActionDef.secretInput` — băm đầu vào của bằng chứng tính trên bản đã che (R-USER-30); `ctx.http` (IP, user-agent, cookie, header phản hồi; null ngoài HTTP); `readCookie`. `ERROR_REASONS` thêm 13 lý do §4d.
  - Migration **0021** (`users`: `password_set_at` — backfill `created_at` chỉ ở lần thêm cột —, `must_change_password`, `invited_at`, `invited_by`, `signup_pending`, `failed_login_count`, `locked_until`; bảng `user_sessions`) · **0022** (`user_tokens`, `auth_throttle` + hàm `bizcity_auth_throttle_hit`). RLS FORCE trừ `auth_throttle` (bảng cơ chế trước đăng nhập, khoá băm). `CORE_COVERED_BY_KETOAN`: hai dòng "chờ" (R-FLOW). Lịch `core.auth-cleanup` (4 giờ sáng) dọn phiên / mã quá 30 ngày, bộ hãm quá 1 ngày.
  - Kiểm: `users-auth-policy.test.mjs` 12 / 12 (mọi ca vector: 18 mật khẩu, 15 tạm khoá, 16 đăng nhập, 9 làm mới, 10 trạng thái…; danh sách ≥ 10 000 chứa `commonSample`; khuôn `LoginResult` / `MeResult` đúng / sai). `auth-actions.test.mjs` 16 / 16 trên Postgres thật + Fastify inject, vai `oc_app` (RLS). Đột biến 6 bản đều bị bắt: dùng lại vé chỉ bị từ chối (không thu hồi họ) · không ghi `locked_until` · bỏ scrypt ở email lạ (tỷ lệ thời gian 0,24) · không đếm email lạ · `checkSession` bỏ kiểm `revoked_at` · băm đầu vào chứa mật khẩu thật.
  - Chưa làm (lát sau): mã một lần (mời / quên / đặt lại / đăng ký — lát 2), `core.users.*` / `core.roles.*` (lát 3), cài đặt `bizcity.auth.*` (đang dùng số mặc định), đổi mật khẩu sai chưa đếm vào tạm khoá.

### Sửa (TEST-ENV-ORDER — test chạm CSDL dev; lỗi chập chờn của pnpm test trên Windows; lane I)
- 2026-12-05 — <!-- [2026-12-05 02:17 PM Johnny Chu - Chu Hoàng Anh] TEST-ENV-ORDER --> `packages/platform/test/_csdl.mjs`: `csdlMoi` ở lần gọi đầu kiểm cấu hình lõi đã trỏ đúng CSDL thử; tệp nào nạp lõi trước thì dừng ngay, nêu cách sửa. `about.test.mjs` trước đây chạy `core.meta.about` vào CSDL dev của open-ketoan (`localhost:5434`) do thứ tự import — đã sửa. `authz-manifest.test.mjs` bỏ qua có lý do khi thiếu repo `bizcity-platform` cạnh bên (trước: ca ngược "đạt" nhờ lỗi thiếu tệp). Ghi L-160: tệp test hỏng không lời trên Windows là `node.exe` sập native (`0xC0000409`); cùng bộ trên Linux 3 lượt không sập. L-159; đóng L-31.

### Thêm (Trust Engine TE-1 đợt 6 — ma trận tương thích với app thật vào lượt đo; lane I theo lệnh chủ)
- 2026-12-04 — <!-- [2026-12-04 09:14 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 6 --> **`tools/trust-scoreboard.mjs`:** máy kiểm khai được `requires.env` (repo app trên máy đo); thiếu ⇒ SKIPPED, không bao giờ PASS; bằng chứng ghi commit của repo app, không ghi đường dẫn máy. Thước đo `0.2-draft`: `T04.matrix` chạy `tools/ma-tran-app.mjs` thật.
  - Lần đo: lõi 87,0 / 100, độ phủ 95 % (trước 87 %), 3 blocker; `T04.matrix` FAIL thật — open-cake 42 lỗi kiểu mới (kysely 0.27 ↔ 0.28), open-ketoan không đo được vì nền riêng trôi (**L-158**).

### Tài liệu (USERS-CORE — người dùng, đăng nhập, vai theo đơn vị về lõi; chờ chủ duyệt; lane T · I)
- 2026-12-04 — <!-- [2026-12-04 09:00 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE --> Thiết kế [PHASE-003 · 50](docs/phases/PHASE-003-KHUNG-QUAN-TRI-CHUNG/50-NGUOI-DUNG-DANG-NHAP-VAI.md) + mockup u1…u9 (`docs/ui/mockup-src/nguoi-dung-vai.html`, ảnh `docs/ui/mockup-shots/u*`), **chờ chủ duyệt**, chưa có mã: `core.auth.*` (đăng nhập mật khẩu, làm mới phiên, đăng xuất, quên / đặt lại, nhận lời mời, tự đăng ký theo cài đặt), `core.users.*` (mời, tạo mật khẩu tạm, khoá / mở khoá, đặt lại, thu hồi phiên), `core.roles.*` (vai theo đơn vị, gán / thu hồi có bằng chứng, lịch sử); đề xuất migration 0021 / 0022 (chưa giữ số); bước đầu là mở rộng chuẩn `bizcity_users@1` 1.2.0 + `BIZCITY-ERRORS`. SSO để sau.

### Thêm (chuông thông báo + mở lại việc nhập nền — S005-F8-3 đợt 2; lane I)
- 2026-12-04 — <!-- [2026-12-04 07:23 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 (chuông, lane I) --> **web-shell `NotificationBell`:** 🔔 với số chưa đọc, bảng thông báo (chấm chưa đọc, giờ, "Đánh dấu đã đọc"), đọc lại mỗi 60 giây; máy chủ chưa gắn `core.notify.*` thì không vẽ. Bấm thông báo `/imports/<id>` ⇒ `ImportJobView` mở lại sheet của việc nhập nền (đang chạy · có lỗi · chờ ghi · đã ghi).
  - App mẫu: gắn `core.notify.mine` / `core.notify.read`, 🔔 trên thanh trên, đường `#/imports/<id>`.

### Đổi (DX-LOADER — bộ nạp module drop-in dùng chung; chủ chốt 2026-12-04; lane I)
- 2026-12-04 — <!-- [2026-12-04 08:18 PM Johnny Chu - Chu Hoàng Anh] DX-LOADER --> `@bizcity/module-sdk/dev-loader` (đường vào riêng, mặt tiền của module không xuất): `createDropInLoader({ dir, lockFile })` với `inspect` / `install` / `load`, theo PHASE-005 · 50 §7 (L-1…L-7). Hành vi giữ nguyên: lock, băm mã trước khi import, người duyệt, dry-run. Chặn khi `NODE_ENV=production`. Lõi không đổi. personal-assets và minimal-app bỏ hai bản bộ nạp riêng, chỉ giữ `modules.mjs` mỏng; hai khuôn lên 0.2.0. Test `packages/platform/test/dev-loader.test.mjs` (không cần CSDL) 6/6, 7 đột biến đều bị bắt; test vòng đời trên CSDL của hai app vẫn đạt.

### Thêm (S005-F8-2 — thao tác hàng loạt chạy ở máy chủ; lane T)
- 2026-12-04 — <!-- [2026-12-04 07:30 PM Johnny Chu - Chu Hoàng Anh] S005-F8-2 --> **`core.bulk.run`** (`POST /api/v1/bulk`, `@bizcity/platform/entity/bulk`, app gắn `mountActions(app, BULK_ACTIONS)`): `{ screen, action, ids (1–500, không trùng), input? }` ⇒ `{ action, total, done, failed, results[{ id, ok, code?, message?, remedy?, data? }] }`. Chỉ chạy action **đã khai** ở `bulk` của màn và người gọi thấy trong metadata màn (thiếu quyền ⇒ FORBIDDEN; chưa khai / action đọc ⇒ VALIDATION_ERROR kèm `remedy`); không có UPDATE hàng loạt bằng SQL.
  - Mỗi dòng là một lần `runAction` của action đích với đúng ngữ cảnh người gọi (quyền, phạm vi chi nhánh, kiểm input, bằng chứng, sự kiện), giao dịch riêng: dòng lỗi không huỷ dòng đã xong, không chặn dòng sau. Khoá dòng = `<Idempotency-Key>:<id>` (dài quá 128 ⇒ băm) ⇒ gửi lại lượt hỏng giữa chừng không làm đôi dòng đã xong; gửi lặp cùng khoá ⇒ phản hồi lần đầu.
  - Tối đa 2 lượt cùng lúc mỗi tiến trình (lượt giữ một kết nối suốt lúc chạy, mỗi dòng mượn thêm) — lượt vượt bị từ chối ngay `RATE_LIMITED`, gửi lại cùng khoá sau đó. Không mở cho trợ lý AI / MCP.
  - `ActionContext.idempotencyKey` (chỉ thêm): khoá của lời gọi, để action dẫn khoá con ổn định. `screen.ts` thêm `getScreen`, `screenBulkAction`.
  - Kiểm: `bulk-run.test.mjs` 7 / 7 trên Postgres thật (5 ID: 1 không có + 1 đơn vị khác ⇒ 3 xong / 2 NOT_FOUND; dòng ghi rồi ném chỉ huỷ phần nó; phạm vi chi nhánh theo dòng; gửi lặp; khoá dòng; giới hạn đồng thời; `.omit` — L-138). Đột biến: bỏ kiểm "đã khai" · dừng ở dòng lỗi · ném lỗi dòng ra ngoài · bỏ kiểm quyền metadata · một khoá cho mọi dòng · bỏ giới hạn đồng thời ⇒ đều có test hỏng. Màn web-shell vẫn gọi từng ID (`runBulk`) — lane I chuyển (LANES §8).

### Đổi (DX-UI-DETAIL — khối Hoạt động của màn chi tiết theo chuẩn view framework; chủ báo 2026-12-04; lane I)
- 2026-12-04 — <!-- [2026-12-04 06:09 PM Johnny Chu - Chu Hoàng Anh] DX-UI-DETAIL --> `@bizcity/web-shell`: một khối `ActivityFeed` dùng chung cho chi tiết bản ghi (`EntityActivities`) và chứng từ (`DocumentDetail`) — thẻ có viền như phần Thông tin, ô ghi chú kiểu ô nhập chuẩn (viền, vòng focus), nút **Gửi** màu chính bên phải + đếm ký tự + Ctrl+Enter, dòng thời gian không đánh số (chấm theo loại), giờ **địa phương** `dd/mm/yyyy HH:mm` (trước: cắt chuỗi UTC). Ô Thông tin trống hiện "—". Lõi `@bizcity/platform`: `<key>.activities` và `core.document.detail` trả thêm `actorName` / `createdByName` (`users.full_name` **cùng đơn vị**; người đơn vị khác / tác nhân không phải người ⇒ `null`, giao diện hiện "Người dùng #<số>" / "Hệ thống") — thôi hiện mã thô `user:1`. Kiểm: `entity-activities.test.mjs` (tên cùng đơn vị, không lộ tên đơn vị khác), `web-shell.test.mjs`, trình duyệt thật bước `detail-activities` (13 / 13 bước trên app chạy thật). LOI-DA-GAP L-157.

### Thêm (DX-P1A-6 — khung module trên app mẫu thứ hai; đặc tả DX/AX §5.4 mục 6; lane I)
- 2026-12-04 — <!-- [2026-12-04 07:40 PM Johnny Chu - Chu Hoàng Anh] DX-P1A-6 --> `templates/minimal-app` có thư mục `modules/`, bộ nạp `modules.mjs` và lệnh `run.mjs modules discover | install | enable | disable`, cùng vòng đời với personal-assets. Module `insurance` của personal-assets thả **nguyên xi** (cùng băm mã) chạy được trong app tạo từ minimal-app: lược đồ riêng `mod_insurance`, tắt / bật giữ dữ liệu, cài lại không trùng, mã bị sửa thì bị bỏ qua. Test `templates/minimal-app/test/modules.test.mjs` 4/4. Nợ: bộ nạp đang có hai bản (đề xuất gom vào `@bizcity/module-sdk`, cần chốt thiết kế).

### Thêm (TPL-0.1 — khuôn mẫu app / template drop-in; chủ chốt 2026-12-04; lane I)
- 2026-12-04 — <!-- [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 --> `tools/opensilk-template.mjs` (tạm, `@bizcity/cli` gom sau) theo `bizcity_template@1` 0.1.0-draft (bizcity-platform #60): `list` / `check` / `digest` / `create --dry-run`. Kiểm TPL-1…7 chỉ đọc tệp, không chạy mã của khuôn. App tạo ra ghi `bizcity.template.lock.json`. Khuôn `templates/minimal-app` (một thực thể, PostgreSQL thật + RLS, 4 test nghiệm thu) và `examples/personal-assets`. personal-assets tìm lõi qua `core.mjs` (`OPENSILK_CORE` hoặc thư mục cha), không còn `../../packages`. Bản clone sạch: tạo app ra ngoài repo, 4/4 + 16/16 test nghiệm thu đạt. Hướng dẫn `docs/guides/FIRST-TEMPLATE.md`. `pnpm test` chạy thêm `templates/*/test`. Test tên CSDL thử (L-155) quét thêm `examples/` và `templates/`.

### Thêm (S002-5 = S004-W4-4 — `core.trace.lookup` truy nguồn chứng từ; lane T)
- 2026-12-04 — <!-- [2026-12-04 06:50 PM Johnny Chu - Chu Hoàng Anh] S002-5 --> **`core.trace.lookup`** (`core/trace-lookup.ts`, quyền `documents:read`, `GET /api/v1/trace`, MCP / trợ lý chỉ đọc; app gắn `TRACE_ACTIONS`): từ **đúng một** trong `docRef` · `traceId` · `requestId` (kiểm ở handler, không `.refine` — L-138) trả chuỗi `document_links` hai chiều **trong CSDL này**, có trần độ sâu / số nút (`truncated`, `truncatedBy`). Mỗi nút: loại, số, trạng thái, đơn vị, phiên bản mới nhất, số tệp, gói đã gửi tới bản cài khác và gói nhận về.
  - Ngoài phạm vi chi nhánh của vai ⇒ nút "Không xem được" (không doc_ref, không dữ liệu, không duyệt tiếp — Q-DD-4).
  - Chứng từ không ở đây ⇒ **gợi ý app kế**: bản cài đã gửi gói gắn ref tới đây (`inbox`) hoặc đã nhận gói gắn ref từ đây (`delivery`); không gì gắn ⇒ `known: false` + danh sách bản cài đã nối.
  - `traceId` / `requestId` ⇒ điểm bắt đầu từ `audit_logs` và gói gửi / nhận cùng trace / yêu cầu.
  - Kiểm: `trace-lookup.test.mjs` 7 / 7 (Postgres thật); đột biến 6 / 6 bị bắt (lọc phạm vi, duyệt qua nút ẩn, trần độ sâu, gợi ý từ inbox / delivery, sai `via`). Màn bàn điều tra là của lane I (S006-I4-2).

## [0.8.0-beta.2] — 2026-12-04
<!-- [2026-12-04 05:50 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.2 — lane R; bản vá zod 4 phát hiện khi open-ketoan chạy thử trên beta.1. Xoá đợt A dời sang beta.3 (PHASE-004 · 50 §3: điều kiện "open-ketoan lên beta.N đạt" chưa xong). -->

> **Bản thử (pre-release).** Bản vá zod 4 của lõi (khối ZOD4-BETA2) + các khối lane I / T đã merge sau beta.1 (dưới). Nâng từ beta.1: không migration mới, không đổi phụ thuộc.

### Thêm (Trust Engine TE-1 đợt 5 — Trust Foundation Scoreboard máy sinh; lane I theo lệnh chủ)
- 2026-12-04 — <!-- [2026-12-04 06:52 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 5 --> **`tools/trust-scoreboard.mjs`** + thước đo `docs/trust/trust-rubric.json` (Trust-100, 0.1-draft, trọng số chờ ADR): chạy test / máy kiểm thật làm bằng chứng, chấm điểm bảo thủ (chỉ PASS có điểm; bỏ qua / chưa chạy / bằng chứng cũ không bao giờ thành PASS), độ phủ, blocker, "tạm"; lõi và app tính riêng. Bản đọc: `docs/trust/TRUST-SCOREBOARD.md`.
  - Lần đo đầu: lõi 87,0 / 100 (độ phủ 87 %, 3 blocker — ba trụ cột chưa có bằng chứng), app personal-assets 32,0 / 100 (6 trụ cột chưa có phép kiểm cho app). Cả hai TẠM.

### Đổi (UX-0.3 — bộ màu theo open-ketoan "Sáng"; chủ chốt 2026-12-04; lane I)
- 2026-12-04 — <!-- [2026-12-04 05:36 PM Johnny Chu - Chu Hoàng Anh] UX-0.3 --> `@bizcity/web-shell` `ui-kit-tokens.ts` (token một nguồn của `bizcity_ux@1`, bizcity-platform #59 0.3.0-draft): **màu** đổi sang bộ "Sáng" của open-ketoan — `--primary #235da7` / hover `#1f5293` / soft `#dce5f1`, nền `#e9edf4`, viền `#c9d1de`, chữ `#1c273b` / `#5a6574`, trạng thái theo `theme.css` của open-ketoan. Tên token, phông, bán kính, khoảng cách không đổi ⇒ app đè giá trị không vỡ. Khung trang app mẫu: menu trái nền trắng + viền phải, mục đang mở nền xanh nhạt + vạch trái (như `html.gd-xanh.gd-sang`). Tương phản WCAG: chữ trắng / màu chính 6,57, hover 7,82. Kiểm: `ui-kit.test.mjs`, trình duyệt 12 / 12 bước trên app thật.

### Sửa (ZOD4-BETA2 — ba chỗ lõi đổi nghĩa khi lên zod 4; lane R)
- 2026-12-04 — <!-- [2026-12-04 05:50 PM Johnny Chu - Chu Hoàng Anh] ZOD4-BETA2 --> **`manual_journal` bị từ chối mọi lần:** khuôn khai `invoice: z.undefined()` — zod 4 coi là trường bắt buộc ⇒ "invoice: thiếu". Nay `z.undefined().optional()` (vẫn từ chối khi gửi `invoice`).
- 2026-12-04 — <!-- [2026-12-04 05:50 PM Johnny Chu - Chu Hoàng Anh] ZOD4-BETA2 --> **Sửa thực thể ghi đè trường có mặc định:** `defineEntity` dựng khuôn sửa bằng `.partial()` của khuôn tạo; zod 4 vẫn áp `.default()` cho trường vắng ⇒ PATCH một trường đặt lại các trường có mặc định. Nay khuôn sửa dựng từ khai báo, bỏ mặc định. `replicaProjector` dùng cùng khuôn (không áp mặc định cho cột vắng trong feed).
- 2026-12-04 — <!-- [2026-12-04 06:00 PM Johnny Chu - Chu Hoàng Anh] ZOD4-BETA2 --> **Câu báo lỗi kiểm route ra tiếng Anh:** `fastify-type-provider-zod` 7 bỏ `params.issue` (mã ở `keyword`, đường dẫn ở `instancePath`) ⇒ `error.details` / `error.fields` rơi về câu zod tiếng Anh, mất nhãn trường. Nay dựng lại issue ⇒ "Tên: tối đa 255 ký tự", "Dòng phiếu › dòng 1 › Mã: thiếu" như trước.
- 2026-12-04 — <!-- [2026-12-04 05:50 PM Johnny Chu - Chu Hoàng Anh] ZOD4-BETA2 --> Test hồi quy `packages/platform/test/zod4-hoi-quy.test.mjs` (hỏng 3 / 3 trên beta.1, đạt trên beta.2).
- **Lưu ý cho app khi lên zod 4** (đo trên open-ketoan): `z.record(v)` một đối số bị bỏ; `z.record(z.enum(...), v)` nay bắt buộc ĐỦ mọi khoá (dùng `z.partialRecord`); `.default({...})` của object không còn chạy khuôn con (dùng `.prefault`); `.partial()` của khuôn có mặc định vẫn áp mặc định; `.omit()` cấm trên object có refine (`mountActions` gọi `.omit()` ⇒ input của action không được kèm `superRefine` ở gốc).

### Thêm (DX-UI Q-DT-3 / Q-DT-4 — bảng dữ liệu bước 1; chủ chốt 2026-12-04; lane I)
- 2026-12-04 — <!-- [2026-12-04 02:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT --> **Dòng tổng theo bộ lọc:** cột khai `sum` (`field.money(…, { sum: true })`) ⇒ metadata màn mang `sum`, `ListScreen` xin `sums=1` và vẽ `<tfoot>` từ `meta.sums`. Tổng do CSDL cộng cho cả bộ lọc, không phải trang đang thấy. Lõi không cộng lẫn (`sumOnlyWith`) ⇒ "—" kèm lời nhắc. **Sắp nhiều cột:** Shift + bấm tiêu đề thêm / đảo cột; tiêu đề hiện thứ tự (↑1 ↑2) và `aria-sort`. Kiểm: `list-ux.test.mjs` 4 / 4; trình duyệt `totals-and-multisort` trên app thật (tổng 151 070 000 = tổng 14 ô; ngày tăng trong từng nhóm).

### Sửa (DX-UI Q-DT-5 — sheet của view framework mở thành lớp phủ; chủ chốt 2026-12-04; lane I)
- 2026-12-04 — <!-- [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 --> web-shell `SheetFrame`: lọc, thêm, sửa mở thành lớp phủ cố định bên phải (điện thoại: từ dưới lên), không còn đẩy bảng xuống (L-156). Esc / bấm nền đóng, không đóng khi đang lưu, khoá cuộn, con trỏ vào ô đầu. Form mở trên danh sách (thêm) hoặc chi tiết (sửa; Huỷ về chi tiết). Ô chọn enum trong lọc có "tất cả". App mẫu nạp `UiKitStyles` ở gốc (token `--overlay`). Kiểm: `ui.test.mjs` thêm bước sheets-are-overlays; web-shell + app mẫu 201 / 201.

### Sửa (HOTFIX-TEST — tên CSDL thử trùng giữa hai tệp; lane T)
- 2026-12-04 — <!-- [2026-12-04 12:10 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST --> `search.test.mjs` dùng chung tên CSDL thử `oc_t_search` với `document-search.test.mjs` ⇒ chạy song song thì tệp này xoá CSDL tệp kia đang dùng (chập chờn, LOI-DA-GAP L-152). Đổi tên; thêm `ten-csdl-duy-nhat.test.mjs` chặn tên trùng về sau (không cần CSDL; trả tên cũ về thì bộ kiểm hỏng đúng cặp tệp).

- 2026-12-04 — <!-- [2026-12-04 12:10 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST --> `search.test.mjs` dùng chung tên CSDL thử `oc_t_search` với `document-search.test.mjs` ⇒ chạy song song thì tệp này xoá CSDL tệp kia đang dùng (chập chờn, LOI-DA-GAP L-155). Đổi tên; thêm `ten-csdl-duy-nhat.test.mjs` chặn tên trùng về sau (không cần CSDL; trả tên cũ về thì bộ kiểm hỏng đúng cặp tệp).

### Thêm (màn "Nhập từ tệp" — S005-F8-3, mockup n1…n7 chủ duyệt 2026-12-03; lane I theo bàn giao #288)
- 2026-12-04 — <!-- [2026-12-04 10:38 AM Johnny Chu - Chu Hoàng Anh] S005-F8-3 màn nhập (lane I) --> **web-shell:** nút **"Nhập…"** trên danh sách (khi màn khai `import`) mở sheet bốn bước ① Chọn tệp · ② Ghép cột · ③ Chạy thử · ④ Ghi (`import-sheet.tsx`, phần thuần `import-model.ts`). Có lỗi thì không ghi dòng nào; tệp hơn 5 000 dòng chuyển sang nhập nền (theo dõi tiến độ, Huỷ việc, tải lỗi .csv, "Ghi" khi chờ ghi); cách ghép cột đã nhớ được ghép sẵn.
  - App mẫu: Sổ tài sản bật `import: true`; gắn `IMPORT_ACTIONS` + `registerJobs(IMPORT_JOBS)`.
  - Chưa có: chuông `/imports/<id>`, nút khoá khi thiếu quyền (cần lõi gửi `import` kèm `allowed: false`), lọc các dòng vừa nhập.

### Thêm (Trust Engine TE-1 đợt 4 — diễn tập sao lưu → khôi phục; lane I theo lệnh chủ)
- 2026-12-04 — <!-- [2026-12-04 09:34 AM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 4 --> **Diễn tập khôi phục có test** (`dien-tap-khoi-phuc.test.mjs`, Postgres thật): sao lưu → đổi dữ liệu và lược đồ → khôi phục ⇒ dữ liệu và lược đồ trùng bản trước sao lưu, database cũ giữ để lùi; tệp sao lưu hỏng ⇒ từ chối, site nguyên vẹn. Trước đợt này sao lưu / khôi phục site chưa có test nào.
  - Chỉ thêm test, không đổi mã chạy. Ghi **L-154**: lược đồ điều khiển (`sites`, `site_backups`) vẫn chỉ ở open-ketoan — lõi chưa tự dựng được registry nhiều site.

### Thêm (Trust Engine TE-1 đợt 3 — DB Doctor: lược đồ theo từng mục; lane I theo lệnh chủ)
- 2026-12-03 — <!-- [2026-12-03 10:54 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 3 --> **Ảnh chụp lược đồ** (`db/schema-snapshot.ts`, chỉ đọc catalog): `schemaSnapshot`, `diffSchemas`, `schemaFingerprint`, `itemFingerprint` — so hai CSDL theo từng cột / ràng buộc / chỉ mục / trigger / chính sách RLS / view, nói rõ mục nào lệch.
  - **`tools/kiem-luoc-do.mjs`** so theo định nghĩa (trước: chỉ tên): khác có chủ ý khớp theo dấu vân, tách migration app hoãn khỏi lệch thật, `--json`, `--hooks none` cho app không phải open-ketoan, chỉ tạo / xoá CSDL tên `oc_*_test` theo worktree. Có test trong `pnpm test`.
  - **Hành vi đổi cho người chạy công cụ:** khác nhau về mặc định / chỉ mục / chính sách trước đây không bị báo, nay báo KHÔNG ĐẠT. open-ketoan origin/main: ĐẠT (9 khác có chủ ý, gồm `setting_values_scope_type_check` mới ghi — **L-153**).

### Thêm (Trust Engine TE-1 đợt 2 — vòng SelfCheck → kế hoạch → sửa F1 → kiểm lại độc lập; lane I theo lệnh chủ)
- 2026-12-03 — <!-- [2026-12-03 10:35 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 2 --> **Sổ recipe sửa** (`inspect/repair.ts`, EXPERIMENTAL tới khi có ADR): mức rủi ro F0…F4 (F4 không khai được; F1 chỉ đổi dữ liệu sinh ra; F2 / F3 chỉ lập kế hoạch), kế hoạch cố định có băm + hạn 15 phút, lúc áp kiểm lại băm · hạn · phiên bản recipe · quyền · lỗi còn y như lúc lập (chống TOCTOU), áp một lần không thử lại, **kiểm lại độc lập** bằng chính phép kiểm ⇒ VERIFIED / FAILED, áp chồng cùng lúc ⇒ BLOCKED. Recipe đầu `core.modules.refresh-disabled-cache` (F1) cho phép kiểm mới **`MODULES_CACHE_FRESH`** (đệm phân hệ tắt lệch `tenant_modules`, lớp lỗi L-11 / L-119). `inspect-repair.test.mjs` 4 / 4 trên Postgres thật.
  - **Kết quả kiểm có trạng thái chung** (`system/diagnostics.ts`, chỉ thêm): `ran`, `status` (PASS · FAIL · WARN · NOT_APPLICABLE · UNKNOWN · BLOCKED · SKIPPED), `reason`, `notRun` — phép kiểm không chạy được không còn đọc như lỗi dữ liệu (**L-139** đã sửa); `level` giữ nguyên để cổng khoá sổ không đổi.
  - **Ghi đè phép kiểm không còn im lặng:** phép kiểm KHÁC cùng mã ⇒ ghi lại + cảnh báo, khai `replaces` để nêu lý do; phép kiểm `DIAGNOSTIC_OVERRIDES` (**L-152**).

### Sửa (DX-UI — màn danh sách / khung trang theo phản hồi của chủ 2026-12-04; lane I)
- 2026-12-04 — <!-- [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI --> web-shell: nút chính không còn nhạt khi rê chuột (L-148); `ListScreen` tự **tải tệp** xuất csv / json / ndjson / xlsx khi app không truyền `onExported` (`downloadExport`, L-149); ô tìm vẽ lại theo `q` trên URL (L-150); bộ lọc "trống / có giá trị" có lựa chọn đầu "tất cả". App mẫu: một khung trang chung `examples/web/app.css` (personal-assets nạp `/shell.css`): menu dọc, hover rõ (nền thẻ + chữ màu chính), mục đang mở có vạch trái, chân trang góc dưới phải (L-151). Kiểm: `web-shell/test/list-ux.test.mjs` 3 / 3; kiểm trình duyệt thêm layout-sidebar-footer · hover-visible (tương phản 6,24) · export-downloads.

## [0.8.0-beta.1] — 2026-12-04
<!-- [2026-12-04 10:20 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.8.0-beta.1 — lane R (người phát hành duy nhất, LANES §1); PHASE-004 · 50 §3: beta.1 = đợt A đánh dấu ngừng dùng, chưa xoá. Chủ chỉ đạo 2026-12-04 ("làm tiếp" sau khi open-ketoan lên 0.7.8). -->

> **Bản thử (pre-release).** Gom mọi thay đổi trên `main` từ 0.7.4 (các bản 0.7.5–0.7.8 phát hành từ nhánh bảo trì `release/0.7` đã gộp xuôi vào đây).
>
> **Lưu ý khi nâng từ 0.7.x — có phá vỡ**
> - **Phụ thuộc:** `zod` 3.25 → **4.6.7**, `fastify-type-provider-zod` 4 → **7.0.0**, `kysely` 0.27 → **0.28.20** (SEC-1; vá GHSA-mrhx-c7xc-m3w5 và lỗ hổng SQL đường dẫn JSON của kysely). App dùng `zod` 3 phải nâng cùng lúc — hai bản `zod` trong một app làm hỏng kiểu ở ranh giới `defineAction` / schema route (đo trên open-ketoan: ≈ 51 lỗi kiểu, PHASE-004 · 50 §4a).
> - **Module tắt đổi hành vi** (DX-P1): module đã `registerModules` mà bị tắt ở đơn vị ⇒ `runAction` trả `MODULE_DISABLED` (REST, MCP, gọi trong tiến trình), `core.meta.menu` / `core.meta.screens` ẩn màn của module — xem khối DX-P1 dưới.
> - **Migration lõi mới:** 0016 – 0020 (lời mời chuyển chủ, tuỳ chọn cá nhân, nhật ký thay đổi + chỉ mục, việc nhập) — chỉ thêm bảng / cột / chỉ mục.
> - **Ngừng dùng (PHASE-004 · 50 đợt A), xoá ở 0.8.0-beta.2:** khu `@bizcity/platform/ketoan-legacy/*` (`installKetoanLegacy`, `ketoanMasterdata`, `ketoanSettingImpact`, `SYSTEM_ROLES`, `KETOAN_PERMISSIONS`, kiểu bảng kế toán); năm tệp trỏ đường cũ `masterdata/{catalog-ensure, default-warehouse, partner.repository}`, `documents/signature.routes`, `core/catalog-warn`; gói `@bizcity/accounting-contracts`. open-ketoan đã có bản riêng (`@ketoan/legacy`, `@ketoan/contracts` — open-ketoan #847) và không còn import các đường này.

### Ngừng dùng (S004-W2-7 — 0.8 đợt A; lane R)
- 2026-12-04 — <!-- [2026-12-04 10:20 AM Johnny Chu - Chu Hoàng Anh] S004-W2-7 --> Đánh dấu `@deprecated` toàn khu `ketoan-legacy`, năm tệp trỏ đường cũ và gói `@bizcity/accounting-contracts` (mô tả gói ghi "NGỪNG DÙNG"). Không đổi hành vi. `docs/scoreboard/ranh-gioi.json` giữ các dòng `chuyen_tiep` tới beta.2.

### Thêm (SYNC-BUCKETS — đối chiếu theo vùng, bizcity_sync@1 0.3.0-draft §5c; lane T)
- 2026-12-04 — <!-- [2026-12-04 10:40 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS --> Trục lớn hơn 50 000 dòng đối chiếu được: chủ trả số dòng + mã băm của từng vùng, bản chiếu tự tính cùng cách trên sổ nhận và **chỉ kéo digest của vùng lệch**.
  - **Hàm thuần** `core/sync/buckets.ts`: `bucketOf(id, bits)` (bits/4 ký tự hex đầu của sha256(UTF-8(id)), bits ∈ 4 · 8 · 12), `bucketHashes(rows, bits)` (dòng `id \t version \t 0|1` xếp theo **byte UTF-8** của id, nối `\n`, chỉ vùng có dòng). Đặt ở platform, không ở `@bizcity/contracts`: cần sha256 đồng bộ, contracts chạy cả ở trình duyệt nên không import `node:crypto`.
  - **Vector** chép từ bizcity-platform: `packages/contracts/vectors/buckets.vectors.json` (gồm ca `K22-！` / `K22-😀`: thứ tự UTF-16 ≠ UTF-8).
  - **Chủ:** `GET /api/v1/sync/:axis/digest/buckets?tenant=&bits=` ⇒ `DigestBuckets`; `GET /api/v1/sync/:axis/digest?tenant=&bucket=<hex>` ⇒ digest một vùng (quá 50 000 dòng ⇒ `400 SYNC_TOO_LARGE`). Cùng chữ ký, quyền đọc, "chỉ chủ phục vụ" như §5b. `bits` / `bucket` sai ⇒ `400 VALIDATION_ERROR` có `field`. Trục không có `AxisServe.buckets` ⇒ `404 SYNC_TARGET_UNKNOWN` cho đường vùng (không lặng lẽ trả cả trục). `tableAxisServe` tính mã băm và lọc vùng **trong SQL** (`sha256(convert_to(…))`, `string_agg … ORDER BY … COLLATE "C"`), không nạp dòng vào JS.
  - **Bản chiếu:** `peerDigestSource` có thêm `buckets`; `reconcileAxis` dùng vùng khi nguồn có `buckets`: 8 bit, vùng nào > 50 000 dòng ⇒ hỏi lại 12 bit, vẫn quá ⇒ `too_large`. Vùng chỉ chủ có ⇒ kéo; chỉ bản chiếu có ⇒ dòng bên này, không kéo. Chủ trả 404 cho đường vùng (bản 0.2) ⇒ lùi về đối chiếu cả trục. Kết quả (và đầu ra action `core.sync.reconcile.run`) có `buckets { bits, total, mismatched, fetched }`, `null` khi đối chiếu cả trục; số đếm và mẫu giữ nghĩa cũ. Lỗi của `PullError` giờ mang lý do của chủ (trước: `source_error`).
  - **Kiểm:** `sync-buckets.test.mjs` 7 / 7 trên Postgres thật (CSDL thử `en_US.utf8`): mã băm vùng SQL ≡ JS ở 4 / 8 / 12 bit với chữ có dấu, ngoài BMP, hoa / thường; digest một vùng đúng bằng lọc cả trục; bits / bucket sai; chữ ký phủ query; vùng quá trần; khớp ⇒ kéo 0 vùng; sửa một dòng ⇒ kéo đúng 1 vùng, mẫu `stale` đúng id; lệch bia mộ; vùng chỉ một bên; 8 ⇒ 12 bit; lùi về cả trục. `sync-vectors.test.mjs` 6 / 6. Cả nhóm `sync-*.test.mjs` 67 / 67.
  - **Đột biến** (đều bị bắt): sắp mặc định của JS trong `bucketHashes` (vector + SQL ≡ JS); bỏ `COLLATE "C"` (SQL ≡ JS); kéo mọi vùng thay vì vùng lệch (đối chiếu theo vùng + action); bỏ cờ ngừng khỏi dòng băm ở SQL (SQL ≡ JS + lệch bia mộ) hoặc ở JS (vector + SQL ≡ JS).

### Thêm (DX-P1B — nền DX: doctor, khởi động lại an toàn, VS Code, hướng dẫn; lane I)
- 2026-12-03 — <!-- [2026-12-03 10:47 PM Johnny Chu - Chu Hoàng Anh] DX-P1B --> `examples/personal-assets/run.mjs doctor [--json]`: 12 phép kiểm chỉ đọc. Gồm Node, pnpm, deps, dist cũ hơn src, `DATABASE_URL` (tên CSDL dev), PostgreSQL (lỗi ECONNREFUSED / 28P01 / 3D000… ⇒ nguyên nhân + lệnh sửa), vai không vượt RLS, migration chờ, duyệt mockup, module (sổ cài vs thư mục), cổng, trình duyệt. `--json` = một đối tượng JSON trên stdout; exit 0 / 1 / 2. Danh sách phép kiểm là đối tượng thuần để `bizcity doctor` (S005-BX-2) rút lên.
- 2026-12-03 — <!-- [2026-12-03 10:47 PM Johnny Chu - Chu Hoàng Anh] DX-P1B --> `dev`: lỗi CSDL dùng chung giải thích của doctor; `dev --watch` khởi động lại khi lưu (chế độ watch của Node; đo 4,4 s). `.env.example` nạp từ thư mục mẫu, biến sẵn có (không rỗng) thắng. `.vscode/tasks.json` + `launch.json`. Hướng dẫn `docs/guides/FIRST-APP.md`, `FIRST-MODULE.md`, `TROUBLESHOOTING.md`.
- 2026-12-03 — <!-- [2026-12-03 10:47 PM Johnny Chu - Chu Hoàng Anh] DX-P1B --> **Sửa L-146:** cổng duyệt chỉ so phần app khai (scope, màn, cột, tìm, lọc, động từ action, trường form). Trước đây lõi thêm định dạng xuất `xlsx` làm mọi lần duyệt mất hiệu lực. **L-147:** doctor thoát bằng `exitCode` (trên Windows, `process.exit` lúc socket đang đóng làm libuv huỷ tiến trình, exit 127).
- 2026-12-03 — <!-- [2026-12-03 10:47 PM Johnny Chu - Chu Hoàng Anh] DX-P1B --> **Cổng P1-B:** clone sạch, làm theo README, chỉ sửa `.env`; doctor, mockup, app chạy trên CSDL mới đều đạt kiểm trình duyệt; khung không bị sửa; 45 s máy (`EVIDENCE.md`). Test: `doctor.test.mjs` 2 / 2, DX-AT-02 thêm ca lõi đổi / app đổi.

### Thêm (DX-P1 — module thả vào: khám → cài → khởi động lại → bật / tắt / nâng; lane I, chạm tệp lane R / T — xem LANES §8)
- 2026-12-03 — <!-- [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 --> **Lõi, đổi hành vi:** module đã `registerModules` mà bị TẮT ở đơn vị ⇒ `runAction` trả `MODULE_DISABLED` (REST, MCP, gọi trong tiến trình — trước chỉ có `moduleGate` cho route và không nơi nào gắn), `core.meta.menu` / `core.meta.screens` ẩn màn của module đó. Action / màn của tiền tố không đăng ký vòng đời: không đổi.
- 2026-12-03 — <!-- [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 --> `defineEntity({ storage: { table, module } })`: bảng ở `mod_<khoá>`, SQL trên bảng chạy bằng vai `mod_<khoá>_rw` (ADR-0011 D4; nhật ký / sự kiện vẫn vai app); danh sách / xuất qua `ListDef.runAs`. Chưa nhận trường ref trên thực thể của module (báo lúc khai).
- 2026-12-03 — <!-- [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 --> `ensureModuleDb`: cấp vai `mod_<khoá>_rw` cho `SITE_APP_PARENT_ROLE` (mặc định `ketoan_app` ⇒ open-ketoan như cũ) + `DB_SET_ROLE`, bỏ chuỗi `ketoan_app` viết cứng (R-PLAT-1).
- 2026-12-03 — <!-- [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 --> `@bizcity/module-sdk` `inspectModuleDir`: khám thư mục module chỉ bằng đọc tệp (manifest bizcity_module@1, khoá / id, trùng khoá / action / quyền, hạ cấp, phụ thuộc + vòng qua `planModules`, đường dẫn trong thư mục thả, symlink, node_modules, script cài, tên migration, câu phá huỷ ⇒ cảnh báo), trả kế hoạch + mã băm (`hashModuleDir`). Không kiểm bản lõi (chuẩn bỏ `requiresCore` — `defineModule` kiểm khi nạp) và năng lực (chưa có bảng) — ghi trong `notChecked`.
- 2026-12-03 — <!-- [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-141 --> **Sửa (app mẫu trên main):** trang `examples/server.mjs` trắng từ khi web-shell có `i18n-core.js` / `i18n.js` — bộ lọc tên tệp web-shell không nhận chữ số ⇒ 404. Cho chữ số (vẫn không dấu chấm / gạch chéo); test `examples/personal-assets/test/web.test.mjs` duyệt cả `web-shell/dist`.
- 2026-12-03 — <!-- [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 --> `examples/personal-assets`: `run.mjs modules discover | install [--dry-run] --by | enable | disable`, `modules.lock.json` (ai, lúc nào, bản, băm), bộ nạp chỉ nạp module trong sổ khi băm khớp, module mẫu `modules/insurance`. Kiểm: `modules.test.mjs` 5 / 5, `module-upgrade.test.mjs` 1 / 1, `platform/test/module-gate.test.mjs` 2 / 2 (Postgres thật, vai `oc_app`).

### Thêm (DX-P0 — app đầu tiên: một yêu cầu → mockup → duyệt → app chạy; lane I)
- 2026-12-03 — <!-- [2026-12-03 08:25 PM Johnny Chu - Chu Hoàng Anh] DX-P0 --> `examples/personal-assets/`: app tài sản cá nhân dựng từ một câu yêu cầu. `run.mjs preview` vẽ mockup bấm được bằng chính web-shell + metadata màn của lõi, dữ liệu giả trong bộ nhớ, **không CSDL**; `approve --by` ghi lần duyệt kèm mã băm thứ đã xem; `dev` từ chối khi chưa duyệt / mockup đã đổi / tên CSDL không phải dev / `NODE_ENV=production`, chạy dưới vai không phải superuser (RLS có hiệu lực), `/api/v1/system/health/ready` báo đúng CSDL · lược đồ · RLS. Vòng sửa: migration 9102 chỉ thêm (hạn bảo hành + lọc sắp hết hạn), dữ liệu cũ giữ nguyên. Kiểm: 6 test trên Postgres thật (DX-AT-01…05, 07 — mã đề xuất), kiểm trình duyệt thật `test/browser-check.mjs` (Edge headless, không thêm phụ thuộc). Số đo: `EVIDENCE.md`.
- 2026-12-03 — <!-- [2026-12-03 08:25 PM Johnny Chu - Chu Hoàng Anh] DX-P0 --> `defineEntity`: tuỳ chọn `sum` cho trường number / money ⇒ cột danh sách có `sum`, gọi `sums=1` trả `meta.sums` (core/list.ts đã có, cộng numeric ở CSDL). Báo lỗi lúc khai nếu `sum` ở trường không phải số, trường `sensitive` (meta.sums tính trước bước che ⇒ lộ tổng) hoặc `list: false`. Kiểm: `entity-sum.test.mjs`.

### Thêm (S005-F8-3 nhập nền — tệp trên 5 000 dòng chạy thử + ghi ở nền; lane T, phần lõi)
- 2026-12-03 — <!-- [2026-12-03 11:10 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền --> Mỗi thực thể ghi được (`defineEntity` lớp config / record) có thêm **`<entity>.import-start`** (POST `<path>/import-jobs`): tệp tới **200 000 dòng · 50 MB · 200 cột** (Q-N-5). Lời gọi kiểm ngay tệp, ghép cột, cột bắt buộc, quyền cột nhạy cảm; việc nền `bizcity.platform.import-file` chạy thử mọi dòng rồi ghi. Tệp ≤ 5 000 dòng vẫn đi `<entity>.import` như cũ.
  - **Một bộ kiểm cho hai đường** (`EntityDef.importer`: ghép cột · kiểm từng dòng · ghi theo lô). Kiểm trùng trong CSDL hỏi theo lô 1 000 dòng; câu lỗi giữ như cũ.
  - **Có lỗi ⇒ không ghi dòng nào** (Q-N-2). Danh sách lỗi tải `.csv` qua `core.imports.errors` (giữ 1 000 lỗi đầu, `errorCount` là tổng). Ghi là một giao dịch: lỗi giữa chừng hay tiến trình chết thì không dòng nào được ghi; giao lại không nhân đôi.
  - **Mỗi người một việc chạy**, việc sau xếp hàng (subject `import:<người>`). Tiến độ đọc được trong lúc chạy. **Huỷ** được khi đang xếp hàng, đang chạy thử hoặc đang chờ ghi.
  - `autoWrite` (mặc định `true`): chạy thử không lỗi thì ghi luôn; `false` ⇒ chờ người bấm `core.imports.write`.
  - **Chuông** cho người nhập: có lỗi · chờ ghi · đã ghi · lỗi hệ thống. Tệp tải lên lưu ở kho tệp của lõi (loại `import-upload`) và **xoá khỏi ổ khi việc xong**. Kết quả + lỗi giữ **7 ngày**; lịch `bizcity.platform.import-cleanup` dọn hằng ngày.
  - Action `core.imports.list / get / errors / cancel / write`: chỉ việc của chính người gọi, không mở cho trợ lý / MCP.
  - **App bật:** `registerJobs(IMPORT_JOBS)` + `mountActions(app, IMPORT_ACTIONS)` (`@bizcity/platform/entity/import-jobs`). Chưa `registerJobs` ⇒ `import-start` báo `NOT_READY`.
- **Q-N-1:** khoá lõi `bizcity.import.mappings` nhớ cách ghép cột theo người + thực thể. Ghi khi nhập chạy ngay ghi xong hoặc khi bắt đầu nhập nền; màn đọc bằng `core.me.meta.list`. Nhớ không được (người không có dòng `users`) thì bỏ qua, không làm hỏng lần nhập.
- **Thiếu cột / ghép sai ⇒ `details.headers`** (tiêu đề của tệp) ở cả hai đường, để màn dựng ô ghép tay mà không tự đọc tệp ở trình duyệt.
- `<entity>.import` với tệp quá 5 000 dòng (hoặc CSV quá 8 MB) mà còn dưới trần nền ⇒ `VALIDATION_ERROR` có `details.background = true` và tên action nhập nền. Quá trần nền ⇒ `too_many_rows` / `too_large` / `too_many_cols` với câu "tách thành nhiều tệp", `details.fix = 'split'`.
- Migration **0020** `import_jobs` (RLS FORCE, không cấp quyền); `migrate-ketoan-legacy`: **chờ** R-FLOW. `core/sheet-read.ts` nhận trần đọc (`limits`), không còn trải mọi dòng vào `Math.max(...)`. `documents.attach` nhận `maxBytes` cho tệp tạm (≤ 64 MB); thêm `documents.removeTemporary`.
  - **Kiểm:** `import-nen.test.mjs` 10 / 10 trên Postgres thật, dispatcher thật: 6 000 dòng ghi đủ; lỗi ⇒ 0 dòng + `.csv`; chờ ghi rồi ghi; huỷ khi xếp hàng và khi đang chạy thử; hai việc một người chạy lần lượt; lô 6 hỏng ở CSDL ⇒ 0 dòng; vượt trần; tiêu đề khi thiếu cột; cột nhạy cảm; nhớ ghép cột; dọn hằng ngày. `entity*` · `jobs*` · `nen-tang` · `screen` · `user-meta` · `documents-events` · `file-links` 73 / 73.

### Tài liệu (S005-F8-3 giao diện — mockup màn "Nhập từ tệp", chờ chủ duyệt; lane T)
- 2026-12-03 — <!-- [2026-12-03 10:41 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 giao diện — mockup chờ chủ duyệt --> `docs/ui/NHAP-TU-TEP.md` + `docs/ui/mockup-src/nhap-tu-tep.html` (n1…n6) + 6 ảnh: bốn bước chọn tệp · ghép cột · xem trước + chạy thử · ghi, bốn trạng thái, điện thoại; theo đúng trường của `<entity>.import` / `import-template` (#278). Câu chờ chủ Q-N-1…4 (nhớ cách ghép theo người, không ghi một phần, trên 5 000 dòng, chỉ thêm mới). Chỉ tài liệu, không đổi mã.
  - <!-- [2026-12-03 10:46 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 giao diện — chủ trả lời Q-N-1…4 --> Chủ trả lời Q-N-1…4 (2026-12-03): Q-N-1, 2, 4 theo đề xuất; Q-N-3 **"Làm việc nền ngay"** — tệp trên 5 000 dòng chạy thử + ghi ở nền, báo chuông. Thêm khung **n7 "Nhập nền"** (ảnh thứ 7), sửa câu giới hạn ở n1 / n5 / n6, Checklist B thêm phần lõi cho nhập nền (lane T). Câu mới chờ chủ: Q-N-5 trần nhập nền (đề xuất 200 000 dòng · 50 MB, giữ kết quả 7 ngày).

### Thêm (SYNC-PULL-3 — chỉ mục nhật ký thay đổi; lane T)
- 2026-12-03 — <!-- [2026-12-03 10:36 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-3 --> Migration **0019**: chỉ mục `sync_changelog (tenant_id, axis, txid, id)` cho feed theo vị trí giao dịch; bỏ chỉ mục `(tenant_id, axis, id)` của 0018 (không còn câu nào dùng).
  - **Kiểm:** `sync-pull.test.mjs` 13 / 13 + `nen-tang`.
  - Khi tắt quét tuần tự, `EXPLAIN` của ba câu (đọc tiếp feed, vị trí đã chốt cao nhất, kiểm con trỏ) đều dùng `sync_changelog_pos_idx`, và câu feed không phải sắp lại.

### Thêm (Trust Engine TE-1 đợt 1 — checksum migration, Engineering Memory, kiểm kê TE-0; lane I theo lệnh chủ)
- 2026-12-03 — <!-- [2026-12-03 09:09 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine) đợt 1 --> **Checksum migration** (`db/migrate.ts`): mỗi tệp đã áp có dấu vân sha256 (CRLF / LF không tính là sửa); tệp đã áp bị sửa ⇒ `runMigrations` dừng **trước** khi áp bất cứ gì, lỗi `MIGRATION_CHECKSUM_MISMATCH` nêu tên tệp; dòng cũ chưa có dấu vân ⇒ ghi lần đầu (bản cài đang chạy không bị chặn); lối ra duy nhất là hook `acceptChecksumChange` trả lý do. Phép kiểm chỉ đọc `MIGRATION_CHECKSUM` (L1) trong sổ chẩn đoán sẵn có. `migrate.test.mjs` 15 / 15 trên Postgres thật (**L-140**).
  - **Hành vi đổi cho app:** sửa nội dung một migration đã áp ⇒ nâng cấp dừng. Đổi lược đồ bằng tệp mới.
  - **Engineering Memory:** `tools/kiem-loi-da-gap.mjs --json` (bản ghi tri thức sinh từ sổ, mã có tiền tố phạm vi `core.L-119`, vòng đời CANDIDATE → TRIAGED → REVIEWED → VERIFIED suy từ bằng chứng) và `--tim "<câu>"` (tìm tất định theo mã / gốc / tên test / từ khoá không dấu; chỉ VERIFIED là gợi ý dùng được). `kiem-loi-da-gap.test.mjs` 7 / 7 (TE-AT-29, TE-AT-30).
  - **Kiểm kê TE-0:** `docs/trust/TE-0-KIEM-KE.md` — bảng năng lực có đường dẫn / test / trạng thái và 7 phát hiện cần giao (TE0-1…7). Ghi **L-139** (phép kiểm không chạy được bị ghi như lỗi dữ liệu — mở, đợt 2).

### Thêm (S005-F8-3 phần nhập — nhập từ tệp Excel / CSV, ghép cột, xem trước, tệp mẫu; lane T)
- 2026-12-03 — <!-- [2026-12-03 09:00 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập --> `<entity>.import` của `defineEntity` nhận thêm **`file`** (`{ format: csv | xlsx, content }`, xlsx dạng base64) ngoài `rows` cũ. Nhận cũng một trong hai.
  - Thêm **`mapping`** (trường ⇒ tiêu đề trong tệp; `""` = bỏ trường). Không ghép thì tự khớp theo nhãn / tên / bí danh như cũ.
  - Kết quả thêm `columns` (cột nào ghép với tiêu đề nào, tự hay tay, bắt buộc), `unmatched` (tiêu đề không dùng), `preview` (20 dòng đầu đã đọc). Màn dùng kết quả này để hiện bước xem trước trước khi ghi.
  - Dòng trống giữa tệp bỏ qua. Thiếu cột ⇒ lỗi chỉ cách sửa.
  - Chạy thử vẫn là mặc định; có lỗi thì không ghi dòng nào, như cũ.
- **`core/sheet-read.ts`** đọc tệp, không thêm thư viện:
  - CSV: dấu phẩy hoặc chấm phẩy, ngoặc kép, xuống dòng trong ô, BOM.
  - XLSX: trang đầu theo quan hệ trong sổ, bảng chuỗi chung (nhiều đoạn, bỏ phiên âm), ô chữ `inlineStr`, ô công thức lấy giá trị đã lưu, ô trống giữ chỗ.
  - Ô số: số mũ đổi thành thập phân trên chuỗi, rồi làm tròn về 15 chữ số có nghĩa. Lý do: Excel lưu `0.000001` thành `9.9999999999999995E-7` nhưng người dùng thấy `0.000001`.
  - Tệp có mật khẩu hoặc không phải xlsx ⇒ lỗi có lý do. Trần 5 000 dòng, 200 cột, 8 MB.
  - Số không đoán định dạng (R-MONEY-13): `1.000,5` vẫn là chữ.
- **`<entity>.import-template`**: tệp mẫu `.xlsx`, dòng tiêu đề là nhãn trường, cột bắt buộc có `*`. Trường nhạy cảm chỉ có khi người gọi có quyền. Điền xong nhập lại được ngay (dấu `*` được bỏ khi ghép).
- **Kiểm:**
  - `entity-import-file.test.mjs` 5 / 5 trên Postgres thật. Đột biến 5 / 5 bị bắt: bỏ làm tròn 15 chữ số, giữ phiên âm, không bỏ dòng trống, bỏ qua ghép tay, không bỏ dấu `*`.
  - Test thực thể khác + `screen` + `decimal` 43 / 43.
  - Đọc tệp do **Excel thật** lưu trên máy dev: tiếng Việt, ô công thức, dòng trống, `0.000001` đều đúng.
- <!-- [2026-12-03 09:28 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập --> **Sửa trước khi merge:** `.refine()` trên input làm hỏng gắn HTTP (L-138); nay kiểm "rows HOẶC file" trong handler, test chặn tái phát (`input.omit` được). Test HTTP web-shell từng hỏng nay đạt 22 / 22.
- **Chưa có:** màn web-shell cho các bước nhập; nhập trên 5 000 dòng (việc nền).

### Thêm (KHUNG-I18N-3 — màn Cài đặt chung và menu ★ Bộ lọc dùng chung sang i18n; lane T)
- 2026-12-03 — <!-- [2026-12-03 08:24 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 --> **`@bizcity/web-shell`**: phần chữ thêm vào sau KHUNG-I18N-2 nay cũng đi qua khoá `shell`. Không provider ⇒ tiếng Việt y như trước.
  - **`shell-messages.ts`**: thêm **152 khoá** (`settings.*` 119 + `views.*` dùng chung 33) ⇒ bộ chuỗi `shell` có **342 khoá `vi`** và đủ **342 khoá `en`** (cùng bộ khoá, cùng bộ tham số `{tên}`).
  - **Màn Cài đặt chung** (`settings-screen.tsx`: `SettingsScreen`, `SettingEditSheet`, `SettingHistorySheet`) dùng `useT()`; phần thuần `settings-model.ts` (`settingValueText`, `settingSourceLabel`, `settingNote`, `groupSettings`, `settingInput`, `parseSettingInput`, `editProblems`, `setError`, `settingsError`) nhận `t` tuỳ chọn ở cuối, mặc định tiếng Việt.
  - **Menu ★ Bộ lọc** (`components.tsx` `SavedViews`: "Của tôi", "Dùng chung · đơn vị", hộp xoá, "Ai thấy", cảnh báo trùng tên, nút) dùng `t`; nối lại các khoá `views.*` của KHUNG-I18N-2 mà lần gộp nhánh bộ lọc dùng chung đã làm rơi. `saved-views-model.ts` (`sharedViewBy`, `sharedViewLine`, `sharedDeleteState`, `sharedOverwriteWarning`, `sharedViewsError`) nhận `t` tuỳ chọn; `BRANCH_LOCK` / `SHARED_WRITE_LOCK` giữ nguyên giá trị tiếng Việt (dựng từ `shellT`).
  - Giữ nguyên có chủ ý: tên khoá cài đặt, mã quyền (`settings:write`…), nhãn khoá của sổ cài đặt, tên bộ lọc, câu do máy chủ trả, viết tắt căn cứ "Đ… · K…" (`basisText`), định dạng số / ngày theo `vi-VN`.
  - Bằng chứng: so HTML của 58 trường hợp (màn Cài đặt ở ba bậc + bốn trạng thái, sheet sửa theo mọi kiểu ô / lớp / lỗi / hộp xác nhận lớp A, sheet lịch sử, menu ★ Bộ lọc ở mọi trạng thái, các hàm thuần) giữa `origin/main` và bản này: giống hệt từng byte (`cases=58 diff=0`, kể cả `<!-- -->`). Test `i18n-shell.test.mjs` thêm 3 test (khoá mới, lời gọi cũ = tiếng Việt cũ, provider `en`); toàn bộ test web-shell 168/168 qua; làm hỏng tra khoá trong `dist` ⇒ test mới đỏ.

### Sửa + Thêm (SYNC-PULL-2 — feed theo vị trí giao dịch, hạn giữ nhật ký, kéo ngay; lane T)
- 2026-12-03 — <!-- [2026-12-03 08:04 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-2 --> **Sửa lỗi #264:** feed xếp theo id nhật ký có thể mất dòng của giao dịch dài, vì thứ tự id khác thứ tự xid (LOI-DA-GAP L-137).
  - Feed giờ xếp và đặt con trỏ theo vị trí `(xid, id)`, chỉ phát dòng có `xid < xmin`. Con trỏ mới `c2.<xid>.<id>` / `s2.…`.
  - Con trỏ `c1` / `s1` của #264 ⇒ `SYNC_CURSOR_EXPIRED` ⇒ bản chiếu chụp lại. Chưa bản cài nào chạy #264.
  - `xmin` tính trên cả cụm Postgres: giao dịch dài ở CSDL khác làm feed **chậm**, không mất.
- **Hạn giữ nhật ký:** `bizcity.sync.changelog_keep_days` (mặc định 30) + lịch `core.sync-changelog-prune` (3 giờ sáng).
  - Mỗi lần dọn ghi mốc đã dọn `bizcity.sync.changelog_pruned`.
  - Con trỏ cũ hơn mốc ⇒ `SYNC_CURSOR_EXPIRED`, không âm thầm sót. Con trỏ đúng bằng mốc vẫn kéo tiếp được.
- **Kéo ngay:** `core.sync.pull.run` (`POST /api/v1/sync/pull/:peer/:axis`, `sync:manage`, có bằng chứng, không cho trợ lý).
- **Kiểm:** `sync-pull.test.mjs` 12 / 12. Ca mới: giao dịch xid nhỏ ghi id lớn (trong khi chạy và mỗi trang một dòng), con trỏ bản trước, dọn theo hạn, kéo ngay.
  - Đột biến 6 / 6 bị bắt: xếp theo id, bỏ lọc đã chốt, bỏ kiểm mốc, bỏ kiểm dòng con trỏ, nhận con trỏ c1, chụp không tính mốc.

### Thêm (S005-F8-3 phần xuất — danh sách xuất Excel; lane T)
- 2026-12-03 — <!-- [2026-12-03 08:33 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 xuất --> Mọi danh sách `bizcity_list@1` xuất thêm **`xlsx`** (mặc định có trong `exportFormats`; khai báo màn `export: ['xlsx']` không còn bị chặn lúc nạp).
  - Dùng `core/xlsx.ts` (KHUNG-REPORT-2), cùng bộ lọc, cùng trần 10 000 dòng. Cột `money` / `number` / `qty` là ô số thật; ô bị che giữ dạng chữ.
  - Kết quả xuất thêm `encoding` (`base64` cho xlsx, `utf8` cho các dạng khác).
  - **Kiểm:** `list-action` + `screen` + list* + entity* 42 / 42. Đột biến cột số thành chữ bị bắt.
  - **Còn của S005-F8-3:** phần nhập (ghép cột → xem trước → dry-run → ghi theo lô).

### Thêm (LOI-DA-GAP — loại KG lên P3: máy kiểm kiem-man; lane I)
- 2026-12-03 — <!-- [2026-12-03 08:40 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M4 — loại KG --> **`tools/kiem-man.mjs`** (chạy trong `pnpm test` qua `web-shell/test/kiem-man.test.mjs`, 3 / 3): KG-1 mỗi màn `*Screen` của web-shell phải có test VẼ màn qua HTTP thật (L-62); KG-2 mỗi `docs/tools/*.selfcheck.js` chỉ đọc, có nhánh SKIP, in `[claude-handoff] … failed= … skipped=`. Máy kiểm tìm ra hai màn chưa có test HTTP vẽ màn (**L-136**) — đã thêm ca ở `app-mau-http.test.mjs` (DetailScreen) và `authority-http.test.mjs` (DataAuthorityScreen); cất hai ca đi thì máy kiểm báo đúng hai màn. Sổ lỗi: 4 / 9 loại có máy kiểm (GD · QB · SO · KG).

### Thêm (LOI-DA-GAP — xử lý theo lộ trình: sổ lỗi lên M3, máy kiểm CSS; lane I)
- 2026-12-03 — <!-- [2026-12-03 08:20 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M3 / M4 --> Sổ lỗi **M2 ⇒ M3**: 51 / 63 dòng "đã sửa" có test (trước 29 / 62); sổ nợ 33 ⇒ 12. 15 dòng đã có test thật mà sổ chưa ghi tên; test mới `web-shell/test/loi-giao-dien.test.mjs` (L-07, L-22, L-23, L-25) + ca L-115 trong `loi-mo.test.mjs`.
  - **Máy kiểm `tools/kiem-css.mjs`** (loại GD lên P3; chạy trong `pnpm test` qua `web-shell/test/kiem-css.test.mjs`, 4 / 4): CSS-1 màu cứng / màu dự phòng ngoài TOKENS_CSS (L-24) · CSS-2 lớp không tiền tố `bz-` (L-26) · CSS-3 lớp `bz-*` trần ở hai hằng CSS (L-99) · CSS-4 trang dùng màn ui-kit mà thiếu `UiKitStyles` (L-124). Đọc CSS thật mà gói xuất, không regex nguồn.
  - **Sửa L-133** (máy kiểm bắt ngay): `.bz-sp` / `.bz-mono` trần ở cả `SYNC_MAILBOX_CSS` lẫn `SYNC_PEERS_CSS` ⇒ đưa vào phạm vi `.bz-mail` · `.bz-mail-pkg` · `.bz-peers`. Bản sửa đầu thiếu gốc `.bz-mail-pkg` làm mất chữ đơn cách ở chi tiết gói — đo trình duyệt bắt được; `ket-noi.selfcheck.js` thêm mục 8 (lớp tiện ích có kiểu thật): k1 / k4 / k5 PASS.
  - Nối máy kiểm sẵn có: L-83 ⇒ `kiem-bao-mat` SEC-6, L-86 ⇒ `kiem-tien` (đã thử chặn thật). Thêm **L-135** (`kiem-tien` lọt `Number(<tiền>)`), **L-134** (luật chữ dấu giờ / vá tệp lặp lại trong chính đợt này). Yêu cầu `kiem-dau`, mẫu `Number(`, `kiem-dem` vào `pnpm test` (lane R) và `kiem-hop-dong` (lane T) ở LANES §9.4.

### Thêm (LOI-DA-GAP — phân loại sổ lỗi + mức học; lane I)
- 2026-12-03 — <!-- [2026-12-03 07:45 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP phân loại --> Sổ lỗi `docs/LOI-DA-GAP.md` có mục **Phân loại và mức học**: mỗi dòng thêm cột **Loại** = `<GỐC> · P<n>` — 9 gốc (HD hợp đồng lệch · CU trạng thái cũ · QB quyền và bảo mật · DL dữ liệu và lược đồ · SO số và tiền · TG thời gian và đồng thời · GD giao diện · KG kiểm giả · QT quy trình và công cụ) × 5 mức phòng (P0 chưa phòng … P4 thiết kế loại bỏ), và thang trưởng thành M1–M5 cho cả sổ. Đánh giá hiện tại: **M2** (109 dòng, 98% hiểu gốc; 29 / 62 dòng đã sửa có test; chưa dòng nào nối máy kiểm theo loại; 4 / 6 lần lặp nằm ở luật chữ) + lộ trình lên M3–M5.
  - **Máy kiểm** `tools/kiem-loi-da-gap.mjs`: mã trùng, trạng thái ngoài bộ từ, Loại sai khuôn, P vượt bằng chứng ghi trong dòng, "mở" mà P > 0; dòng "đã sửa" MỚI chưa có test ⇒ chặn (sổ nợ `tools/kiem-loi-da-gap.no.json`, 33, chỉ giảm). Báo cáo GỐC × P, chuỗi lặp, mức M. Chạy trong `pnpm test` qua `packages/platform/test/kiem-loi-da-gap.test.mjs` (4 / 4).
  - Dọn sổ: mã trùng L-99 (dòng zod) đổi thành **L-131**; trạng thái "chờ merge #197 / #198 / #200 / #201" (đã merge) ⇒ đã sửa; "một phần", "tìm ra một gốc", "đã có công cụ" ⇒ bộ từ chuẩn; nối lặp L-60→L-95, L-63→L-93; thêm **L-132** (`\b` của JS không nhận chữ có dấu).

### Thêm (KHUNG-I18N-2 — chuỗi giao diện của khung web-shell sang i18n; lane T)
- 2026-12-03 — <!-- [2026-12-03 12:24 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 --> **`@bizcity/web-shell`**: chữ người dùng thấy trên thành phần chung đi qua khoá; tiếng Việt là nguồn, `en` là bản dịch. Không provider ⇒ tiếng Việt y như trước.
  - **`shell-messages.ts`**: `SHELL_MESSAGES` vùng tên `shell`, **190 khoá** `vi` + đủ 190 khoá `en` (cùng bộ khoá, cùng bộ tham số `{tên}`).
  - **`i18n.tsx`** (+ phần thuần `i18n-core.ts`): `makeT(locale, catalogs)` (ngôn ngữ ⇒ tiếng Việt ⇒ chính khoá; tham số thiếu giữ `{tên}`; `t('ns:khoá')` cho vùng tên của máy chủ), `shellT` (tiếng Việt), `I18nProvider({ call?, locale?, initial? })` (khởi đầu tiếng Việt; có `call` ⇒ gọi `core.i18n.catalog` một lần, được thì đổi ngôn ngữ + gộp bộ chuỗi máy chủ, lỗi thì giữ tiếng Việt), `useT()` (dùng được không cần provider), `loadShellCatalog(call, locale?)`. Xuất qua `index.ts`.
  - Đã chuyển: `components.tsx`, `ui-kit.tsx` (`uiText(t)`; `UI_TEXT` giữ nguyên giá trị tiếng Việt; prop `text` của app vẫn thắng), `dashboard.tsx`, `footer.tsx`, `model.ts`, `field-kinds.ts`, `extension-model.ts`, `saved-views-model.ts`, `action-client.ts`. Module thuần nhận tham số `t` tuỳ chọn (mặc định tiếng Việt; `HttpCallOptions.t` cho action-client) ⇒ lời gọi cũ ra đúng câu cũ. Thêm `OP_TEXT_KEYS`, `OP_LABEL_KEYS`, `opLabel(op, t)`; `OP_TEXT` / `OP_LABEL` giữ giá trị cũ.
  - **Chưa chuyển — giao lane I:** màn chuyển chủ (`authority-*`), đồng bộ (`sync-*`), ghép cặp (`peer-pair`), thanh soi (`inspector-*`). Câu lỗi do máy chủ trả, nhãn trong metadata và lỗi lập trình viên (`registerFieldKind`) giữ nguyên.
  - Test `packages/web-shell/test/i18n-shell.test.mjs` (5 test: khoá + tham số vi/en, lùi bậc của `makeT`, không provider = tiếng Việt cũ, provider `en`, máy chủ lỗi ⇒ tiếng Việt). Toàn bộ test web-shell: 153/153 qua. So HTML của 41 trường hợp (thành phần + hàm thuần) giữa bản trước và bản này ở tiếng Việt: giống hệt.

### Thêm (S007-V-3 G4 — Bộ lọc dùng chung theo đơn vị trong menu ★ Bộ lọc; lane I)
- 2026-12-03 — <!-- [2026-12-03 07:28 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 --> `SavedViews` (web-shell) có thêm phần **"Dùng chung · đơn vị"** trên `core.views.shared.*` của lõi (mockup bo-loc-dung-chung v1…v4, chủ duyệt 2026-12-03): khung lưu chọn "Ai thấy" (mặc định "Chỉ mình tôi"), trùng tên ⇒ báo trước sẽ thay, ✕ chỉ khi có `settings:write` và hỏi lại trước khi xoá, bộ lọc chi nhánh hiện để dùng nhưng khoá sửa kèm lý do, bốn trạng thái (lỗi không chặn "Của tôi"), điện thoại thành sheet đáy. App chưa gắn `core.views.shared.*` ⇒ menu như cũ. App mẫu gắn `SHARED_VIEWS_ACTIONS`. Kiểm: `bo-loc-dung-chung.test.mjs` 3 / 3 (HTTP thật), web-shell 157 / 157, self-check `docs/tools/bo-loc-dung-chung.selfcheck.js` 5 / 5 (máy tính + điện thoại).

### Thêm (S007-V-3 G6 — sửa cài đặt + lịch sử phiên bản; lane I)
- 2026-12-03 — <!-- [2026-12-03 12:29 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 --> Màn "Cài đặt chung" có **"Sửa…"** (theo `canWrite`; thiếu quyền ⇒ khoá kèm quyền cần) và **"Lịch sử"** theo mockup s1…s4 (chủ duyệt 2026-12-03). Sheet sửa: ô theo kiểu của khoá, Áp cho (đơn vị), Hiệu lực từ (ngày tương lai ⇒ "sắp hiệu lực"), Lý do (bắt buộc lớp A / B), Căn cứ pháp lý (lớp A), Ảnh hưởng (`usedBy`); lớp A ⇒ hộp xác nhận nói hậu quả + gõ lại mã khoá; lỗi lõi (kỳ đã khoá…) hiện trong sheet. Sheet lịch sử đánh dấu "đang áp" / "sắp hiệu lực", bốn trạng thái. App mẫu khai một khoá lớp A thử.

### Thêm (KHUNG-REPORT-2 — báo cáo xuất Excel và trang in; lane T)
- 2026-12-03 — <!-- [2026-12-03 12:28 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 --> `<key>.export` nhận `format` = `csv` (mặc định, như cũ) | `xlsx` | `html`. Kết quả mang thêm `format` + `encoding`: xlsx là `base64`, còn lại `utf8`.
  - **Excel** — **`core/xlsx.ts`** tự viết, không thêm thư viện: zip deflate + OOXML một trang tính.
    - Cột số ghi **ô số thật** từ chuỗi thập phân, không qua `Number` (R-MONEY-13). Số quá 15 chữ số có nghĩa thì ghi dạng chữ: Excel sẽ làm tròn số đó, ghi chữ để không mất đúng.
    - Định dạng phân cách nghìn theo số chữ số lẻ của cột. Độ rộng cột theo nội dung. Tiêu đề in đậm và cố định; dòng tổng in đậm.
    - Ô chữ là `inlineStr` nên không bao giờ thành công thức.
    - Đã mở bằng **Excel thật** trên máy dev: ô số kiểu Double, `SUM` ra `1000000000000.29` đúng tuyệt đối, hiển thị `999,999,999,999.99`, chuỗi `=HYPERLINK(...)` vẫn là chữ.
  - **PDF** = `format: html`: trang tự đủ khổ A4 (không script, không tài nguyên ngoài, mọi giá trị đã thoát), có tham số và mã lần chạy. Người dùng mở trang rồi in ra PDF từ trình duyệt. PDF dựng sẵn ở máy chủ cần nhúng phông tiếng Việt (thêm tệp phông hoặc thư viện) — **chờ chủ chọn**.
  - App không được đặt tham số tên `groupBy` / `format` (bị chặn lúc khai).
  - **Kiểm:** `xlsx.test.mjs` 3 / 3: đọc ngược zip bằng zlib, CRC từng phần, nội dung từng ô. `report.test.mjs` 6 / 6.
    - Đột biến 5 / 5 bị bắt: bỏ trần 15 chữ số, không thoát XML, không thoát HTML (thêm ca thuần sau khi đột biến này lọt lần đầu), số thành chữ, ô chữ kiểu `str`.

### Thêm (SYNC-PULL — S002-4 phía chủ: kéo digest / feed giữa các bản cài; lane T)
- 2026-12-03 — <!-- [2026-12-03 12:18 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL --> **`core/sync/pull.ts`** theo `bizcity_sync@1` 0.2.0-draft §5b (bizcity-platform #56, chờ duyệt) và ADR-0003 §2.6.
  - **Phía chủ:** `servePull` / `mountSyncPull(app)` mở `GET /api/v1/sync/:axis/digest?tenant=` và `GET /api/v1/sync/:axis?tenant=&since=&limit=`. Xác thực bằng chữ ký cặp bản cài trên `GET <đường dẫn + query>`. Nguồn phải được khai đọc trục: `registerPeerSource({ reads })`, nếu chưa ⇒ 403 `SYNC_PEER_NOT_ALLOWED`. Chỉ chủ hiện hành phục vụ, bản chiếu trả 409 `SYNC_NOT_OWNER` kèm chủ nó biết. Trả lời kèm `meta.owner`.
  - **Feed theo nhật ký thay đổi, không theo mốc thời gian** (migration **0018** `sync_changelog` + hàm trigger `bizcity_sync_log()`): app gắn trigger vào bảng trục bằng `changelogTriggerDdl()` trong migration của chính app.
    - Feed chụp toàn trục trước, sau đó chạy theo id nhật ký. Chỉ phát phần đã chốt (`xid < xmin` của snapshot), nên giao dịch dài commit muộn không bị sót.
    - Dòng bị xoá hẳn ⇒ bia mộ. Con trỏ vượt nhật ký (CSDL khác hoặc đã khôi phục) ⇒ 409 `SYNC_CURSOR_EXPIRED`.
    - Dựng nhanh bằng `tableAxisServe({ axis, table, columns, deleted })` gắn vào `defineAxis({ serve })`.
  - **Phía bản chiếu:** `pullAxis` kéo tới hết, mỗi trang một giao dịch `syncReceiver.applyPage`. Chủ từ chối hoặc mạng hỏng ⇒ trả `stage` + lý do + câu hướng dẫn, không ném, con trỏ đứng yên. `peerDigestSource(peer, axis)` cắm digest có ký vào "Đối chiếu ngay". Cả hai dùng khoá ghép cặp của kênh gửi (`registerPeer`).
  - **Kiểm:** `sync-pull.test.mjs` 8 / 8 trên Postgres thật.
    - Các ca đã chạy: chụp + theo nhật ký nhiều trang; sửa / ngừng / xoá hẳn; giao dịch đang chạy giữ feed lại rồi không mất dòng; từ chối đúng lý do (chữ ký, query sửa sau khi ký, quyền đọc, trục / đơn vị, không phải chủ, con trỏ); đối chiếu ra khớp.
    - Đột biến 8 / 8 bị bắt: bỏ cổng chủ, bỏ tiền tố đã chốt, bỏ trần đã chốt, ký không gồm query, bỏ quyền đọc, bỏ kiểm con trỏ vượt, xoá hẳn không thành bia mộ, chụp xong dừng luôn.
  - **Chưa có:** dọn nhật ký theo hạn giữ, đối chiếu theo vùng, action / màn "kéo ngay".

### Thêm (S007-V-3 G5 — màn "Cài đặt chung" vẽ từ sổ cài đặt; lane I)
- 2026-12-03 — <!-- [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 --> `SettingsScreen` (`@bizcity/web-shell/settings-screen`, mockup f9): "Đang xem ở bậc" Đơn vị · Chi nhánh (khoá kèm lý do: chưa có danh sách chi nhánh) · Cá nhân; nhóm theo miền khoá; mỗi khoá có nhãn, dòng "khoá · lớp · bậc ghi đè · căn cứ", giá trị theo kiểu (bật / tắt, số, liệt kê, bộ lọc dùng chung…) và nguồn ("đặt ở đơn vị · phiên bản N từ ngày", "kế thừa từ đơn vị", "mặc định"). Chỉ đọc đúng như f9 — sửa / lịch sử chờ mockup. App mẫu gắn `SETTINGS_ACTIONS`, menu "Cài đặt", bậc trên URL (`#/cai-dat?bac=user`). Self-check `docs/tools/cai-dat.selfcheck.js`.

### Thêm (S007-④ K2 — Đối soát trên màn Kết nối; lane I)
- 2026-12-02 — <!-- [2026-12-02 11:50 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát --> Màn Liên kết ứng dụng nối `core.sync.reconcile.*` (#234) đúng mockup k1: ô số thứ năm **"Đối soát gần nhất"** (khớp x / y trục, nêu trục lệch + số dòng hoặc lỗi), **"⟳ Đối soát tất cả"** và **"Đối soát ngay"** theo dòng (chỉ bản cài có trục khai `registerDigestSource`). Sheet chạy lần lượt từng trục, hiện tiến độ + câu của lõi (lệch nêu cách sửa; lỗi theo chặng); lỗi một trục không chặn trục sau. App chưa gắn ⇒ nút khoá kèm lý do. App mẫu khai một nguồn đối soát thử. `ket-noi.selfcheck.js` mục 5 so ô số với máy chủ.

### Thêm (KHUNG-TEST-2 — test bảo mật cho vé phiên đăng nhập; lane T)
- 2026-12-02 — <!-- [2026-12-02 11:56 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TEST-2 --> `session-tokens.test.mjs` 4 / 4 cho `signSession` / `verifySession` (P1 có mã ở lõi mà chưa test trực tiếp): vé đúng ⇒ đủ trường, vé cũ không có `sid` / `sv` vẫn nhận ở chế độ một site · sửa payload để leo quyền, sửa chữ ký, khoá khác, `alg: none`, HS512 ⇒ null · hết hạn, thiếu `sub` / `tid` ⇒ null · nhiều site: vé site A dùng ở site B ⇒ null, vé không có `sid` ⇒ null. Đột biến: bỏ giới hạn HS256 ⇒ hỏng; bỏ kiểm site của vé ⇒ hỏng. Không đổi mã nguồn.

### Thêm (KHUNG-JOB-2 — hẹn giờ một việc + huỷ việc chưa chạy; lane T)
- 2026-12-02 — <!-- [2026-12-02 11:41 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-2 --> `defineJob().enqueue` nhận **`runAt`** (mốc tuyệt đối, Date hoặc ISO) hoặc **`delayMs`** (trễ), tối đa 366 ngày, không cả hai. Thêm **`job.cancel(trx, tenantId, eventId, reason?)`**: huỷ việc chưa chạy (đang chờ, chưa thử lần nào) ⇒ `skipped` + lý do, không xoá; đã chạy thì không huỷ được. Ví dụ dùng: "nhắc khách sau 3 ngày", "30 phút chưa thanh toán thì huỷ đơn — đã thanh toán thì cancel".
  - `emitEvent` nhận `notBefore` / `delayMs` ⇒ `next_at` của việc giao tính theo **đồng hồ CSDL** (cùng cách HOTFIX-CLOCK). Dispatcher không đổi (vốn chỉ nhận việc `next_at <= now()`). Việc hẹn mang subject riêng ⇒ không chặn việc khác cùng loại.
  - **Kiểm:** `jobs-run-at.test.mjs` 4 / 4 trên Postgres thật (chưa tới giờ ⇒ không chạy · việc thường không bị chặn · tới giờ chạy một lần · runAt quá khứ chạy ngay · huỷ · kiểm lúc xếp · giao dịch huỷ). Đột biến: bỏ ghi next_at ⇒ hỏng; huỷ không kiểm đã chạy ⇒ hỏng. Hồi quy sự kiện / outbox / thông báo / sổ nhận 33 / 33.

### Thêm (KHUNG-I18N-1 — nền đa ngôn ngữ ở lõi; lane T)
- 2026-12-02 — <!-- [2026-12-02 10:56 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-1 --> **`core/i18n.ts`** (`I18N_ACTIONS`). Tiếng Việt là ngôn ngữ nguồn (bắt buộc), `en` là bản dịch tuỳ chọn (`LOCALES`).
  - `defineMessages(ns, { vi, en? })` kiểm lúc khai: khoá đúng khuôn; bản dịch chỉ có khoá của bản tiếng Việt và dùng đúng bộ tham số `{tên}`.
  - `t(locale, "ns:khoá", params)`: thiếu bản dịch ⇒ tiếng Việt; thiếu cả hai ⇒ khoá.
  - `resolveLocale`: tham số ⇒ tuỳ chọn người `bizcity.ui.locale` (user meta, enum) ⇒ cài đặt đơn vị `bizcity.ui.locale` (setting_values, enum) ⇒ Accept-Language ⇒ `vi`.
  - `formatDecimal` bằng thao tác chuỗi (không Number — R-MONEY; vi `1.234.567,5`, en `1,234,567.5`); `formatDate` (vi DD/MM/YYYY, en ISO).
  - Bộ chuỗi `core` cho khung giao diện (nút cơ bản, bốn trạng thái).
  - **`core.i18n.catalog`** (`GET /api/v1/i18n?locale=&ns=`): bộ chuỗi đã chọn ngôn ngữ, khoá chưa dịch lùi về tiếng Việt, kèm nguồn (`requested` / `user` / `tenant` / `default`).
  - Chưa làm: chuyển chuỗi đang viết thẳng trong mã và thông báo lỗi sang khoá (làm dần theo màn); web-shell nạp `core.i18n.catalog` (lane I).
  - **Kiểm:** `i18n.test.mjs` 5 / 5 (Postgres thật cho catalog). Đột biến: bỏ kiểm tham số bản dịch ⇒ hỏng; định dạng qua Number ⇒ hỏng.

### Thêm (S007-④ K2 — Thử kết nối · Tạm dừng / Chạy lại trên màn Kết nối; lane I)
- 2026-12-02 — <!-- [2026-12-02 11:02 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 --> Màn Liên kết ứng dụng (k1) và Thông số kết nối (k3) mở khoá theo #218 / #229: **Thử kết nối** (gói thử riêng; kết quả hỏng hiện chặng — khoá / mạng / HTTP / biên nhận — kèm cách sửa và mã gói thử), **Tạm dừng** (lý do bắt buộc, lỗi trong sheet), **Chạy lại** (đang tạm dừng thì chỉ còn nút này, đúng mockup). Bản cài chỉ nhận không có nút. App mẫu truyền `call` cho k3. Test HTTP thật: tạm dừng ⇒ "Tạm dừng" + chỉ Chạy lại; chạy lại ⇒ hết; thử kết nối kho khoá hỏng ⇒ `ok=false` chặng `key`.

### Thêm (KHUNG-VIEWS-1 — bộ lọc dùng chung theo đơn vị / chi nhánh, S007-V-3 phần 2; lane T)
- 2026-12-02 — <!-- [2026-12-02 10:52 PM Johnny Chu - Chu Hoàng Anh] KHUNG-VIEWS-1 --> **`core/shared-views.ts`** (`SHARED_VIEWS_ACTIONS`). Không bảng mới: khoá lõi **`bizcity.list.shared_views`** ở `setting_values`, phạm vi `tenant` / `branch`. Mỗi lần sửa một phiên bản (ai, lúc nào, lý do); không đổi gì thì không thêm phiên bản; mỗi bộ lọc ghi người tạo + lúc tạo.
  - `core.views.shared.list` (`GET /api/v1/views/shared/:screen`, đăng nhập): bộ lọc của đơn vị + của các chi nhánh trong phạm vi vai người xem, kèm `canWrite`.
  - `core.views.shared.save` / `.delete` (`settings:write`, bằng chứng, không cho trợ lý): thêm / thay / xoá theo tên (không phân biệt hoa thường), ≤ 20 bộ lọc / màn. Chi nhánh phải có thật (cổng MASTERDATA) và trong phạm vi vai của người ghi. Khoá tư vấn chống hai người lưu cùng lúc làm mất bộ lọc của nhau.
  - Kiểu giá trị mới **`saved-views`** trong `checkSettingValue` (chặt, không phải json tự do): ≤ 50 màn, ≤ 20 bộ lọc, tên 1–60, chuỗi lọc ≤ 2000, chỉ các trường `name` / `search` / `by` / `at`. Cùng khuôn với bộ lọc theo người của web-shell.
  - **Kiểm:** `shared-views.test.mjs` 4 / 4 trên Postgres thật. Đột biến: bỏ kiểm phạm vi chi nhánh khi ghi ⇒ hỏng; bỏ lọc chi nhánh khi đọc ⇒ hỏng. Hồi quy cài đặt 17 / 17.

### Thêm (KHUNG-FILE-1 — đường dẫn ký tải tệp đính kèm; lane T)
- 2026-12-02 — <!-- [2026-12-02 10:48 PM Johnny Chu - Chu Hoàng Anh] KHUNG-FILE-1 --> **`core/file-links.ts`**. Không bảng mới: vé tự mang thông tin + chữ ký.
  - **`core.files.link`** (`POST /api/v1/files/link`, `documents:read`, `FILE_ACTIONS`, không cho trợ lý): `{ attachmentId, ttlSec? (30–3600, mặc định 300), inline? }` ⇒ `{ url, expiresAt }`. Mỗi lần cấp một dòng nhật ký `file.link`.
  - **`mountFileLinks(app)`**: `GET /api/v1/files/dl?t=<vé>`, công khai, xác thực bằng vé. Kiểm chữ ký (thời gian hằng) rồi hạn (hết hạn ⇒ 410, sai ⇒ 403); đọc tệp trong **đúng đơn vị / site của vé** (`documents.readAttachment` kiểm băm); tệp đã gỡ hoặc mất trên ổ ⇒ 404 dù vé còn hạn; mỗi lần tải một dòng `file.download`.
  - Vé = HMAC-SHA256 bằng khoá dẫn xuất riêng từ `JWT_SECRET`: đổi khoá máy chủ ⇒ mọi vé cũ hết hiệu lực; hạn tối đa 1 giờ thay cho thu hồi từng vé.
  - **Header an toàn:** `nosniff`, CSP `sandbox`, `no-referrer`, cache `private` ≤ hạn, `Content-Disposition` theo RFC 6266 / 5987 (tên tiếng Việt). Chỉ ảnh png / jpeg / gif / webp, PDF, chữ thường mở trong trình duyệt; HTML / SVG luôn tải về dạng nhị phân.
  - Vé đi qua query (`?t=`) vì tham số đường dẫn của Fastify mặc định trần 100 ký tự (đo được 414).
  - Chưa có: tải lên qua đường dẫn ký, lưu ở kho đối tượng (S3 / R2).
  - **Kiểm:** `file-links.test.mjs` 5 / 5 trên Postgres thật + Fastify thật. Đột biến: bỏ kiểm tệp đã gỡ ⇒ hỏng; bỏ kiểm hạn ⇒ hỏng.

### Thêm (KHUNG-REPORT-1 — khung báo cáo ở lõi, S005-F9-1 phần lõi theo PHASE-005 · 85; lane T)
- 2026-12-02 — <!-- [2026-12-02 10:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-1 --> **`core/report.ts`**: `defineReport({ key, label, permission, params, source, dimensions, measures, labels?, drill?, maxSourceRows? })` ⇒ `<key>.run` (`GET /api/v1/reports/<key>`) + `<key>.export` (CSV, bằng chứng, không cho trợ lý). `core.reports.list` (`REPORT_ACTIONS`) liệt kê báo cáo người xem có quyền chạy.
  - **Lõi không tính số nghiệp vụ** (Q-P5-12): app khai `source` (truy vấn trong giao dịch đã gắn đơn vị, nhận `branchScope` của vai); lõi nhóm theo chiều chọn (`groupBy`), gộp `sum` / `count` / `min` / `max` (`{ op, of }` để gộp một cột nhiều cách).
  - **Số thập phân chính xác bằng BigInt** (không Number — R-MONEY): số có phần lẻ phải là chuỗi; tổng vượt 2^53 vẫn đúng.
  - Drill-down mỗi dòng tới màn danh sách nguồn đã lọc sẵn.
  - **Vết:** mỗi lần chạy một dòng nhật ký `report.run` (mã lần chạy, tham số, băm truy vấn, số dòng — không chép số liệu); tệp xuất mang mã lần chạy.
  - **CSV:** BOM, nhãn, dòng tổng, chặn công thức bảng tính.
  - Trần dòng nguồn (mặc định 100 000) ⇒ lỗi rõ.
  - Chưa có: PDF / Excel theo mẫu in, chạy nền + chuông, đệm kết quả (`invalidateOn`), màn báo cáo ở web-shell (lane I).
  - **Kiểm:** `report.test.mjs` 5 / 5 trên Postgres thật. Đột biến: cộng bằng Number ⇒ hỏng; bỏ chặn công thức CSV ⇒ hỏng. `kiem-tien` đạt.

### Thêm (KHUNG-SEARCH-1 — tìm đa thực thể theo quyền, S005-F8-1 phần lõi; lane T)
- 2026-12-02 — <!-- [2026-12-02 10:35 PM Johnny Chu - Chu Hoàng Anh] KHUNG-SEARCH-1 --> **`core/search.ts`** + action **`core.search.query`** (`GET /api/v1/search?q=&limit=&sources=`, đăng nhập, `SEARCH_ACTIONS`). Dựng trên danh sách bizcity_list@1 đã có, **không bảng chỉ mục mới**: mỗi nguồn là một ListDef có cột `search`, lõi chạy đúng `listEngine.run` của danh sách đó. Vì vậy tìm có cùng quyền xem, cùng phạm vi theo vai, cùng che cột nhạy cảm, cùng điều kiện ngầm (ẩn lưu trữ) như danh sách.
  - `registerSearchSource({ list, title, subtitle?, label?, route? })`. `defineEntity` có cột `search` **tự là nguồn** (dòng chính = `name` nếu có); chứng từ (`core.document.list`) là một nguồn.
  - Kết quả nhóm theo nguồn, mỗi nguồn ≤ `limit` (mặc định 5, tối đa 20) + cờ `more`. Nguồn người xem không có quyền đọc ⇒ bỏ cả nhóm, không nêu tên. `list.ts` xuất `listScopeOf` / `listViewerOf`.
  - Chưa có: bảng lệnh Ctrl K ở web-shell (lane I), xếp hạng giữa các nguồn, tìm bỏ dấu tiếng Việt.
  - **Kiểm:** `search.test.mjs` 3 / 3 trên Postgres thật (nguồn tự khai · nhóm, giới hạn, cờ còn nữa · quyền đọc nguồn · ẩn lưu trữ · đơn vị khác · lọc nguồn · `%` là chữ · lỗi). Đột biến: bỏ kiểm quyền đọc nguồn ⇒ hỏng. Hồi quy: test entity / danh sách / chứng từ / màn / bản sao 72 / 72.

### Thêm (KHUNG-JOB-1 — việc nền + việc định kỳ cho module; lane T)
- 2026-12-02 — <!-- [2026-12-02 10:30 PM Johnny Chu - Chu Hoàng Anh] KHUNG-JOB-1 --> **`core/jobs.ts`**: lớp khai báo trên outbox + đồng hồ sẵn có. **Không bảng mới, không `setInterval`** (SC-EVT-1). Mỗi việc là một subscriber, nên kế thừa sẵn: một giao dịch, thử lại, dead, module tắt ⇒ skipped, chống trùng giữa nhiều tiến trình, phát lại.
  - `defineSchedule({ id, module, every, handle })`: `hourly` · `daily` · `{ dailyAt }` · `{ weekly, at? }` · `{ monthly: 1–28, at? }` theo giờ Việt Nam, cho từng đơn vị. Các lượt của một lịch trong một đơn vị **giữ thứ tự**: lượt lỗi chờ thử lại thì lượt sau chờ.
  - `defineJob({ id, module, input?, handle })` ⇒ `enqueue(trx, { tenantId, data, key?, subject? })`: xếp cùng giao dịch, `key` chống xếp trùng, dữ liệu kiểm bằng zod lúc xếp và lúc chạy.
  - `registerJobs`, `listJobDefs`, `scheduleDue` (hàm thuần).
  - Action (`JOBS_ACTIONS`): `core.jobs.list` (`GET /api/v1/jobs`: chờ / thử lại / dead / lần xong cuối / lỗi cuối theo đơn vị) · `core.jobs.run` (`POST /api/v1/jobs/:id/run`, `settings:write`, bằng chứng, không cho trợ lý): chạy ngay một lịch cho đơn vị.
  - Chưa có: hẹn giờ một việc vào lúc cụ thể (`runAt`), nhịp dưới một giờ.
  - **Kiểm:** `jobs.test.mjs` 6 / 6 trên Postgres thật, đồng hồ thật của lõi: thứ Hai 08:00 / 09:00, thứ Ba 15/12 10:00 giờ VN, mỗi lịch chạy đúng lúc · đồng hồ lặp không chạy trùng · thử lại + giữ thứ tự · module tắt · giao dịch huỷ ⇒ không có việc · khoá trùng · sai khuôn · `list` / `run` / quyền / trợ lý. Đột biến: bỏ lọc thứ trong tuần ⇒ hỏng; bỏ khoá chống trùng ⇒ hỏng.

### Thêm (KHUNG-TEST-1 — test trực tiếp cho sáu khối framework mỏng test; lane T)
- 2026-12-02 — <!-- [2026-12-02 10:26 PM Johnny Chu - Chu Hoàng Anh] KHUNG-TEST-1 --> `khoi-mong-test.test.mjs` 11 / 11 trên Postgres thật. Đánh giá độ trưởng thành 2026-12-02 thấy sáu khối có mã chạy thật mà không có test API:
  - **hook**: khai sai bị chặn · module tắt không bị hỏi · đọc bảng module bằng vai `mod_<khoá>_rw` (chưa có vai ⇒ `NOT_READY`, có vai ⇒ đúng vai rồi trả vai cũ);
  - **bí mật module**: khai sai gộp lỗi · quyền `secrets:read:<module>` · chỉ khoá API đọc được giá trị (phiên giao diện bị chặn dù có quyền) · tên module khác bị chặn · mỗi lần đọc một dòng nhật ký không có giá trị;
  - **site pool**: một site một pool · `SITE_NOT_FOUND` không rơi sang site khác · multi thiếu ngữ cảnh ⇒ `SITE_CONTEXT_MISSING` · `forEachSite` lỗi một site không chặn site sau, bỏ pool tạm `prov:`;
  - **`defineWebModule`**: đường dẫn, khe, quyền, gộp lỗi, `webModuleParts`;
  - **`registerModuleSettings`**: bảy luật kiểm, lỗi thì không ghi khoá nào;
  - **`registerEventLoop`**: chạy theo nhịp, không chồng lượt, lỗi không dừng vòng, dừng thì chờ lượt đang chạy và gỡ logger.
  - Đột biến: bỏ bỏ-qua-module-tắt ở hook · bỏ kiểm "chỉ khoá API" khi đọc bí mật · bỏ cờ chống chồng lượt ⇒ mỗi lần một test hỏng. Không đổi mã nguồn.

### Thêm (S007-V-3 — màn Cài đặt + bộ lọc đã lưu, phần lõi; lane T)
- 2026-12-02 — <!-- [2026-12-02 08:52 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 màn Cài đặt --> **`core/settings-actions.ts`** (`SETTINGS_ACTIONS`, app gắn `mountActions`): đúng bốn đường của bizcity_settings@1 1.2 §2.4, chỉ là cửa HTTP của `getSetting` / `setSetting` / `settingHistory`.
  - `core.settings.values` (`GET /api/v1/settings/values`): mọi khoá có `valueType` (khoá bí mật / lưu riêng không bao giờ hiện), có nhãn, nhóm (miền của khoá), lớp, phạm vi, kiểu, mặc định, quyền ghi, căn cứ, nơi dùng, giá trị hiện hành ở phạm vi đơn vị + nguồn, `canWrite` theo quyền của người xem, `configVersion`.
  - `core.settings.get` (`GET …/values/:key`): giá trị hiệu lực theo `branchId` / `userId` / `date` / `scopes`; không truyền `userId` = chính người gọi; xem của người khác cần `settings:write`.
  - `core.settings.history` (`GET …/values/:key/history`): mọi phiên bản.
  - `core.settings.set` (`PUT …/values/:key`): `settings:write` + quyền riêng của khoá, cần `Idempotency-Key`, có bằng chứng `setting`, `mcp: false`, `ai: 'deny'`.
  - Mục sổ (`SettingEntry`) có thêm `label?` (tuỳ chọn; thiếu ⇒ màn hiện khoá). Đề xuất thêm vào chuẩn ở bizcity_settings@1 1.3.
  - **Khoá lõi `bizcity.list.saved_views`** (`SAVED_VIEWS_KEY`, `core/user-meta.ts`): tuỳ chọn cá nhân kiểu json cho bộ lọc đã lưu (bản đồ theo mã màn, khuôn `saved-views-model.ts` của web-shell); mọi app có ngay, không phải tự khai.
  - <!-- [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview --> **`core.settings.overview`** (`GET /api/v1/settings/overview`, 1.2): mọi khoá của sổ — lớp, nhóm, phạm vi, nơi lưu, có phiên bản không, giá trị hiện hành (chỉ khoá có `valueType` và không bí mật), số phiên bản, đổi gần nhất, bản sắp hiệu lực, căn cứ đang áp (`basisFrom`: phiên bản / sổ / thiếu), nơi dùng, sức khoẻ (`total`, `missingBasis`, `changedRecently` 30 ngày, `changedRecentlyClassA`, `upcoming`, `versioned`, `sealMissing`). Cùng khuôn open-ketoan S030-39.
  - <!-- [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview --> **Khoá tên kiểu bí mật** (`connections` · `secret` · `password` · `token` · `apikey` · `api_key` là một đoạn của khoá, `isSecretSettingKey`): không bao giờ đọc ra giá trị — vắng ở `values`, `get` / `history` ⇒ `NOT_FOUND`, `overview` chỉ trạng thái. Trước đây chỉ lọc theo `valueType`.
  - Chưa có: `defineSetting` một tên, bộ lọc dùng chung theo đơn vị.
  - **Kiểm:** `settings-actions.test.mjs` 6 / 6 trên Postgres thật. Đột biến: cho khoá không có `valueType` vào danh sách ⇒ 2 test hỏng; bỏ kiểm quyền xem của người khác ⇒ 1 test hỏng.

### Sửa (S006-C2-3 — bật / tắt phân hệ không còn giữ trạng thái cũ sau commit; lane I viết, lane R duyệt)
- 2026-12-02 — <!-- [2026-12-02 08:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 --> Tắt / bật phân hệ cho đơn vị: một yêu cầu khác đọc chen giữa lúc ghi và lúc commit từng nạp lại trạng thái cũ vào đệm ⇒ phân hệ đã tắt vẫn chạy tới 30 giây. Nay `setModuleEnabled` nhận `ctx` và xoá đệm lại sau commit (như #202). Đệm phân hệ tắt (`core.modules.disabled`) và bật / tắt shadow quyền (`core.authz.shadow-enabled`) dời khỏi `new Map()` sang `defineCache` (giữ hạn 30 / 15 giây, hiện ở Bàn soi).

### Thêm (S006-C2 bước 4 — máy kiểm đệm Map tự viết; lane I)
- 2026-12-02 — <!-- [2026-12-02 09:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2 bước 4 --> `node tools/kiem-dem.mjs --check`: Map / WeakMap cấp module trong `packages/*/src` có tên cache / memo hoặc giá trị mang mốc `at: number` ⇒ phải dùng `defineCache` (R-STD-CACHE-1); miễn chỉ khi có chú thích `kiem-dem: miễn — <lý do>`. Sổ nợ `tools/kiem-dem.no.json` (4 mục, chỉ được giảm). Test `packages/platform/test/kiem-dem.test.mjs`.

### Thêm (S007-I-5 k1 — "Đối chiếu ngay" digest một trục; lane T)
- 2026-12-02 — <!-- [2026-12-02 07:42 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 Đối chiếu ngay --> **`core/sync/reconcile.ts`** + **`core.sync.reconcile.run`** (`POST /api/v1/sync/reconcile/:peer/:axis`, `sync:manage`, gọi ra ngoài `external`, bằng chứng `sync-reconcile` `<peer>:<axis>`, không cho trợ lý / MCP) + **`core.sync.reconcile.list`** (`GET /api/v1/sync/reconcile`, đọc). Chủ chọn làm 2026-12-02 (R-SPINE-8: mỗi cặp app – chủ – trục có một phép đối chiếu `RC-SPINE-<trục>`, lệch ⇒ chỉ ra, không ghi đè).
  - App khai `registerDigestSource({ peer, axis, digest })` (lõi không biết địa chỉ / khoá API của chủ, cùng chỗ app kéo feed); `httpDigest(url, { headers, timeoutMs })` gọi sẵn `GET …/sync/:axis/digest` của chủ (bizcity_master_data@1 §3.1): không theo chuyển hướng, hết giờ, lỗi có lý do (`http:<mã>`, `network:*`, `shape`, `too_large`), không giữ thân phản hồi.
  - Digest bên này = bản chiếu đã áp (`sync_inbox`) theo đơn vị; so bằng `diffDigest` (hàm thuần, vector chung) ⇒ `counts` (bên này, bên kia, thiếu, thừa, cũ hơn, mới hơn, lệch bia mộ) + tối đa 20 mã mẫu mỗi loại + số dòng cách ly chưa xử lý + số dòng chưa kiểm chủ + con trỏ. Không ghi gì vào sổ nhận. Lỗi lấy digest **không** phải lỗi action: `status: 'error'` + `stage` + câu.
  - Không bảng mới: lần chạy là bằng chứng (`audit_logs.after_data.notes.reconcile`); `.list` đọc lần cuối mỗi cặp (ai, lúc nào, kết quả).
  - Chưa có (S002-4 theo ADR-0003 §2.6): băm theo vùng, mốc chung con trỏ + digest ("đồng bộ xong"), digest > 50 000 dòng.
  - **Kiểm:** `sync-reconcile.test.mjs` 6 / 6 trên Postgres thật: khớp (không ghi sổ nhận, đơn vị khác không lẫn, nguồn nhận đúng mã đơn vị) · đủ năm loại lệch, mẫu sắp theo id, bia mộ chưa có không tính thiếu, đếm cách ly + chưa kiểm chủ · 401 / máy tắt / không phải JSON / sai khuôn / quá trần / nguồn ném lỗi (không lộ chi tiết) · `{ data: [...] }` qua `httpDigest` · lần cuối đọc từ bằng chứng, theo đơn vị · `NOT_FOUND` / `FORBIDDEN` / trợ lý / `ZOD`. Đột biến: bỏ lọc đơn vị ở digest bên này ⇒ 2 test hỏng; lỗi lấy digest ném ra thay vì trả kết quả ⇒ 2 test hỏng.

### Sửa (SITE-DUONG-APP — tạo site kiểm đường ứng dụng trước khi bật)
<!-- [2026-12-02 09:17 PM Johnny Chu - Chu Hoàng Anh] SITE-DUONG-APP — mục CHANGELOG -->
- `createSite` ghi `db_host` / `db_port` theo `DATABASE_URL` (đường ứng dụng dùng) nhưng tạo database qua `PROVISION_DATABASE_URL`. Hai biến trỏ hai máy chủ khác nhau ⇒ trước: site `active` mà ứng dụng không vào được; nay: trước khi bật, vai trò của site nối thử database mới theo `DATABASE_URL`; hỏng ⇒ `SITE_PROVISION_FAILED` (nói rõ hai biến phải cùng máy chủ) và dọn ngược database, vai trò, dòng registry.
- Không đổi `db_host`: `PROVISION_DATABASE_URL` có thể là đường trực tiếp còn `DATABASE_URL` qua bộ gộp kết nối (cùng máy chủ, khác đường) — vẫn đúng.
- Thử (open-ketoan, lõi vá tạm vào `dist`): cùng máy chủ ⇒ tạo được; `DATABASE_URL` sai cổng ⇒ từ chối, không còn database / vai trò / dòng `sites`; `site-create`, `site-backup`, `site-provisioning-lifecycle`, `site-provisioning-api` 25 / 25 đạt.

### Thêm (S006-C2-4 — dời đệm khai báo thư viện + tệp workflow sang defineCache; lane I)
- 2026-12-02 — <!-- [2026-12-02 08:27 PM Johnny Chu - Chu Hoàng Anh] S006-C2-4 --> `defineCache` có `wrapSync` (hàm nạp đồng bộ: cùng phạm vi, hạn, số đếm, `CACHE=off`, lỗi nạp không vào đệm). Khai báo thư viện của module (`core.libraries.module-decls`) và tệp workflow (`core.workflow.files`) dời khỏi `new Map()`: phạm vi `global`, hạn 5 phút (sửa tệp có hiệu lực không cần khởi động lại), hiện ở `listCaches` / Bàn soi. Test `cache-dong-bo.test.mjs`.

### Đổi (S007-V2-6 — "Tải thêm" nối trang sau; lane I)
- 2026-12-02 — <!-- [2026-12-02 07:35 PM Johnny Chu - Chu Hoàng Anh] S007-V2-6 --> Chủ chốt: "Tải thêm" ở cuối danh sách **nối** trang sau vào các dòng đang xem (trước: chuyển trang, thay cả danh sách). URL giữ nguyên (bộ lọc / sắp vẫn trên URL; F5 về trang đầu của cùng bộ lọc). Đang tải ⇒ nút khoá "Đang tải thêm…"; lỗi ⇒ câu + cách sửa, giữ dòng đã có. Kiểm: `tai-them.test.mjs` 2 / 2 (qua HTTP: hai trang nối đủ 53 dòng, không trùng, giữ bộ lọc); Edge thật: 50 → 53 dòng, URL giữ, hết trang ⇒ nút ẩn.

### Thêm (S007-I-6 k2 — "Thử kết nối" giữa hai bản cài; lane T)
- 2026-12-02 — <!-- [2026-12-02 06:52 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k2 thử kết nối --> **`core.sync.peers.test`** (`POST /api/v1/sync/peers/:peer/test`, `sync:manage`, ghi ra ngoài `external`, có bằng chứng `sync-peer`, không cho trợ lý / MCP). Chủ duyệt 2026-12-02: gói thử riêng, gửi thẳng, bên nhận trả biên nhận và không xử lý.
  - **Loại gói mới `bizcity.sync.ping.sent`** (`PING_EVENT_TYPE`, `sync-wire.ts`) + `PingReceipt` (`kind: 'ping'`). Bên nhận (`receiveDelivery`) kiểm như mọi gói tới bước đích (kích thước, chữ ký, phong bì, nguồn, đích + đơn vị) rồi trả 200 + biên nhận gói thử: **không ghi sổ nhận, không chạy handler, không phát gì**, không cần khai loại này trong `on` của nguồn.
  - **Bên gửi** `pingPeer()` (`peer-delivery.ts`): ký như gói thường, gửi thẳng (không hàng đợi, không đụng ngắt mạch), chờ tối đa `timeoutMs` của kênh; vẫn thử được khi kênh đang tạm dừng. Lỗi kết nối **không** phải lỗi action: trả `ok` + `stage` (`key` · `network` · `http` · `receipt` · `ok`) + `reason` + câu hướng dẫn + `latencyMs`. Bản cài bên kia còn cũ (chưa biết gói thử) ⇒ 403 `SYNC_PEER_NOT_ALLOWED` ⇒ câu "có thể chưa hỗ trợ gói thử (bản cũ)". Bản cài chưa khai gửi ⇒ `NOT_FOUND`.
  - **Kiểm:** `sync-peers-ping.test.mjs` 5 / 5 trên Postgres thật qua điểm nhận THẬT: khớp ⇒ biên nhận gói thử, số dòng `event_inbox` / `event_outbox` / `event_deliveries` không đổi, ngắt mạch không đổi, một bằng chứng · khoá hai bên lệch (401 `SYNC_SIGNATURE_INVALID`) · đích sai (404 `SYNC_TARGET_UNKNOWN`) · bản cũ (403) · biên nhận giao thường thay vì biên nhận gói thử · máy tắt (`network:refused`, không mở ngắt mạch dù `breakerAfter` 1) · kho bí mật lỗi (không lộ chi tiết) · kênh tạm dừng vẫn thử được · thiếu quyền / trợ lý ⇒ `FORBIDDEN`. Đột biến: bỏ nhánh gói thử ở bên nhận ⇒ 2 test hỏng; bỏ kiểm `kind: 'ping'` ⇒ 1 test hỏng.

### Thêm (S007-④ — Kết nối + Chủ dữ liệu chạy thật trên app mẫu; lane I)
- 2026-12-02 — <!-- [2026-12-02 08:19 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 / K6 --> App mẫu (`VI_DU_DEV=1`) có menu **Kết nối** (k1 Liên kết ứng dụng · k3 Thông số · k4 Hộp thư · k5 mở gói) và **Chủ dữ liệu**, vị trí nằm trên URL (R-ROUTE: đổi thư mục / ứng dụng ⇒ thêm lịch sử, đổi lọc ⇒ thay). Dữ liệu THỬ: trục "Tài sản" (`defineAxis`), bản cài "Kế toán mẫu" (gửi tới địa chỉ cục bộ không ai nghe ⇒ thấy đúng trạng thái thử lại) và "Bán hàng mẫu" (chỉ nhận); khoá ghép cặp sinh ngẫu nhiên mỗi lần chạy. Self-check `docs/tools/ket-noi.selfcheck.js`, `docs/tools/chu-du-lieu.selfcheck.js`.

### Sửa (S007-④ — k3 chỉ đọc theo Q-K-3)
- 2026-12-02 — <!-- [2026-12-02 08:19 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 / K6 --> Màn Thông số kết nối bỏ nút "Lưu" bị khoá (chủ chốt Q-K-3 = A: chỉ đọc tới 1.0), thay bằng câu nói sửa ở đâu.

### Thêm (S007-V2-5 — "Thông tin thêm": trường mở rộng của app khác trên form và chi tiết; lane I)
- 2026-12-02 — <!-- [2026-12-02 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 --> Màn khai `app` (`form.extension`) có nhóm "Thông tin thêm · app" trong sheet thêm / sửa, **lưu chung một nút** (Q-E-1: lưu bản ghi rồi `<app>.<thực-thể>-ext.set`; bước 2 lỗi ⇒ sheet giữ nguyên, báo phần chính đã lưu) và mục "Thông tin thêm" trên chi tiết có **nhãn nguồn theo bậc** (Q-E-2), bốn trạng thái, sheet "Sửa thông tin thêm" (chỉ "Cả đơn vị"; tổ chức / chi nhánh khoá kèm lý do). Ô bị che không gửi lại. App mẫu thêm app `vdkt` mở rộng Tài sản (màn `vidu.tai-san-kt`). Self-check `docs/tools/thong-tin-them.selfcheck.js`.

### Thêm (S007-③ — màn Tổng quan chạy thật trên app mẫu; lane I)
- 2026-12-02 — <!-- [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ --> App mẫu có màn **Tổng quan** (`#/tong-quan`, trang mặc định): ba thẻ số (tài sản đang dùng, đơn nghỉ chờ duyệt, nhân viên) đếm bằng `count=exact` của action danh sách + danh sách đơn chờ có link tới chi tiết; thẻ khai ở `examples/tong-quan.mjs` (tệp thuần, trang và test dùng chung). `DashboardCardView` nay giữ `meta` của phong bì (`KpiCard.value(d, meta)`, thêm tham số, không đổi tham số cũ) — trước đây bỏ mất `meta` nên thẻ số từ action danh sách không đếm được. Self-check `docs/tools/dashboard.selfcheck.js` (chỉ đọc). Kiểm: `dashboard-app-mau.test.mjs` 2 / 2 (qua HTTP); Edge thật 5 PASS + 1 SKIP; trang khác ⇒ bước "Có màn Tổng quan" SKIP.

### Thêm (S007-V-3 — "★ Bộ lọc của tôi" / "💾 Lưu bộ lọc" theo người; lane I)
- 2026-12-02 — <!-- [2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 --> `SavedViews` bên phải hàng chip của danh sách (mockup f1, f16): chọn bộ lọc đã lưu, lưu bộ lọc đang xem có tên, xoá. Lưu theo **người** qua `core.me.meta.*` (S003-2), một khoá JSON do app khai, truyền cho web-shell bằng `viewsKey` (`ListScreen`, `ScreenRenderer`); lõi chưa gắn `core.me.meta` ⇒ không hiện. Phần thuần `saved-views-model.ts` (tên ≤ 60, ≤ 20 bộ lọc mỗi màn, cùng tên ⇒ thay, so bộ lọc bỏ thứ tự + con trỏ trang). App mẫu: khai `vidu.bo_loc`, gắn `USER_META_ACTIONS`, và **tạo người dùng thử có thật** trong `users` (trước đây khoá dùng thử xưng `user:1` không có bản ghi ⇒ tuỳ chọn cá nhân lỗi `DB_REFERENCE_MISSING`). Kiểm: `bo-loc-cua-toi.test.mjs` 3 / 3 (gồm qua HTTP); Edge thật: lưu "Xe cộ" → bỏ lọc → chọn lại ⇒ URL `?f.loai.in=xe`; hồ sơ trình duyệt mới vẫn thấy (lưu ở máy chủ). Bộ lọc theo tổ chức / đơn vị: chờ lõi.

### Thêm (S007-V2-4 — "＋ Thêm lọc" / sheet "Tất cả bộ lọc"; lane I)
- 2026-12-02 — <!-- [2026-12-02 04:16 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 · L-115 --> Danh sách có nút "＋ Thêm lọc" (mockup f1) mở sheet "Tất cả bộ lọc" (f16): một dòng mỗi bộ lọc lõi khai; phép so chỉ trong `ops` lõi cho; ô nhập theo kiểu (enum: ô tích theo nhãn · ngày: từ – đến · có / không · số · chữ · trống / có giá trị). Phần thuần `defaultOp`, `filterDraft`, `applyFilterDraft` (khoảng một đầu ⇒ `gte` / `lte` vì lõi đòi `between` đủ hai đầu), `OP_LABEL`. Kiểm: `them-loc.test.mjs` 4 / 4 (gồm qua HTTP: lõi nhận đúng chuỗi lọc sheet sinh ra); Edge thật trên app mẫu: lọc 15 → 10 dòng, URL `?f.loai.in=may-tinh`, chip "Loại là Máy tính", F5 giữ nguyên.

### Sửa (L-115)
- 2026-12-02 — <!-- [2026-12-02 04:16 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 · L-115 --> Trên app mẫu, tìm / lọc / sắp / bỏ chip ở danh sách **không có tác dụng** (URL thành `??…`, phần sau bị rơi khi đọc lại). `ScreenRenderer` nay trả `search` không kèm `?` đầu (quy ước `ScreenRoute.search`); app mẫu tách hash ở dấu `?` đầu tiên. Chỉ thấy được trên trình duyệt thật — ghi ở `docs/LOI-DA-GAP.md`.

### Thêm (S007-V-1 — đối chiếu kiểu trường lõi × web-shell; lane I)
- 2026-12-02 — <!-- [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-1…3 --> `docs/ui/DOI-CHIEU-WEB-SHELL.md`: kiểu trường form, kiểu cột danh sách (`ColType`), thuộc tính metadata lõi gửi × chỗ web-shell dùng; việc V-2 còn lại. Test `doi-chieu-kieu-truong.test.mjs` đọc kiểu từ mã lõi: kiểu mới chưa vẽ ⇒ trượt. Sửa luôn: cột `datetime` hiện giờ địa phương (trước là chuỗi ISO thô), cột tiền / số theo `scale` của trường form (danh sách = chi tiết), cột `status` hiện nhãn trạng thái của màn chứng từ.

### Thêm (S007-I-3 / I-1 — phép thử 6 + đối chiếu OM16 cho Bàn soi; lane I)
- 2026-12-02 — <!-- [2026-12-02 03:05 PM Johnny Chu - Chu Hoàng Anh] S007-I-1 / S007-I-3 --> `packages/platform/test/inspect-co-lap.test.mjs` (phép thử 6, một tệp test âm): đơn vị A không đọc được trace / gói truy vết / liên kết / lần đọc đệm của B; giá trị đệm phạm vi tenant không sang B; tiến trình khác không thấy đệm (không kho dùng chung). **Q-I-6 (chủ chốt 2026-12-02):** <!-- [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 --> `defineCache` đếm theo từng đơn vị (đọc, nạp, LRU, xoá tính cho đơn vị sở hữu); `stats(tenantId)` / `listCaches({ tenantId })`; vùng dùng chung xem theo đơn vị ⇒ cỡ `null`. `core.inspect.caches` mặc định chỉ trả số của đơn vị người gọi; `view: 'process'` (mọi đơn vị) qua cổng Vận hành. Thanh Bàn soi: "Của đơn vị này", vùng dùng chung hiện "dùng chung". Bảng đối chiếu OM16 ở `40-HOAN-THIEN-LANE-I.md` §2. Kiểm: `inspect-co-lap` 5 / 5, `cache.test` 16 / 16, `inspector-bar` 7 / 7; `CACHE=off` ⇒ 3 ca đệm SKIP có lý do.

### Thêm (S007-I-4 — bơm lỗi cho Bàn soi trên app mẫu; lane I)
- 2026-12-02 — <!-- [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 --> `examples/ban-soi-thu`: năm action `vidu.soi.*` gây đúng một sự cố mỗi cái (câu trùng / nghi N+1, câu chậm, câu SQL hỏng, gửi trùng new → replayed, từ chối quyền bằng khoá "chỉ xem"), chỉ gắn khi `INSPECTOR=dev` (`buildViDuApp({ faults })`); giá trị tham số mồi để kiểm Bàn soi không giữ giá trị. `docs/tools/ban-soi-bom-loi.selfcheck.js` chế độ ghi, phải bật bằng `window.BZ_BOM_LOI`. Kiểm: `ban-soi-bom-loi.test.mjs` 6 / 6 qua HTTP + Postgres; Edge thật 7 PASS + 1 SKIP (epoch cũ: chờ S006-I4-3 của lane T); web-shell 123 qua + 2 SKIP.

### Thêm (S006-I5-2 / I5-3 — Bàn soi chạy thật trên app mẫu; lane I)
- 2026-12-02 — <!-- [2026-12-02 02:22 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 --> App mẫu bật Bàn soi khi `INSPECTOR=dev | sampled` (`buildViDuApp({ inspector })`: tracing + `INSPECTOR_ACTIONS`); trang đặt khe `shell:footer:before` và cắm thanh khi bảng tuyến có `core.inspect.traces`. Self-check trình duyệt đầu tiên `docs/tools/ban-soi.selfcheck.js` (chỉ đọc, 8 bước, PASS / FAIL / SKIP, dòng `[claude-handoff]`). Hai lỗi chỉ thấy trên trình duyệt thật, đã sửa: thanh lọt vào cột menu (khe `display:contents` ⇒ app cho khối trong khe suốt bề ngang) và bảng báo "chưa có lượt" (mở bảng nay đọc lại danh sách). Kiểm: `ban-soi-app-mau.test.mjs` 2 / 2 (6 lần liên tiếp), web-shell 117 qua + 2 SKIP (chờ #214 / #217), self-check Edge thật 8 / 8 PASS · tắt ⇒ 8 SKIP · bỏ luật bề ngang ⇒ bước 7 FAIL.

### Thêm (S007-I-6 c3 — lời mời đã tới bên kia chưa; lane I)
- 2026-12-02 — <!-- [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 --> Sheet chuyển chủ hiện thông điệp mới nhất của mình (lời mời ở bên giao; lời đồng ý / từ chối ở bên nhận) đã tới bên kia chưa: đã tới · đang gửi · đang thử lại (số lần, lỗi, giờ) · không gửi được ⇒ nút "Mở trong Hộp thư" · không có kết nối ⇒ nút "Mở Kết nối". Danh sách trục gắn nhãn khi kẹt. `deliveryView` (thuần) + `DataAuthorityScreen` thêm `onOpenConnections` / `onOpenMailbox`. Đọc `delivery` của `core.authority.get` / `list` (lane T #214, chưa merge). Kiểm: `authority-screen.test.mjs` 24/24, web-shell 107/107. <!-- [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 --> Test HTTP (lời mời tới bản cài chưa nối ⇒ `no_route`): ĐẠT trên bản gộp thử với #214; trên main SKIP tới khi #214 vào.

### Thêm (S007-I-5 k1 / k3 — Liên kết ứng dụng)
- 2026-12-02 — <!-- [2026-12-02 09:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 / k3 --> `@bizcity/web-shell/sync-peers`: `LinkedAppsScreen` (k1: năm ô số, bảng kết nối, trạng thái "Đang nối" chỉ khi biên nhận khớp mới nhất) và `PeerSettingsView` (k3, chỉ đọc) + `SyncPeersStyles`; phần thuần `sync-peers-model`. Gọi `core.sync.peers.list` (khuôn lane T chốt, **chưa có trong lõi** — lõi cũ báo "Bản lõi này chưa có danh sách liên kết") và `core.authority.list`. Tạm dừng / Thử kết nối / Đối soát / Lưu: nút khoá nói vì sao.
  - <!-- [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 --> Khớp `core.sync.peers.list` thật của lane T (#217): `keysError` ⇒ trạng thái "Lỗi" + câu ở k3; `lane` null (bản cài chỉ nhận) ⇒ "chỉ nhận từ đây — không có kênh gửi". `test/sync-peers-http.test.mjs`: action-client ⇒ Fastify ⇒ Postgres với máy đích cục bộ — đang nối / lỗi kho khoá / chỉ nhận, không lộ bí mật; chạy trên bản gộp thử với #217 ĐẠT, trên main SKIP tới khi #217 vào.

### Thêm (S007-I-5 k4 — lọc hộp thư kết nối)
- 2026-12-02 — <!-- [2026-12-02 09:21 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 --> `SyncMailboxScreen`: ba ô chọn Chiều / Vận chuyển / Nghiệp vụ (lựa chọn lấy từ dòng đã nạp) + `Bỏ lọc`; prop `filter` / `onFilter` để app giữ bộ lọc trên URL. `filterRows` nhận thêm `MailFilter` (chuỗi vẫn dùng được), thêm `filterOptions`.

### Thêm (S007-I-6 c8 — Chủ dữ liệu trên điện thoại; lane I)
- 2026-12-02 — <!-- [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c8 --> Sheet của màn Chủ dữ liệu ở màn ≤ 640 px thành **sheet đáy** toàn bề ngang (bo hai góc trên), nút chính nằm trên, cao `--control` (44 px); ô trước → sau của Theo chủ mới xếp dọc. Sửa lỗi cả máy tính: đoạn cảnh báo trong sheet (`p.bz-auth-warn`) từng xếp flex nên mã `code` tách thành cột riêng. `DataAuthorityScreen` thêm `initialFollow` (mở sẵn sheet Theo chủ mới cho render máy chủ / test / ảnh; trục không có đề xuất ⇒ bỏ qua). Kiểm: `authority-screen.test.mjs` 24/24, web-shell 107/107; ảnh `docs/ui/mockup-shots/that-c8-theo-chu-moi.png`.

### Thay đổi (ADR-0001 sửa đổi 1 — MD-2: mã đi theo gộp; lane R)
- 2026-12-02 — <!-- [2026-12-02 09:17 AM Johnny Chu - Chu Hoàng Anh] ADR-0001 SD-1 --> MD-2: mã được chuyển sang mặt hàng khác **chỉ khi** mặt hàng cũ gộp vào mặt hàng đó (trực tiếp hoặc theo chuỗi, có dấu vết bất biến); không cấp lại cho mặt hàng không quan hệ gộp kể cả sau khi khoảng cũ đóng hay mặt hàng cũ đã xoá — tạo lại mặt hàng đã xoá cùng mã ⇒ gắn lại định danh cũ. Chủ chốt 2026-12-02 (open-ketoan #833). `do-bat-bien.mjs` M-2.tai so theo gốc chuỗi gộp (dữ liệu test open-ketoan: 4 → 2; 2 còn lại là việc của open-ketoan).

### Thêm (S003-2 — tuỳ chọn cá nhân ≈ wp_usermeta ở lõi)
- 2026-12-01 — <!-- [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2 --> **Migration 0017** `user_meta_values` (chỉ thêm bảng; tên KHÁC `user_meta` của open-cake 0103 có chủ ý — cùng lý do 0008: migration lõi chạy trước 0103 của Cake trên CSDL mới, lõi tạo `user_meta` thì Cake vỡ). Khoá ngoại tới `users`, RLS FORCE, giá trị ≤ 16 KB.
  - `core/user-meta.ts`: `registerUserMetaKeys(app, defs)` (khuôn `UserMetaKeyDef` của authz manifest; khoá mang tiền tố app; enum có `values`), `checkUserMetaValue` (kiểm theo kiểu: string · text · int · bool · date · enum · string[] · json), `userMetaFor`.
  - **`ctx.userMeta`** trong mọi action: `get` / `list(prefix)` / `set` / `delete` cho CHÍNH người gọi; khoá API / công khai ⇒ `UNAUTHORIZED`; khoá chưa đăng ký / sai kiểu ⇒ `VALIDATION_ERROR`.
  - `core/user-meta-actions.ts`: `core.me.meta.list` (`GET /api/v1/me/meta`), `.set` (`PUT /api/v1/me/meta/:key`), `.delete` — quyền `documents:read` như bộ thông báo của tôi; không mở cho trợ lý; nhóm `USER_META_ACTIONS`.
  - Kiểm: `user-meta.test.mjs` 4/4 (ctx.userMeta trong action của app, cô lập người / đơn vị, lỗi rõ, trợ lý bị chặn); `nen-tang` (danh sách migration + bảng) đạt. Cần cho open-ketoan đổi nguồn: không (kế toán nhận 0017 khi lên lõi, "chờ").

### Thêm (S007-I-5 k4 / k5 — Hộp thư kết nối)
- 2026-12-01 — <!-- [2026-12-01 10:36 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 / k5 --> `@bizcity/web-shell/sync-mailbox`: `SyncMailboxScreen` (k4: thư mục + số, "Cần người xem", theo ứng dụng, hai cột Vận chuyển ≠ Nghiệp vụ, ô tìm) và `SyncPackageView` (k5: đầu thư, nội dung đã che chỉ đọc, hai biên nhận, dòng thời gian, các bản cùng mã; Thử lại / Mở lại từ cách ly qua sheet bắt buộc lý do; thiếu `sync:quarantine` ⇒ nút khoá nói vì sao) + `SyncMailboxStyles`; phần thuần `@bizcity/web-shell/sync-mailbox-model`. Nối `core.sync.mailbox.*` (S002-4e). Không có nút sửa nội dung gói. App gắn: `mountActions(app, SYNC_MAILBOX_ACTIONS)` rồi đặt màn ở mục Kết nối, giữ `folder` / `peer` / gói đang mở trên URL.

### Tài liệu (S004-DG-2 — bảng kiểm đánh giá đổi nguồn + bài học; lane R)
- 2026-12-01 — <!-- [2026-12-01 10:26 PM Johnny Chu - Chu Hoàng Anh] S004-DG-2 --> `docs/phases/PHASE-004-CORE-DOC-LAP/70-BANG-KIEM-DANH-GIA-DOI-NGUON.md`: đổi nguồn open-ketoan lên 0.7.7 trên dữ liệu sinh bằng test (53 → 444 đơn vị) — diễn tập B1–B4 ĐẠT, 78 / 80 mục giống hệt trước / sau (chỉ lược đồ đổi), L-2 / L-4 / L-6 = 0, test và bộ kiểm chuẩn không kém nền riêng; đếm lỗi / xung đột / khoảng trống của lõi và nghiệp vụ. `docs/LOI-DA-GAP.md` nhóm E (L-103…L-114) + phép kiểm 10.

### Thêm (S004-DM-4b — bảng bản sao sinh từ khai báo)
- 2026-12-01 — <!-- [2026-12-01 08:56 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4b --> PHASE-005 · 20 §3: thực thể `class: 'replica'` + `replica: { axis }` + `fields` ⇒ lõi sinh bảng bản sao và đổ feed vào, thay migration bản sao viết tay. Lõi không tạo bảng lúc chạy (ADR-0001 D2): bảng là migration CỦA APP.
  - `entity/replica.ts`: `replicaDdl(entity)` (cột lõi cần + cột đồng bộ cùng nghĩa `sync_inbox` + trường có kiểu, enum ⇒ CHECK, UNIQUE (đơn vị, bên phát, remote_id), RLS FORCE; chạy lại vô hại) · `replicaProjector(entity)` = móc `onApply` của `syncReceiver`: kiểm kiểu theo trường đã khai, upsert, bia mộ giữ dòng; dòng sai kiểu ⇒ cả trang huỷ, con trỏ đứng yên; gắn nhầm trục ⇒ lỗi.
  - `defineEntity`: `replica: { axis }` bắt buộc với lớp replica, cấm ở lớp khác; trường không trùng cột đồng bộ (`REPLICA_SYSTEM_COLUMNS`).
  - `syncReceiver`: `onApply` nhận thêm tham số thứ năm `{ peer, axis, ownerEpoch, ownerUnverified }` (gọi cũ vẫn chạy).
  - `tools/sinh-ban-sao.mjs --module <app> --out <thư mục migration> --so NNNN` ghi `NNNN_<module>_ban_sao_<trục>.sql`; không sinh đè; `--check` bắt tệp sửa tay / thiếu.
  - Kiểm: `ban-sao.test.mjs` 6/6 trên CSDL thật (công cụ, RLS, thêm / sửa / bia mộ, huỷ cả trang khi sai kiểu, API danh sách sinh sẵn đọc được bản sao). Cần cho open-ketoan đổi nguồn: không.

### Sửa (S006-C1-4 — huỷ đệm sau commit, lane I)
- 2026-12-01 — <!-- [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — huỷ đệm sau commit --> `bumpSession(trx, userId, ctx?)`, `forgetSession(userId, ctx?)`, `forgetRoles(userId, ctx?)`, `forgetAllRoles(ctx?)`: truyền `ctx` của action ⇒ xoá đệm ngay **và** xoá lại sau khi giao dịch commit (`ctx.afterCommit`). Trước đây một yêu cầu khác đọc chen giữa lúc xoá và lúc commit nạp lại giá trị cũ ⇒ **phiên đã thu hồi vẫn dùng được tới 15 giây**. Không truyền ⇒ như cũ (không phá vỡ). **App nên truyền `ctx`** khi gọi các hàm này trong action.

### Thêm (S007-I-5 k2b — đối chiếu khoá kết nối bằng mã 4 số)
- 2026-12-01 — <!-- [2026-12-01 10:01 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k2b — --> `@bizcity/web-shell/peer-pair`: `PairCodeCard` (bên đọc: mã 4 số + vân tay của mỗi khoá gửi đi / nhận về, `core.sync.pair-code`) và `PairCheckCard` (bên gõ: 4 ô ⇒ `core.sync.pair-check` ⇒ khớp / không khớp, không nhận lại mã) + `PeerPairStyles`. Theo quyết định "mã 4 số chỉ cho phần nhập tay": khoá vẫn dán tay, mã để so — không lời mời, không hạn. Mockup k2 / k2b vẽ lại (bước 3 — đối chiếu khoá).

### Đổi (S007-I-6 — màn Chủ dữ liệu nối #189 defineAxis + records)
- 2026-12-01 — <!-- [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — nối #189 --> `DataAuthorityScreen`: trục lấy từ `core.authority.list` → `axes` (tên, `entityType`, tiền tố sự kiện, số bản ghi); `axes` của app thành tuỳ chọn (chỉ để đè tên). Bước 3 đọc `core.authority.records` thật; kích hoạt gửi `{ axis, pairs }`. Trục không khai cách đọc bản ghi ⇒ nút duyệt ánh xạ khoá, nói vì sao. **Sửa:** tệp tải cho bên giao giữ `entityType`.

### Sửa (LOI-DA-GAP L-99 — thẻ <style> của web-shell render máy chủ hỏng dấu nháy)
- 2026-12-01 — <!-- [2026-12-01 09:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — chủ duyệt một chỗ chèn HTML thô --> `@bizcity/web-shell`: `ScreenStyles`, `InspectorStyles`, `DashboardStyles`, `UiKitStyles`, `AuthorityStyles` cùng đi qua `styleEl` (`style-el.ts`) — trước đây `ScreenStyles` / `InspectorStyles` / `AuthorityStyles` chèn CSS làm con chữ nên render máy chủ thoát `"` thành `&quot;` (font-family hỏng, chữ có chân). Chèn HTML thô chỉ còn một chỗ, chỉ nhận hằng CSS của gói (chủ duyệt 2026-12-01); sổ nợ bảo mật 49 → 48.

### Sửa (S006-I5 Q-I5-3 — ngưỡng "câu trùng" của Bàn soi, lane I)
- 2026-12-01 — <!-- [2026-12-01 08:50 PM Johnny Chu - Chu Hoàng Anh] S006-I5 Q-I5-3 — --> Bàn soi tô "trùng" khi cùng một câu SQL lặp từ **3** lần trong một lượt (trước: 2), chỉnh bằng biến môi trường mới `INSPECTOR_DUP_MIN` (2…50) — đúng đề xuất chủ đã chốt cho mockup i1…i5. Ngưỡng nghi N+1 không đổi (5).

### Thêm (S004-DM-4a — `defineAxis`: sổ khai trục dữ liệu chủ + bản ghi để đề xuất ánh xạ)
- 2026-12-01 — <!-- [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a --> Chủ: "code tiếp defineAxis". Chỉ thêm, không migration (bảng bản sao = 4b, sau).
  - `core/axes.ts`: `defineAxis({ axis, label, module, entityType, eventPrefix, records?, count? })` (xuất ở `@bizcity/module-sdk`), `getAxis`, `listAxes`; khai sai ⇒ dừng lúc nạp; một trục một module khai.
  - **`core.authority.records`** `GET /api/v1/authority/:axis/records` (`documents:read`, `cursor?`, `limit?` ≤ 10 000) ⇒ `{ axis, instance, at, entityType, items: [{ id, code, kind | null, name }], nextCursor }` — dòng sai khuôn của app ⇒ lỗi rõ; trục chưa khai ⇒ `NOT_FOUND`; không có records ⇒ `CONFLICT AXIS_NO_RECORDS`.
  - `core.authority.list` thêm `axes` (mọi trục đã khai kể cả chưa có dòng chủ dữ liệu, kèm `count`); `get` thêm `axisDef` và tự lấy tiền tố sự kiện của trục cho `pendingOutbox`; `activate`: `eventPrefix` / `entityType` lấy từ khai báo (gửi lệch ⇒ lỗi).
  - `@bizcity/catalog` khai năm trục (`item`, `partner`, `org_unit`, `warehouse`, `category`) qua `defineCatalogAxis` — đọc qua cổng `catalogGate`, phân trang đúng kiểu id (ULID / bigint), không SQL thô.
  - **L-102** sửa: `entityType` một quy tắc (`AXIS_KEY_RE`).
  - Kiểm: `define-axis.test.mjs` 4/4, `catalog/test/truc-du-lieu.test.mjs` 4/4 (bản ghi thật; bigint qua mốc 9 ⇒ 10). Cần cho open-ketoan đổi nguồn: không.

### Thêm (S007-I-6 — màn Chủ dữ liệu, bước 3 duyệt ánh xạ + bước 4 kích hoạt)
- 2026-12-01 — <!-- [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — bước 3 duyệt ánh xạ + bước 4 kích hoạt --> `@bizcity/web-shell/authority-mapping`: `MappingStep` (bên giao: danh sách ở đây + tệp bên kia, kiểm tệp đúng trục / bản cài / không cũ hơn lời mời, bốn thẻ khớp · trùng · chỉ ở đây · chỉ ở bên kia, người chọn chỗ trùng, kích hoạt khoá tới khi chọn hết, xác nhận gõ mã trục ⇒ `core.authority.activate`); `RecordsDownload` (bên nhận tải tệp danh sách). `DataAuthorityScreen` nhận `proposeMapping` từ app; `AxisDef.entityType`. Dựng theo hợp đồng `core.authority.records` đã thống nhất với lane T — action đó chưa có trên main.

### Thêm (S007-I-6 — màn Chủ dữ liệu, bước 2: bên kia đồng ý bằng mã 4 số)
- 2026-12-01 — <!-- [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — bước 2 bắt tay (#174) --> `@bizcity/web-shell/authority-handover`: `GiverHandover` (mã ghép to + hạn + Cấp mã mới, trạng thái lời mời, Huỷ chuyển) và `ReceiverHandover` (gõ 4 số ⇒ `core.authority.accept`, Từ chối có lý do ⇒ `decline`); màn tự đọc lại khi đang chờ bên kia. Danh sách trục: băng + nhãn "được mời nhận chủ", nút Tiếp tục / Xem lời mời; sau khi đóng băng mở thẳng bước 2 với mã vừa cấp. `authority-model`: `giverView`, `receiverView`, câu + cách sửa cho 14 lý do mới, câu cho 9 bước lịch sử mới. **Sửa:** lịch sử từng hiện nguyên mã bước (`reissue`…) — có test canh trôi đọc mọi `op` lõi ghi; CSS của màn bỏ dấu nháy (render máy chủ thoát ký tự làm mất số bước / nhãn ô trên điện thoại).

### Thêm (S007-I-6 lát 2b — đối chiếu khoá kết nối bằng mã 4 số)
- 2026-12-01 — <!-- [2026-12-01 07:27 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2b --> Chủ chọn "Mã 4 số chỉ cho phần nhập tay": khoá kết nối vẫn nhập tay; mã 4 số tính từ bí mật khoá (HMAC-SHA256, "so số" kiểu Bluetooth) để hai người xác nhận đã dán đúng. `core/pair-check.ts` (`pairCheckCode`, `keyFingerprint`, `pairKeys`, `pairCheck`) + action `core.sync.pair-code` / `core.sync.pair-check` (`settings:write`, không mở cho trợ lý; nhóm `PAIR_CHECK_ACTIONS`); đối chiếu cả chiều gửi và chiều nhận (khoá cũ còn nhận khi xoay). Vector chung `pair-check.vectors.json` 5 ca, kết quả tính bằng openssl (cài đặt độc lập) — ca bí mật có dấu + emoji bắt được bẫy Windows đổi bảng mã tham số dòng lệnh. `pair-check.test.mjs` 4/4. Cần cho open-ketoan đổi nguồn: không.

### Sửa (K-12b — cài mới open-ketoan dừng ở 0012; lane R)
- 2026-12-01 — <!-- [2026-12-01 08:08 PM Johnny Chu - Chu Hoàng Anh] K-12b --> `MigrationHooks.runLast`: tệp lõi sửa bảng do app tạo ở số lớn hơn áp sau dãy chính; `ketoanLegacyHooks.runLast` = loại "chạy" (0012). Trước đó (#182) CSDL open-ketoan MỚI lỗi "relation event_deliveries does not exist". Cùng nội dung 0.7.7 (#184).

### Kiểm (S007-I-6 lát 2.3 — bắt tay chuyển chủ qua hai tiến trình, hai CSDL thật)
- 2026-12-01 — <!-- [2026-12-01 07:05 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.3 --> Chỉ test (fixture). A = tiến trình test, K = tiến trình con `test/bat-tay/nut-nhan.mjs` (CSDL riêng, mã bản cài riêng); nối nhau chỉ bằng HTTP + `bizcity_sync@1` có chữ ký, khai đúng `HANDOVER_EVENTS` vào peer / peer source như app thật. `bat-tay-hai-tien-trinh.test.mjs` 2/2 (chạy hai lần liền): mời ⇒ sai mã ⇒ đúng mã ⇒ K nhận chủ (epoch 2) ⇒ A kích hoạt; A⇒K đúng ba thông điệp `offered` · `wrong` · `confirmed`, đều giao xong có biên nhận; sổ nhận mỗi bên ghi đúng bản cài đã ký; mã không có ở `event_outbox` / `event_inbox` / `event_deliveries` / `history` của **cả hai** CSDL. Từ chối kèm lý do về tới A, A vẫn đang chuyển và không kích hoạt được. Cần cho open-ketoan đổi nguồn: không.

### Sửa (K-12 — migration 0012 chạy trên CSDL open-ketoan; lane R)
- 2026-12-01 — <!-- [2026-12-01 07:39 PM Johnny Chu - Chu Hoàng Anh] K-12 --> `migrate-ketoan-legacy.ts`: loại quyết định thứ ba "chạy …"; `0012_platform_giao_ban_cai_khac.sql` từ "hoãn" sang "chạy" — `core/peer-delivery.ts` đọc `locked_until` cho mọi kênh (webhook module open-ketoan) ⇒ trước đây việc nền lỗi mỗi giây sau đổi nguồn. Cùng nội dung bản 0.7.6 (#181).

> **Lưu ý khi nâng — chuyển chủ dữ liệu ĐỔI HÀNH VI** <!-- [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 --> (chủ 2026-12-01: "tư duy giống pair 2 thiết bị với nhau, bên đối tượng kết nối đồng ý thì mới gắn")
> - `core.authority.accept` nhận `{ axis, pairingToken }` (mã ghép 4 số của lời mời đang chờ) thay cho `{ axis, from, fromEpoch }`; trục ở bản cài nhận chỉ đổi khi bên giao xác nhận mã đúng. Chưa app nào dùng action này ở 0.7.4.
> - `core.authority.activate`: `to` / `ownerEpoch` thành tuỳ chọn (lấy từ lời mời đã được bên kia đồng ý; gửi kèm thì phải khớp); chưa đồng ý ⇒ `CONFLICT NOT_CONFIRMED`.
> - `core.authority.freeze` = mời: trả thêm `offer` + `pairingToken` (mã chỉ trả một lần; phản hồi lưu cho gửi lặp đã che).
> - **Migration 0016** (`data_authority.offer`, chỉ thêm cột).
> - Kết nối hai bản cài: thêm `HANDOVER_EVENTS.toReceiver` vào `on` của `registerPeer` (bên giao) / `registerPeerSource` (bên nhận), `HANDOVER_EVENTS.toGiver` theo chiều ngược lại.

### Thêm (S007-I-6 lát 2.2 — bắt tay chuyển chủ + mã ghép 4 số nối vào lõi)
- 2026-12-01 — <!-- [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 --> `core/handover.ts`: mời (đóng băng + mã 4 số `crypto.randomInt`) · cấp mã mới · huỷ (báo rút) · kích hoạt (chỉ khi đã xác nhận + biết epoch bên nhận) · đồng ý (gõ mã ⇒ proof) · từ chối. Chín sự kiện `bizcity.authority.*` đi qua peer-delivery + sổ nhận; handler kiểm bản cài đã ký (`SOURCE_MISMATCH`). Mã chỉ ở `offer.pin` của bên giao; qua kết nối chỉ có `proof = sha256(offerId|salt|mã)`, so bằng `timingSafeEqual`.
  - **Action mới:** `core.authority.decline` `{ axis, reason }` · `core.authority.reissue` `{ axis }` ⇒ `{ offer, pairingToken }` · `core.authority.pairing` (đọc, `settings:write`, không mở cho trợ lý) ⇒ `{ offer, pairingToken | null }`. `get` / `list` trả `offer` (vai giver / receiver, trạng thái, `attemptsLeft`, `peerEpoch`, lý do từ chối — không bao giờ có mã).
  - **Kiểm:** `bat-tay-chuyen-chu.test.mjs` 6/6 trên CSDL thật (đường event_outbox ⇒ event_inbox ⇒ processInboxOnce): trọn chuỗi có một lần sai · từ chối rồi huỷ · năm lần sai ⇒ khoá ⇒ cấp mã mới · gói giả nguồn · L-100 · mã không lọt vào sự kiện / sổ nhận / lịch sử. Kiểm ngược: bên giao coi mọi mã là đúng ⇒ 2 ca hỏng.

### Tài liệu (S004-DG — đánh giá tiến độ tách open-ketoan; lane R)
- 2026-12-01 — <!-- [2026-12-01 06:42 PM Johnny Chu - Chu Hoàng Anh] S004-DG --> `docs/phases/PHASE-004-CORE-DOC-LAP/60-DANH-GIA-TIEN-DO-TACH.md`: phiên bản nào open-ketoan dùng được, cổng ①–④ đo lại, 11 khoảng trống, lộ trình 7 bước tới "chính thức dùng open-silk độc lập".

### Sửa (S004-DG K-4, K-5 — công cụ đổi nguồn; lane R)
- 2026-12-01 — <!-- [2026-12-01 06:45 PM Johnny Chu - Chu Hoàng Anh] S004-DG K-4 K-5 --> `tools/doi-nguon/bat-troi.mjs --do` gọi `git log` không qua shell — trước hỏng trên Windows (`bad revision '%s'`). `tools/ma-tran-app.mjs` chạy `pnpm install --frozen-lockfile` trước khi dựng lõi — `node_modules` cũ sau khi lock đổi (zod 3 → 4) cho lỗi kiểu giả ở chính lõi.

### Tài liệu (S004-W1-7 — chủ chốt thứ tự đổi nguồn open-ketoan)
- 2026-12-01 — <!-- [2026-12-01 07:02 PM Johnny Chu - Chu Hoàng Anh] S004-W1-7 — chủ chốt: "đổi rồi rồi nâng zod sau" --> open-ketoan đổi nguồn trên lõi **0.7.x** (`zod` 3), nâng `zod` 4 / `kysely` 0.28 sau như một bước riêng cùng 0.8.0-beta; nhánh bảo trì `release/0.7.x` cho bản vá trong lúc chuyển. Số đo: trên 0.7.4 lỗi kiểu mới 0, trên `main` (`zod` 4) 52. Cổng ④ (claim tệp nền) đạt. PHASE-004 · 50 §4a, 10 §7; PHASE-001 S001-6 hết chặn.

### Sửa (bắt trôi open-ketoan tới dev ba9b560; lane R)
- 2026-12-01 — <!-- [2026-12-01 06:56 PM Johnny Chu - Chu Hoàng Anh] S004-W1-13 --> `ketoan-legacy/db-types.ts`: `SupplierProductsTable.tax_code` (open-ketoan 0195, NT-MH-032). `troi-ketoan.json` → ba9b560. Cùng nội dung bản bảo trì 0.7.5 (#176) — giữ `main` không thiếu cột này khi lên 0.8.

### Thêm (S007-I-6 — mã ghép 4 số trong ui-kit)
- 2026-12-01 — <!-- [2026-12-01 06:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — mã ghép 4 số trong ui-kit --> `@bizcity/web-shell/ui-kit`: `PinDisplay` (bên mời: mã 4 chữ số to, đếm ngược hạn, "Cấp mã mới") và `PinInput` (bên kia: 4 ô số, bàn phím số, mã điện thoại tự điền, dán "47 29" điền cả 4, gõ vào ô đã có số thì thay) + hàm thuần `normalizePin`, `pinEdit`, `pinCountdown`. Dùng chung cho chuyển chủ (c3) và ghép cặp hai ứng dụng (k2b). Thành phần không giữ, không gửi mã.

### Thêm (S007-I-6 — màn Chủ dữ liệu, lát 1)
- 2026-12-01 — <!-- [2026-12-01 05:34 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — màn Chủ dữ liệu lát 1 (DataAuthorityScreen) --> `@bizcity/web-shell/authority-screen`: `DataAuthorityScreen` + `AuthorityStyles` — danh sách trục danh mục (chủ · đang chuyển · bản chiếu, epoch, từ lúc), lịch sử trục, **Đóng băng** (sheet + xác nhận gõ mã trục) và **Huỷ chuyển** qua `core.authority.get / freeze / cancel`; bốn trạng thái; nút khoá nói vì sao; lỗi CONFLICT ra câu + cách sửa (`authority-model.ts`). **Theo chủ mới** (băng cảnh báo khi bản chiếu bị cách ly vì chủ đã đổi, đề xuất từ `core.sync.quarantine`, xác nhận gõ mã trục ⇒ `core.authority.follow`), danh sách trục từ `core.authority.list`, số gói chờ gửi (`eventPrefix`). Bước bên kia đồng ý (mã 4 số), duyệt ánh xạ, kích hoạt: chờ lát 2 của lane T. `examples/app.mjs`: `buildViDuApp({ extraActions })` cho test gắn thêm action lõi.

### Thêm (S007-I-6 lát 2 bước 1 — luật bắt tay chuyển chủ + mã ghép 4 số, chưa nối vào lõi)
- 2026-12-01 — <!-- [2026-12-01 05:52 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 --> Chủ: "tư duy giống pair 2 thiết bị với nhau, bên đối tượng kết nối đồng ý thì mới gắn"; "mã ghép 4 số digi cho nhanh. Áp dụng cho cả bước ghép cặp 2 ứng dụng". Hàm thuần ở `@bizcity/contracts` (`handover-offer.ts`): `decidePairingAttempt` (4 chữ số, hạn 10 phút, sai 5 lần ⇒ khoá; dùng chung cho ghép cặp hai ứng dụng), `decideGiverOffer`, `decideReceiverOffer`, `PAIRING`. 34 vector chung viết tay. Mô hình trạng thái mới `bat-tay-chuyen-chu` (kênh giao lặp + sai thứ tự) tìm ra L-100 trước khi viết mã lõi. Migration 0016 (cột `data_authority.offer`), sự kiện qua kết nối và action `decline` / cấp mã mới: bước sau.

### Thêm (S002-4b — ngắt mạch theo đích; lane T)
- 2026-12-01 — <!-- [2026-12-01 05:22 PM Johnny Chu - Chu Hoàng Anh] S002-4b ngắt mạch --> ADR-0003 §5 "đích lỗi liên tiếp thì tạm ngắt, đích khác không bị ảnh hưởng" (`core/peer-delivery.ts`, áp cho mọi kênh gửi ra ngoài: bản cài khác và webhook app ngoài). Không bảng mới, không migration: trạng thái theo (site, kênh) trong bộ nhớ tiến trình.
  - **Đóng ⇒ mở:** `breakerAfter` (mặc định 5) lỗi tạm liên tiếp (mạng, 5xx, 429, biên nhận không khớp) ⇒ kênh ngừng NHẬN việc trong `breakerBaseMs` (30 s), nhân đôi mỗi lần dò hỏng, trần `breakerMaxMs` (10 phút); `Retry-After` của đích kéo dài lần mở. Việc chưa nhận **giữ nguyên số lần thử** ⇒ đích tắt lâu không đẩy hàng nghìn việc tới `dead`.
  - **Nửa mở:** hết hạn ⇒ dò bằng đúng một việc; xong ⇒ đóng, chạy lại đủ song song. Lỗi vĩnh viễn (4xx) là lỗi của gói ⇒ không mở mạch.
  - Mới: `peerCircuits()` (trạng thái từng kênh cho màn kết nối), `breakerOpenMs()`, `PeerDispatchResult.paused`; log `bizcity.sync.peer_paused` / `peer_resumed`. Nhiều tiến trình ⇒ mỗi tiến trình tự ngắt (mỗi kỳ tối đa một lần dò mỗi tiến trình).
  - `peer-circuit.test.mjs` 5 / 5; ba đột biến (bỏ chặn khi mở · nửa mở nhận đủ 4 · coi 4xx là đích hỏng) đều bị bắt. Khung ba bản cài đặt thời gian ngắt ngắn cho ca C tắt.

### Sửa (HOTFIX-CLOCK — hạn thử lại theo đồng hồ CSDL; lane T)
- 2026-12-01 — <!-- [2026-12-01 05:45 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-CLOCK --> Bộ giao trộn hai đồng hồ: hạn `next_at` / `next_check_at` ghi bằng giờ **máy app** (`new Date(Date.now() + …)`), còn bước chọn việc đến hạn so với `now()` của **CSDL** ⇒ máy app nhanh hơn máy CSDL bao nhiêu thì việc "thử lại ngay" trễ bấy nhiêu. Gặp thật: T06 (`event-engine-spec`) đỏ chập chờn khi đồng hồ VM Docker trôi (`r2.done` = 0 dù khoảng chờ 0). Năm chỗ ghi hạn (`events.ts` ×2, `peer-delivery.ts`, `sync-inbox.ts` ×2) nay dùng `dbAfterMs(ms)` = `clock_timestamp() + make_interval(…)`.
  - `dong-ho-csdl.test.mjs` 2 / 2: giả máy app nhanh 60 s ⇒ việc thử lại ngay vẫn đến hạn ngay. Trên mã cũ cả hai ca hỏng.

> **Lưu ý khi nâng — ĐỔI PHỤ THUỘC, phá vỡ với app** <!-- [2026-12-01 02:28 PM Johnny Chu - Chu Hoàng Anh] SEC-1 — chủ duyệt 2026-12-01: "nâng kysely lên ≥ 0.28.17 và nâng zod lên 4" -->
> - **zod 3.25.76 ⇒ 4.6.7** ở mọi gói (vá lỗ hổng ngốn bộ nhớ, `pnpm audit` mức high). `@bizcity/contracts` xuất lược đồ zod ⇒ **app phải lên zod 4 cùng lúc** (ghép lược đồ zod 3 của app với lược đồ zod 4 của lõi là hỏng). Việc phải sửa trong app: `z.record(X)` ⇒ `z.record(z.string(), X)`; `z.AnyZodObject` ⇒ `z.ZodObject`; `ZodError.errors` ⇒ `.issues`; issue đổi khuôn (`type` ⇒ `origin`, `invalid_enum_value` ⇒ `invalid_value` + `values`, không còn `received`). Hướng dẫn chính thức: zod.dev/v4/changelog.
> - **kysely 0.27.4 ⇒ 0.28.20** (vá 3 lỗ hổng: JSON path, `sql.lit` MySQL, `JSONPathBuilder`). Lõi không gọi các API đó; không đổi mã.
> - **fastify-type-provider-zod 4.0.2 ⇒ 7.0.0** (bản 4 chỉ chạy với zod 3).

### Bảo mật (SEC-1 — nâng phụ thuộc có lỗ hổng)
- 2026-12-01 — `node tools/kiem-bao-mat.mjs --check --phu-thuoc`: **4 lỗ hổng high ⇒ 0 (ĐẠT)**. Build 0 lỗi; `pnpm test` đạt hết.
- **Câu lỗi tiếng Việt giữ nguyên dưới zod 4** (`core/http.ts` `issueText`): zod 4 đổi khuôn issue nên câu dịch sai im lặng ("không được để trống" thành "không được nhỏ hơn 1", danh sách giá trị hợp lệ thành "không hợp lệ") — build và bộ test cũ không bắt được (L-99). Test mới `zod-issue-texts.test.mjs`; kiểm ngược: lắp `issueText` cũ ⇒ hỏng.

### Thêm (S007-I-6 lát 1 — nguồn đọc cho màn Chủ dữ liệu, lane T theo yêu cầu lane I)
- 2026-12-01 — <!-- [2026-12-01 05:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1 — docs/ui/CHU-DU-LIEU.md §4 --> Chỉ thêm, không migration, không đổi hành vi cũ.
  - **`core.authority.list`** (`GET /api/v1/authority`, `documents:read`): `{ self, items: Authority[] }`, mọi trục của đơn vị, sắp theo mã.
  - **`core.authority.get`** nhận thêm `eventPrefix` tuỳ chọn ⇒ trả `pendingOutbox` (số lần giao sự kiện của trục còn chờ — cùng phép đếm với cổng `OUTBOX_NOT_DRAINED` của `activate`); không gửi ⇒ `null`.
  - **`core.sync.quarantine`** (`GET /api/v1/sync/quarantine/:axis`, `documents:read`): dòng đang cách ly của một trục, `peer` tuỳ chọn, `limit` ≤ 1000; mỗi dòng `{ id, peer, remoteId, version, reason, pageOwner: { instance, epoch } | null, at }`. `syncReceiver.quarantine` nay nhận `peer` tuỳ chọn và trả kèm `peer`.
  - **`AUTHORITY_ACTIONS`** (bảy action chuyển chủ) và **`SYNC_RECEIVER_ACTIONS`** để app gắn một lần bằng `mountActions` — trước đây các action chuyển chủ có nhưng không có nhóm để gắn.

### Tài liệu (S007-I-6 — mockup màn Chủ dữ liệu, chủ duyệt 2026-12-01)
- 2026-12-01 — <!-- [2026-12-01 02:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — mockup màn chuyển chủ dữ liệu --> `docs/ui/CHU-DU-LIEU.md` + `docs/ui/mockup-src/chu-du-lieu.html` (c1…c8) + 8 ảnh: danh sách trục, bốn bước chuyển chủ (đóng băng · bên kia nhận · duyệt ánh xạ · kích hoạt), theo chủ mới (L-98), bốn trạng thái, điện thoại. Chỉ tài liệu, không đổi mã.
  - Chủ chốt thêm (2026-12-01): chuyển chủ như **ghép đôi hai thiết bị** — bên nhận đồng ý bằng **mã ghép 4 chữ số** mới gắn; cùng mã cho bước ghép cặp hai ứng dụng (khung mới `k2b` trong `ket-noi.html`).

### Thêm (T18 — khung thử BA bản cài / BA CSDL thật; lane T)
- 2026-12-01 — <!-- [2026-12-01 02:30 PM Johnny Chu - Chu Hoàng Anh] T18 --> Chỉ test (*fixture*, không phải app thật). `test/ba-ban-cai.test.mjs` + `test/ba-ban-cai/nut.mjs` (một tệp nút, cấu hình qua `NUT_CFG`): A = tiến trình test (`oc-a`, bán hàng), B = tiến trình con (`oc-b`, kế toán: ghi phiếu rồi **phát tiếp** cùng giao dịch), C = tiến trình con (`oc-c`, kho). Chỉ HTTP + `bizcity_sync@1`, không broker; test đọc từng CSDL **riêng** để kiểm, không JOIN chéo.
  - **3 / 3:** chuỗi A ⇒ B ⇒ C, mỗi chặng có biên nhận `posted`; **truy vết** từ gói A tới phiếu kho chỉ bằng `correlationId` / `causationId` (B giữ chuỗi khi phát tiếp, phong bì đưa nguyên chuỗi sang C) · **C tắt**: A–B vẫn chạy hết, B giữ 5 gói cho C (lỗi mạng = tạm, không `dead`); C bật lại cùng địa chỉ ⇒ bắt kịp đủ, không nhân đôi; **đối soát** tám con số trên ba CSDL khớp số gói A phát · ba CSDL không có bảng nghiệp vụ của nhau, A không giao thẳng cho C.
  - Chạy ba lần liền 3 / 3. Đột biến: bỏ `causationId` khi handler sổ nhận phát tiếp ⇒ hai ca hỏng.
  - **Chỗ hở ghi lại:** phong bì gửi đi chưa mang `docRef` (`syncEnvelope` không đặt) ⇒ hộp thư cột "chứng từ" luôn trống; xử lý cùng S002-5 / S002-6.

### Thêm (LOI-DA-GAP L-97 — dọn CSDL thử mồ côi)
- 2026-12-01 — <!-- [2026-12-01 02:08 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-97 — công cụ dọn CSDL thử mồ côi --> `node tools/don-csdl-thu.mjs`: liệt kê CSDL thử `oc_t_…` theo hậu tố worktree; `--xoa` xoá CSDL mồ côi (worktree không còn, tạo quá 24 giờ, không ai đang nối), `--hau-to` xoá đúng một hậu tố, `--giu` giữ hậu tố của bản sao repo khác. Lệnh dựng máy thử thêm `--shm-size=1g`. Không đổi mã lõi.

### Sửa (LOI-DA-GAP L-99 — CSS của web-shell không còn đè nhau theo thứ tự nạp)
- 2026-12-01 — <!-- [2026-12-01 02:28 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 / M2 — một lớp bz-*, một tệp CSS làm chủ -->
  - `@bizcity/web-shell`: năm lớp do `ui-kit` làm chủ (`bz-btn` · `bz-chip` · `bz-badge` · `bz-state` · `bz-search`) không còn định kiểu trần trong `screen-css` / `dashboard-css` / `inspector-css`. App nạp `UiKitStyles` trước, sau hay không nạp đều ra cùng một màn.
  - Bàn soi có kiểu nút riêng (`.bz-ins .bz-btn`), không cần `DashboardStyles`. Nút "Tải lại" của dashboard nhận đúng cỡ chữ 14 px đậm (trước: dòng `font` không hợp lệ bị trình duyệt bỏ).
  - **App tự đè kiểu các lớp này:** bộ chọn của gói nay cụ thể hơn (vd `.bz-chips .bz-chip`), bộ chọn trần của app có thể không còn thắng — đè bằng token hoặc bộ chọn cùng phạm vi.
  - Kiểm: test L-99 trong `ui-kit.test.mjs`; `node packages/web-shell/test/chup/do-thu-tu-css.mjs` (Edge headless).

## [0.7.4] — 2026-12-01
<!-- [2026-12-01 12:37 AM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.4 — lane I phát hành theo chỉ đạo của chủ (2026-12-01: "hoàn thiện core để release hôm nay"). -->

> **Lưu ý khi nâng từ 0.7.3**
> - **Không có migration mới.** Phụ thuộc không đổi (`fastify` vẫn 5.12.8).
> - **Route công khai nay đọc phiên tuỳ chọn** (L-01): app đang tự gắn `core.meta.menu` / `screens` bằng `runAction` trên route có xác thực có thể bỏ đường vòng. Route cần quyền không đổi.
> - **Chuyển chủ dữ liệu đổi hợp đồng** (L-96): thêm bước `core.authority.accept` ở bản cài chủ mới; `core.authority.activate` **bắt buộc** `ownerEpoch` (lớn hơn epoch bên giao, không thì `CONFLICT EPOCH_NOT_AHEAD`). Chưa app nào dùng action này ở 0.7.3.
> - `ctx.afterCommit(fn)` (mới) và `@bizcity/web-shell/ui-kit` (mới) — chỉ thêm.
> - `BUILD_VERSION.kernel` nay là phiên bản gói lõi (trước: phiên bản app).

### Thêm (S002-4d — khung thử hai bản cài / hai CSDL thật; lane T)
- 2026-11-30 — <!-- [2026-11-30 11:13 PM Johnny Chu - Chu Hoàng Anh] S002-4d --> Chỉ test (*fixture*, không phải app thật). Lõi giữ kết nối CSDL theo tiến trình ⇒ bản cài B chạy ở **tiến trình con** `test/hai-ban-cai/nut-b.mjs` (CSDL B, mã `oc-b`, điểm nhận, vòng xử lý sổ nhận, vòng gửi biên nhận về A; tiêm lỗi `FAULT_DROP_SUBJECT`); bản cài A là tiến trình test (CSDL A, `oc-a`). Hai bên nối nhau chỉ bằng HTTP + `bizcity_sync@1`; test đọc CSDL B chỉ để KIỂM.
  - **`hai-ban-cai.test.mjs` 4 / 4:** chuỗi đi hết qua hai CSDL (A phát ⇒ B nhận + ghi sổ ⇒ biên nhận nghiệp vụ `posted` quay về A, băm A tính = băm B lưu) · **T03 thật** (B ghi sổ nhận xong rồi cắt kết nối ⇒ A gửi lại cùng mã ⇒ biên nhận đã lưu, B một phiếu, một dòng sổ nhận) · **B tắt** (A vẫn phát, lỗi mạng = tạm, gói sau cùng subject chờ) **rồi bật lại cùng địa chỉ** (bắt kịp đủ 5, đúng thứ tự, không nhân đôi) · hai CSDL không có bảng nghiệp vụ / sự kiện gốc của nhau. Chạy ba lần liền 4 / 4. Đột biến: coi lỗi mạng là vĩnh viễn ⇒ T03 và ca B tắt hỏng. `pnpm test` 402: 401 đạt, 1 bỏ qua có sẵn, mã thoát 0.
  - **Bẫy khi dựng khung (ghi để người sau khỏi vấp):** lõi đọc `DATABASE_URL` và `BIZCITY_INSTANCE` **một lần lúc nạp** (ở `csdlMoi` đầu tiên) ⇒ đặt mã bản cài trước, dựng CSDL của tiến trình test trước.

### Sửa (LOI-DA-GAP L-01 · L-02 · L-11 · L-12 — bốn lỗi lõi mở)
- 2026-12-01 — <!-- [2026-12-01 12:22 AM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP — bốn lỗi lõi mở, sửa cho 0.7.4 (chủ chỉ đạo 2026-12-01: hoàn thiện core để phát hành) -->
  - **L-01 route công khai đọc phiên tuỳ chọn** (`core/auth.ts`): có khoá / phiên hợp lệ ⇒ gắn `req.auth`, nên `core.meta.menu` / `screens` / `about` qua HTTP trả đúng theo người xem; không có, sai, hết hạn ⇒ như khách, **không 401**. App đang tự gắn các route này bằng `runAction` (đường vòng) có thể bỏ.
  - **L-02 `redactSecrets`** chỉ che giá trị chuỗi / số: đầu ra có object tên `key` (vd `{ keyId, prefix }`) gửi lặp trả lại đúng khuôn, bí mật bên trong vẫn che.
  - **L-11 `ctx.afterCommit(fn)`** — móc chạy sau khi giao dịch của action commit; huỷ, chạy thử, gửi lặp ⇒ không chạy; móc lỗi không làm hỏng kết quả.
  - **L-12 `BUILD_VERSION.kernel`** = phiên bản gói `@bizcity/platform` đang chạy (trước: `package.json` gốc app).
  - Test: `packages/platform/test/loi-core-0-7-4.test.mjs`, `packages/web-shell/test/app-mau-http.test.mjs` (ca L-01 hết skip).

### Sửa (HOTFIX-TEST — tệp test hỏng "cả tệp" chập chờn khi nhiều lane dùng chung máy Postgres thử)
- 2026-11-30 — <!-- [2026-11-30 11:36 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST --> Nguyên nhân: `CREATE DATABASE` sao từ `template1`; phiên khác đang ở `template1` (lane khác cũng đang dựng CSDL thử) quá 5 giây ⇒ Postgres từ chối **55006** "source database template1 is being accessed by other users" ⇒ `csdlMoi` / `csdlTrong` ném ở cấp tệp ⇒ tệp báo "test failed" mà không ca nào trượt. Gặp 4 lần ngày 2026-11-30 (`dien-tap`, `event-engine-spec`, `item-uom`, `documents-events`); chạy lại thì đạt.
  - **Tái hiện** (tập lệnh ngoài bộ test): giữ một kết nối ở `template1` rồi `CREATE DATABASE` ⇒ `55006` sau ~5 giây.
  - **Sửa:** `test/_csdl.mjs` thêm `taoCsdl(admin, name)` — thử lại khi gặp 55006, giãn nhịp có jitter (50 ms → 1,5 s, tối đa 40 lần); lỗi khác ném ngay. `csdlMoi` và `csdlTrong` dùng hàm này.
  - **Kiểm:** `csdl-tao.test.mjs` 2 / 2 (55006 hai lần ⇒ thử lại rồi được; hết lượt ⇒ ném 55006; lỗi khác — tên đã có `42P04` — không bị nuốt). Đột biến bỏ thử lại ⇒ ca 1 hỏng. Không đưa ca "giữ template1 thật" vào bộ test chung: nó gây đúng lỗi này cho lane khác chạy cùng lúc. `pnpm test` 411: 410 đạt, 1 bỏ qua có sẵn, mã thoát 0.
  - <!-- [2026-12-01 12:10 AM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST --> **Sửa kèm — thứ tự bước trong `pnpm test`:** `tools/kiem-mo-hinh.mjs` (từ #150) chạy TRƯỚC `pnpm run build`, mà các mô hình `docs/models/*.model.mjs` nạp `packages/contracts/dist` ⇒ đọc bản dựng cũ (worktree có `dist` cũ hơn `main`: báo vi phạm giả "STALE_EPOCH" của bản trước L-96) hoặc hỏng hẳn ở bản sao mới chưa có `dist`. Dời bước này ra sau `pnpm run build`. Đã kiểm: dựng lại rồi chạy ⇒ ĐẠT.

### Thêm (SEC-1 — máy kiểm bảo mật tĩnh + chính sách quét; lane T, chủ duyệt)
- 2026-12-01 — <!-- [2026-12-01 12:07 AM Johnny Chu - Chu Hoàng Anh] SEC-1 — máy kiểm bảo mật tĩnh + chính sách quét -->
  - `tools/kiem-bao-mat.mjs` trong `pnpm test` (`--check`): SEC-1 `sql.raw` · SEC-2 `eval` / `new Function` / `node:vm` · SEC-3 `dangerouslySetInnerHTML` · SEC-4 chuỗi giống bí mật trong mọi tệp git theo dõi (che khi in, không bỏ qua được) · SEC-5 `.query()` ghép chuỗi · SEC-6 action ghi mở MCP chưa khai `ai`. Sổ nợ `docs/scoreboard/bao-mat.json` (48 mục mốc đầu, không mục nào là lỗ hổng đã biết) chỉ được giảm.
  - `--phu-thuoc`: thêm `pnpm audit --prod --audit-level=high` cho lúc phát hành.
  - Chính sách: [docs/BAO-MAT.md](docs/BAO-MAT.md) — mỗi PR gì, lúc phát hành gì, gì chưa có (SBOM, giấy phép).
  - **Kiểm:** `kiem-bao-mat.test.mjs` 2 / 2 trên repo giả (bắt đủ sáu luật, không báo nhầm, bí mật không bỏ qua được).

### Thêm (M2 S003-12 — ui-kit; lane I)
- 2026-12-01 — <!-- [2026-12-01 12:04 AM Johnny Chu - Chu Hoàng Anh] M2 S003-12 --> **`@bizcity/web-shell/ui-kit`**: token một nguồn của `bizcity_ux@1` (`TOKENS_CSS`, `TOKEN_NAMES`; giá trị chép từ token open-cake đã duyệt + `--brand` + phông / thang khoảng cách của chuẩn; chế độ tối chưa có giá trị duyệt nên chưa khai) và thành phần chung: `Btn`, `Locked` (nút khoá nói vì sao + cách mở, R-UX-8), `Badge`, `Chip`, `Search`, `Tabs`, `Card`, `Pager`, `State` (bốn trạng thái, lỗi có "Cách sửa" + mã, R-UX-5/6), `Toast`, `Sheet` (Esc đóng, khoá khi lưu), `Confirm` (nói hậu quả, rủi ro cao phải gõ lại, R-UX-7), `UiKitStyles`. Thành phần chỉ đọc `var(--tên)`, mã màu chỉ ở `ui-kit-tokens.ts` (SC-UX-1, có test). Test `ui-kit.test.mjs` 6 / 6; ảnh thật `docs/ui/mockup-shots/that-uk1-bo-thanh-phan.png`, `that-uk2-dien-thoai.png` (`test/chup/chup-ui-kit.mjs`). Gói riêng `@bizcity/ui-kit` (PHASE-005 10-GOI) chờ lane R (LANES §9.4).

### Thêm (R-PLAT-6 — state machine tường minh + mô hình trạng thái; lane T) · Sửa: L-96 epoch chuyển chủ
- 2026-11-30 — <!-- [2026-11-30 11:25 PM Johnny Chu - Chu Hoàng Anh] R-PLAT-6 — mô hình trạng thái + L-96 (epoch chuyển chủ) -->
  - **Luật R-PLAT-6** (AGENTS.md): tìm hết state machine ngầm, viết tập trạng thái / bước / bất biến, luật chuyển là hàm thuần có vector; trục nhiều bên ghi có mô hình. Sổ lỗi `docs/LOI-DA-GAP.md` thêm mục 8–9 ở "Phép kiểm trước khi báo xong" và 17 dòng của lane T (L-80…L-96), mỗi dòng trỏ tới test chặn tái phát.
  - **Mô hình** `docs/models/`: TLA+ (`ChuDuLieu.tla`, `NhanFeed.tla`) + bộ duyệt mọi trạng thái tới được `tools/kiem-mo-hinh.mjs` (trong `pnpm test`, gọi hàm luật thật).
  - **Sửa L-96 (mô hình tìm ra):** sau khi chuyển chủ, bản chiếu cách ly mọi thay đổi của chủ mới vì bên giao tự đặt epoch + 1 còn chủ mới vẫn phát epoch 1. Nay: chủ mới **nhận chủ** trước (`acceptOwnership` / `core.authority.accept`: epoch = max(mình, bên giao) + 1), bên giao **kích hoạt với `ownerEpoch` chủ mới công bố** (`EPOCH_NOT_AHEAD` nếu không lớn hơn). **Đổi hợp đồng:** `core.authority.activate` và `dataAuthority.activate` bắt buộc `ownerEpoch` (mới có trên `main` từ hôm nay, chưa phát hành).
  - **Kiểm:** `kiem-mo-hinh.test.mjs` (biến thể giao thức cũ bị bắt kèm vết 3 bước), `handover.test.mjs` ca L-96, vector `transition` +4 ca.

### Tài liệu (README — One Business Document. One App.)
- 2026-11-30 — <!-- [2026-11-30 11:18 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN --> README khởi tạo lại theo bản chủ gửi: tầm nhìn "một tài liệu nghiệp vụ → một ứng dụng", ba trụ cột Vibe Fast · Build Trust · Connected by Design, mục mới "một tài liệu thành phần mềm kế toán — dữ liệu vẫn xuyên suốt" (năm thứ lõi giữ), trạng thái nói rõ luồng tài liệu → ứng dụng chưa phải kết quả đo. Ảnh tổng quan mới `docs/brand/opensilk-tong-quan.svg` (nền trắng, đỏ `#E6040E` + mực `#13171A`, theo docs/BRAND.md). Ảnh ba trụ cột cũ giữ lại trong `docs/brand/`.

## [0.7.3] — 2026-11-30
<!-- [2026-11-30 11:13 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.3 — lane R phát hành (LANES §1); bản bảo mật. -->

> **Lưu ý khi nâng từ 0.7.2**
> - **Bảo mật — `fastify` 5.12.8.** **App phải nâng `fastify` của mình lên đúng 5.12.8 cùng lúc** (cả `fastify-plugin` / `fastify-type-provider-zod` nếu app ghim): hai bản fastify trong một app ⇒ kiểu `FastifyRequest` / `FastifyInstance` không gán được cho nhau (chạy vẫn đúng). open-ketoan đổi nguồn: codemod tự làm.
> - **Migration lõi mới: 0013, 0014, 0015** (sổ nhận đồng bộ — lane T, ADR-0003). Chỉ thêm. Trên CSDL open-ketoan: **hoãn**.
> - `kysely` / `zod` chưa nâng — lý do và kế hoạch ở PHASE-004 · 50 §4b.
> - Ma trận làn tgz: tự tính mốc kiểu trên bản tạm còn nguyên nền riêng.

### Thêm (S007-T-11 — action chuyển chủ dữ liệu; lane T) · Sửa bảo mật: trợ lý AI lách được action không mở cho trợ lý
- 2026-11-30 — <!-- [2026-11-30 10:59 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — action chuyển chủ + chốt trợ lý ở runAction -->
  - `core.authority.get` (đọc) và `core.authority.freeze / cancel / activate` (ghi, quyền `settings:write` — rủi ro cao, bắt buộc `Idempotency-Key`), chủ hiện tại = mã bản cài (`selfInstance`). Kích hoạt nhận các cặp ánh xạ đã duyệt (mỗi cặp cần `remoteId` hoặc `remoteCode`).
  - **Sửa bảo mật (`runAction`):** gọi có `via` (kênh trợ lý MCP / Cell) mà action không khai `expose.mcp: true`, hoặc khai `ai: 'deny'`, ⇒ `FORBIDDEN`. Trước đây chỉ máy chủ MCP lọc danh sách công cụ; `runAction` — lớp chung của mọi đường vào — không chặn, nên một kênh gọi thẳng `runAction` với `via` chạy được cả action ghi không mở cho trợ lý (đo: đóng băng chủ dữ liệu ra `OK`). Bổ sung cho bộ test âm S007-T-8.
  - **Kiểm:** `authority-actions.test.mjs` 3 / 3. Bỏ chốt ở `runAction` ⇒ ca "trợ lý không gọi được" hỏng.

### Sửa (LOI-DA-GAP — xử lý các mục mở của lane I)
- 2026-11-30 — <!-- [2026-11-30 08:43 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP --> **L-34:** sau action trên màn chi tiết, web-shell ghi đầu ra action vào chỗ bản ghi (Duyệt ⇒ mất hết trường) — nay đọc lại bản ghi. **L-27:** nút trên chi tiết và nút hàng loạt khoá khi đang chạy. **L-28:** hàng loạt chạy lần lượt, báo "x xong · y lỗi (mã)", giữ dòng lỗi để làm lại (`runBulk`, `bulkSummary`). **L-31:** ngày hiện `dd/mm/yyyy`. **L-30:** `@bizcity/web-shell/screen-css` (CSS màn chỉ token, điện thoại có nhãn cột). **L-35:** action Duyệt của app mẫu không có route HTTP (nút bấm lỗi) — thêm route. **L-62:** `examples/app.mjs` + `app-mau-http.test.mjs` — app mẫu qua HTTP thật. **L-68:** `packages/web-shell/README.md`. Sổ lỗi thêm L-34, L-35, L-75. <!-- [2026-11-30 09:12 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-04 / L-13 --> **L-13:** web-shell vẽ nhãn `enum` (`valueLabels` của lõi #133) ở bảng, chi tiết, ô chọn, chip lọc; app mẫu khai nhãn tiếng Việt. **L-04:** bỏ skip ca "dòng danh sách có id" (lõi #131). <!-- [2026-11-30 10:27 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-33 / L-37 --> **L-37:** form sửa nạp giá trị hiện có (`EditForm`; trước mở form trống). **L-33:** app mẫu có trường tham chiếu "Người giữ" (danh mục `examples/nhan-vien`, migration 9003 / 9004), test HTTP các lời gọi của ô chọn, ảnh chạy thật. Sổ lỗi thêm L-36 (cột tham chiếu trong danh sách hiện mã — lane T).

### Thêm (S002-4e phần 2 — hộp thư kết nối: xem, mở gói, thử lại, mở lại từ cách ly; lane T)
- 2026-11-30 — <!-- [2026-11-30 10:05 PM Johnny Chu - Chu Hoàng Anh] S002-4e phần 2 --> Mockup k4, k5 (chủ duyệt 2026-11-30). `core/sync-mailbox.ts` (mới), app gắn bằng `mountActions(app, SYNC_MAILBOX_ACTIONS)`:
  - `core.sync.mailbox.list` (`GET /api/v1/sync/mailbox`, đọc): thư mục `inbox` · `sent` · `outbox` · `buffered` · `quarantined` · `failed`; mỗi dòng tách **vận chuyển** (đã nhận / chờ gửi / thử lại / dead) với **nghiệp vụ** (processed / posted / pending_approval / rejected / buffered / quarantined) + lý do; đếm theo trạng thái. Gói đi: chỉ tới bản cài OpenSilk (`peer.*`).
  - `core.sync.mailbox.open` (`GET /api/v1/sync/mailbox/:dir/:ref`, đọc): đầu thư (từ / tới, mã gói = Idempotency-Key, loại, chứng từ, băm, Key-Id, traceparent), nội dung **đã che trường nhạy cảm** theo tên khoá (tên, điện thoại, email, địa chỉ, MST, lương, tài khoản…; tiền / mã / số lượng giữ nguyên), biên nhận giao nhận + nghiệp vụ, dòng thời gian, các bản cách ly vì khác nội dung, `canRetry` / `canReopen`.
  - `core.sync.mailbox.retry` (ghi, bắt buộc lý do): gói đến `failed` ⇒ xử lý lại; gói đi `dead` vì lỗi tạm / tiến trình dừng ⇒ gửi lại. Lỗi vĩnh viễn ⇒ `CONFLICT` / `SYNC_NOT_RETRYABLE` (sửa ở nguồn).
  - `core.sync.mailbox.reopen` (ghi, bắt buộc lý do, `ai: deny`): gói `quarantined` ⇒ xử lý lại với **nội dung gốc**; bản cách ly vì khác nội dung ⇒ `SYNC_CONTENT_MISMATCH` (bên gửi phải gửi mã mới). Bằng chứng `audit_logs` ghi người làm + lý do, đối tượng `sync-package`.
  - **Quyền:** `sync:manage` (xem, thử lại) và `sync:quarantine` (mở lại) là **quyền của module `sync`** (`registerModulePermissions`), không thêm vào quyền nền — thêm vào quyền nền sẽ đổi bảng vai đang chạy của open-ketoan (bất biến tương thích `roles.test` / `doi-nguon.test`). App gắn hộp thư mới có; chủ đơn vị có sẵn.
  - `ERROR_REASONS`: `SYNC_NOT_RETRYABLE`, `SYNC_NOT_QUARANTINED`.
  - **Kiểm:** `sync-mailbox.test.mjs` 5 / 5 trên Postgres thật (gói vào sổ qua đúng điểm nhận đã ký): quyền module + rủi ro cao + action gác đúng quyền + che dữ liệu · thư mục k4 + thiếu quyền ⇒ FORBIDDEN + đơn vị khác không thấy · mở gói k5 không lộ số điện thoại ở đâu, đơn vị khác ⇒ NOT_FOUND · mở lại: thiếu `sync:quarantine` ⇒ FORBIDDEN, lý do ngắn ⇒ lỗi kiểm, xử lý lại với nội dung gốc (băm + nội dung không đổi), bằng chứng có người + lý do, không ở cách ly ⇒ CONFLICT · bản khác nội dung không mở lại được + thử lại chỉ cho gói lỗi. Đột biến: bỏ lọc đơn vị / tắt che / cho mở lại bản khác nội dung ⇒ mỗi lần ca tương ứng hỏng. `pnpm test` 392: 391 đạt, 1 bỏ qua có sẵn, mã thoát 0.

### Bảo mật (phụ thuộc — rà soát phát hành open-ketoan 2026-11-30)
- 2026-11-30 — <!-- [2026-11-30 10:48 PM Johnny Chu - Chu Hoàng Anh] BẢO MẬT --> **`fastify` 5.1.0 → 5.12.8** (`@bizcity/platform`): vá các lỗ hổng mức cao (phân tích content-type không hợp lệ, cấp phát bộ nhớ không giới hạn — GHSA-mg2h-6x62-wpwc, GHSA-mrq3-vjjr-p77c…), cùng major.
  - **App phải dùng cùng bản `fastify` với lõi**: app ghim 5.1.0 cạnh lõi 5.12.8 ⇒ hai bản, kiểu `FastifyRequest` / `FastifyInstance` không gán được (đo ở open-cake: 25 lỗi kiểu; chạy vẫn đúng). Nâng `fastify` của app lên **5.12.8** cùng lúc nâng lõi.
  - Codemod đổi nguồn (open-ketoan) nay **tự đưa phụ thuộc dùng chung** (`fastify`, `fastify-plugin`, `fastify-type-provider-zod`, `kysely`, `zod`, `pg`) về đúng bản lõi ghim. Đo làn tgz open-ketoan `dev`: hết lỗi kiểu fastify, còn đúng 3 lỗi có sẵn của nền riêng.
- **Chưa nâng (có lý do):**
  - `kysely` 0.27.4 (GHSA-wmrf-hv6w-mr66: SQL injection qua khoá JSON path): **lõi không dùng API JSON path** (quét `$jsonPath` / `ref('…->…')`: 0 chỗ) ⇒ không khai thác được qua lõi. Bản vá 0.28.17 có thay đổi phá vỡ và app import `sql` của chính mình ⇒ nâng **cùng lúc với app** ở 0.8 (PHASE-004 · 50).
  - `zod` 3 → 4 (major), `fastify-type-provider-zod` 4 → 7 (major): ở 0.8, có kế hoạch test.

### Thêm (L-36 — nhãn cột tham chiếu trong danh sách; lane T, yêu cầu lane I từ app mẫu)
- 2026-11-30 — <!-- [2026-11-30 10:36 PM Johnny Chu - Chu Hoàng Anh] L-36 — nhãn cột tham chiếu trong dòng danh sách -->
  - Dòng danh sách của thực thể có trường `ref` mang thêm `<trường>__display` (theo `display` của `field.ref`, mặc định trường mã của đích). Lấy theo lô: **một truy vấn cho mỗi cột ref mỗi trang** — giao diện không phải gọi `.get` từng dòng (N+1).
  - Không lộ: người xem không đọc được thực thể đích, hoặc trường hiển thị là trường nhạy cảm của đích ⇒ `null`. Xuất CSV / JSON / NDJSON vẫn chỉ ghi cột đã khai.
  - `ListDef.decorate` (móc sau truy vấn trang, chỉ thêm khoá) — chỗ chung cho các trường suy ra kiểu này. `core.meta.screens` → `list.columns[]` của cột ref có `ref { entity, display, field }`.
  - **Kiểm:** ca mới trong `entity-ref.test.mjs` (5 / 5). Bỏ kiểm quyền xem thực thể đích ⇒ ca hỏng (nhãn bị lộ).

### Thêm (S007-T-11 — chuyển chủ dữ liệu S004-DB-4; lane T)
- 2026-11-30 — <!-- [2026-11-30 09:34 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — chuyển chủ dữ liệu (S004-DB-4) -->
  - `@bizcity/contracts`: `decideTransition` (đóng băng / huỷ / kích hoạt — đi một chiều, chỉ chủ hiện tại, kích hoạt đúng chủ đã ghi lúc đóng băng, `epoch + 1`, replica không quay lại) và `proposeMapping` (ánh xạ chỉ theo `(kind, code)` khớp chính xác; trùng ⇒ mơ hồ cho người duyệt; không ghép theo tên). Vector `transition` (11 ca) + `mapping` (3 ca) trong `identity-authority.vectors.json`.
  - Lõi `dataAuthority.freeze / cancel / activate`: kích hoạt chặn khi outbox của trục còn lần giao chờ (`OUTBOX_NOT_DRAINED`), ghi `entity_links` canonical + replica + epoch + 1 trong **một** giao dịch; mỗi bước thêm một mục `history`. Không migration (dùng `data_authority` 0007).
  - Tài liệu: [docs/DINH-DANH-CHU-DU-LIEU.md](docs/DINH-DANH-CHU-DU-LIEU.md) §2b.
  - **Kiểm:** `handover.test.mjs` 3 / 3 trên Postgres + vector 5 / 5. Bỏ bước kiểm outbox ⇒ ca kích hoạt hỏng.

### Thêm (S002-4e phần 1 — xử lý nghiệp vụ từ sổ nhận + biên nhận nghiệp vụ; lane T)
- 2026-11-30 — <!-- [2026-11-30 09:42 PM Johnny Chu - Chu Hoàng Anh] S002-4e --> ADR-0003 §2.4 bước 4–5 + §2.5, `bizcity_sync@1` 0.1 §7.
  - **`core/sync-inbox.ts`** (mới): `registerInboxHandler({ type, module, axis?, handle })` — một handler / loại; chạy cùng mẫu subscriber nội bộ: khoá dòng sổ nhận → (khai `axis` ⇒ kiểm chủ dữ liệu + epoch bằng `decideIncomingChange`; sai ⇒ cách ly, handler KHÔNG chạy) → handler với `ctx.tx` → trạng thái + biên nhận nghiệp vụ, **một giao dịch**. Handler trả `processed` · `pending_approval` · `posted` · `rejected` (+ lý do) ⇒ `processed`; `buffered` (+ lý do, hẹn kiểm lại) ⇒ `buffered`; `quarantined` ⇒ `quarantined`. Handler lỗi ⇒ huỷ cả giao dịch, ghi lần thử + `last_error` riêng, hẹn lại có jitter; quá 8 lần ⇒ `failed` (vận hành, khác cách ly). Loại được phép mà chưa có handler ⇒ cách ly `SYNC_SCHEMA_UNSUPPORTED`. `processInboxOnce()` theo thứ tự trong (đơn vị, nguồn, subject): gói trước chưa xong ⇒ gói sau chờ. Vòng riêng trong runtime sự kiện.
  - **Biên nhận nghiệp vụ:** khi kết quả đổi, cùng giao dịch: lưu `business_receipt` + phát `bizcity.sync.receipt.issued` (chặn lặp bằng `dedupeKey`). Kênh gửi chỉ đưa sự kiện này về **đúng bản cài nguồn** của gói. Bên gửi nhận bằng handler có sẵn của lõi ⇒ `event_deliveries.business_receipt` của việc giao gốc (khác `receipt` = biên nhận giao nhận).
  - **Migration lõi 0015** (chỉ thêm cột): `event_inbox.next_check_at`, `last_error`, `business_receipt(_at)`; `event_deliveries.business_receipt(_at)`. CSDL open-ketoan: **chờ** (R-FLOW).
  - **Kiểm:** `sync-inbox.test.mjs` 8 / 8 trên Postgres thật, gói vào sổ qua đúng điểm nhận đã ký: xử lý + phát tiếp có causation + biên nhận có chứng từ tạo ra · **T06** · **T11** + thứ tự trong subject (đệm không phát biên nhận lặp, biên nhận đã lưu giữ nguyên) · **T12** (đúng chủ đúng epoch / epoch cũ / không phải chủ / thiếu epoch) · **T14** kế toán giả (gửi lại cùng mã = trùng; cùng chứng từ mã mới = `DUPLICATE_SOURCE_DOCUMENT`; kỳ khoá = `PERIOD_LOCKED`; chờ duyệt ≠ đã ghi sổ; một bút toán) · chưa có handler · biên nhận chỉ về đúng nguồn · bên gửi ghi biên nhận nghiệp vụ. Đột biến: bỏ cổng chủ dữ liệu ⇒ T12 hỏng · bỏ lọc biên nhận về nguồn ⇒ ca định tuyến hỏng · phát biên nhận khi không đổi ⇒ T11 hỏng · handler ghi ngoài giao dịch ⇒ T06 hỏng. `pnpm test` 387: 386 đạt, 1 bỏ qua có sẵn, mã thoát 0.
  - **Phần 2 (chưa):** action đọc hộp thư / mở một gói / mở lại từ cách ly có lý do + quyền `sync:manage`, `sync:quarantine` (mockup k4, k5 chủ duyệt 2026-11-30).

### Thêm (S002-4c — điểm nhận + sổ nhận giữa các bản cài; lane T)
- 2026-11-30 — <!-- [2026-11-30 08:58 PM Johnny Chu - Chu Hoàng Anh] S002-4c --> ADR-0003 §2.4, `bizcity_sync@1` 0.1 §4–§6. Nửa NHẬN của Delivery & ACK (NC-009 #8) + kiểm tin cậy (#3).
  - **`core/sync-inbound.ts`** (mới): `registerPeerSource({ instance, on, keys, tenants? })` khai bản cài được phép gửi tới (không khai ⇒ không nhận); `receiveDelivery()` kiểm theo thứ tự trần kích thước ⇒ chữ ký + cửa sổ 300 giây + khoá còn hiệu lực (hai khoá song song khi xoay, thu hồi có hiệu lực ngay) ⇒ phong bì ⇒ nguồn trong phong bì = bản cài đã ký ⇒ đích là bản cài này (`selfInstance`) + đơn vị có thật / được phép ⇒ loại sự kiện được phép ⇒ ghi sổ nhận ⇒ commit ⇒ trả lời. `mountSyncInbound(app)` gắn `POST /api/v1/sync/inbound` + bí danh `POST /api/v1/documents/inbound` (một mã, một sổ — D-2), route công khai về phiên người dùng, giữ thân THÔ để kiểm chữ ký.
  - Trả lời: **202** + `DeliveryReceipt` (mới) · **200** + biên nhận ĐÃ LƯU, `duplicate: true` (gửi lại cùng nội dung) · **409** `CONFLICT` / `SYNC_CONTENT_MISMATCH` (cùng mã khác nội dung: thêm một dòng cách ly trỏ về dòng gốc, dòng gốc giữ nguyên) · 401 / 403 / 404 / 400 kèm `details.reason` `SYNC_*`. Nguồn lạ cũng trả `SYNC_SIGNATURE_INVALID` (không cho biết bản cài nào có ở đây).
  - **`core/sync-wire.ts`**: thêm `verifySignature` (so thời gian hằng), `deliveryEnvelopeSchema` (zod, trường lạ ⇒ sai), `inboxDecision`.
  - **Migration lõi 0013** `event_inbox`: khoá chống trùng (nguồn, mã sự kiện, đơn vị đích) + băm; một dòng cách ly / (dòng gốc, băm khác); trigger chặn sửa nội dung / băm / khoá / biên nhận; RLS FORCE theo đơn vị đích; `trace_parent`, `key_id`. CSDL open-ketoan: **chờ** (R-FLOW).
  - `@bizcity/contracts` `ERROR_REASONS`: 10 lý do `SYNC_*` (R-ERR-6, R-ERR-11).
  - **Kiểm:** `sync-inbound.test.mjs` 9 / 9 trên Postgres thật: vector chung (6 ca chữ ký + phong bì đúng / sai) · nhận mới + gửi lại trả đúng biên nhận cũ + bí danh dùng chung sổ · **T04** 100 lần đồng thời ⇒ 1 dòng, một 202, mọi phản hồi cùng biên nhận · **T05** · **T13** (chữ ký sai, quá cửa sổ, thu hồi, nguồn lạ, thân sửa trên đường, xoay khoá, nguồn giả trong phong bì, loại không được phép, đích sai, vượt đơn vị) · phong bì sai / quá cỡ · nội dung không sửa được · **đầu–cuối** `registerPeer` ⇒ HTTP thật ⇒ điểm nhận: băm bên gửi = băm bên nhận, gửi lại ⇒ trùng. Đột biến: bỏ kiểm nguồn trong phong bì / coi khác băm là trùng / bỏ cửa sổ thời gian / bỏ giới hạn đơn vị ⇒ mỗi lần một ca hỏng. `pnpm test` 366: 365 đạt, 1 bỏ qua có sẵn, mã thoát 0.
  - **Chưa có (S002-4e):** xử lý nghiệp vụ từ sổ nhận, đệm, biên nhận nghiệp vụ, mở lại từ cách ly có quyền.

### Thêm (S007-T-10 phần 2 — sổ nhận đồng bộ phía bản chiếu; lane T) — **migration 0014**
- 2026-11-30 — <!-- [2026-11-30 07:30 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 2 — sổ nhận đồng bộ: migration 0014 + syncReceiver -->
  - Migration **0014** (ba bảng cơ chế, RLS FORCE): `sync_cursors` (con trỏ theo đơn vị · bên phát · trục), `sync_inbox` (bản chiếu: version cao nhất đã áp, cờ xoá = **bia mộ có version**, `ref {code, as_of}`, epoch chủ, `owner_unverified`), `sync_quarantine` (dòng cách ly + lý do, một lần / dòng · version · lý do; người duyệt chọn applied / discarded).
  - `syncReceiver` (`core/sync/receiver.ts`): `applyPage(tx, tenant, {peer, axis}, page, { onApply? })` — kiểm khuôn trang, đọc chủ trục, khoá dòng bản chiếu (FOR UPDATE), `decideApply` từng dòng, con trỏ tiến **cùng giao dịch**; lỗi ở bất kỳ đâu (cả `onApply` của app) ⇒ cả trang huỷ, con trỏ đứng yên. `cursor()`, `quarantine()`.
  - <!-- [2026-11-30 09:17 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 — chủ chốt: theo ADR-0003, feed + đối soát gom về S002-4; phía nhận dừng trước dòng cách ly --> Theo ADR-0003 §2.6: gặp dòng cách ly ⇒ dừng trang, con trỏ không tiến (`blockedAt`). Đổi số migration **0012 ⇒ 0014** (0012 là S002-4b đã merge, 0013 giữ cho sổ nhận sự kiện S002-4c). Bảng ở đây là phía nhận FEED (bản chiếu + con trỏ), không phải sổ nhận sự kiện / chứng từ của §2.4. Bỏ `break` (đi tiếp qua dòng cách ly) ⇒ ca cách ly hỏng.
  - Nâng cấp: open-ketoan hoãn 0014 (kế toán là chủ trục danh mục, không là bản chiếu) — ghi trong `migrate-ketoan-legacy.ts`.
  - **Kiểm:** `sync-receiver.test.mjs` 3 / 3 trên Postgres (thêm / sửa / bia mộ; gửi lại nguyên trang ⇒ 0 áp; dòng cũ sau bia mộ ⇒ bỏ; sai epoch / sai chủ ⇒ cách ly một lần; feed chưa có owner ⇒ áp + đánh dấu; lỗi ở onApply ⇒ huỷ cả trang, con trỏ đứng yên; trang sai khuôn ⇒ `VALIDATION_ERROR` nêu trường). Cho bộ nhận "quên" bản đã áp ⇒ ca 1 hỏng (gửi lặp bị áp lại).

### Thêm (S002-0 — mã bản cài ổn định: Node Identity; lane T)
- 2026-11-30 — <!-- [2026-11-30 08:36 PM Johnny Chu - Chu Hoàng Anh] S002-0 --> bizcity-platform NC-009 #1 (chủ chốt Q-SP-5): ba chỗ trước đây để app tự đặt chuỗi — `registerPeer({ from })`, `event.source.instance`, chủ dữ liệu `data_authority.owner_instance` qua `@bizcity/catalog` — nay đọc chung một mã.
  - `core/instance.ts` (mới): `selfInstance()` (chưa có ⇒ lỗi nêu cách đặt), `instanceOrUndefined()`, `configureInstance(id)` (đặt lúc khởi động; đổi sang giá trị khác khi đang chạy ⇒ lỗi), khuôn `[a-z0-9][a-z0-9-]{1,62}`.
  - Biến môi trường **`BIZCITY_INSTANCE`** (tuỳ chọn, kiểm khuôn; chế độ một site). **Chế độ nhiều site:** không tự ghép mã từ slug — báo "chờ open-setup cấp theo site (C7)"; `configureInstance()` vẫn dùng được.
  - `registerPeer`: `from` bỏ trống ⇒ mã bản cài của lõi; một site mà chưa có mã ⇒ báo lỗi **ngay lúc khai**. Header `Bizcity-Source-Instance` lấy đúng giá trị trong phong bì.
  - `@bizcity/catalog` `catalogModule({ instance? })`: bỏ trống ⇒ mã bản cài của lõi. Câu báo lỗi đổi "cần instance" ⇒ "cần mã bản cài (…)".
  - **Kiểm:** `instance.test.mjs` 4 / 4 (khuôn biến, chưa đặt, không đổi khi chạy, nhiều site) · `peer-delivery.test.mjs` +1 ca (đích không truyền `from` ⇒ mã từ `BIZCITY_INSTANCE` trong phong bì + header) · `catalog.test.mjs` +1 ca (bỏ trống ⇒ mã của lõi). `pnpm test` 357: 356 đạt, 1 bỏ qua có sẵn trên `main` (lane I, LANES §9.4), mã thoát 0.

### Tài liệu (S007-I-5 — mockup điều khiển kết nối giữa các bản cài)
- 2026-11-30 — <!-- [2026-11-30 08:26 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 --> `docs/ui/mockup-src/ket-noi.html` + năm ảnh `docs/ui/mockup-shots/k1…k5-*.png` (1800 × 1100, Edge headless, dữ liệu minh hoạ): k1 danh sách kết nối (trạng thái theo biên nhận, chờ gửi, lỗi, chủ / bản chiếu, Thử kết nối · Tạm dừng · Đối soát ngay) · k2 ghép cặp sáu bước (đang ở bước khoá: Key-Id + vân tay, bí mật hiện một lần, hai khoá song song khi xoay, cảnh báo khoá nhập tay tạm khi Workspace chưa ghép cặp tự động) · k3 thông số kết nối (trường `Lane` của `core/peer-delivery.ts` với nhãn dễ hiểu; kiểm "chờ trả lời < giữ chỗ" ngay trên form) · k4 hộp thư kết nối như mail (Hộp đến · Đã gửi · Chờ gửi · Đệm · Cách ly · Lỗi; trạng thái vận chuyển tách trạng thái nghiệp vụ) · k5 mở một gói (đầu thư, nội dung đã che, biên nhận giao nhận + nghiệp vụ, dòng thời gian, mở lại từ cách ly có lý do; không có nút sửa nội dung). Đi tiếp từ d5 (cùng token, cùng lớp `ds-*`). Chỉ mockup, không mã.

### Sửa (dòng danh sách có `id`; lane T — lane I đo ở app mẫu)
- 2026-11-30 — <!-- [2026-11-30 07:59 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-LIST-ID — dòng danh sách có id -->
  - Dòng của action danh sách (`defineListAction`, gồm `<thực thể>.list` sinh từ `defineEntity`) nay có `id` (chuỗi, cùng khoá dùng cho con trỏ). Trước đây `id` chỉ dùng làm con trỏ rồi bị bỏ khỏi dòng ⇒ màn danh sách bấm dòng không mở được chi tiết, ở mọi thực thể. Danh sách tự khai cột `id` thì giữ cột đó. Chỉ **thêm** trường (`bizcity_list@1` không đổi khuôn hiện có).
  - Xuất (CSV / JSON / NDJSON) vẫn chỉ ghi cột đã khai — `bizcity_list_export@1` không đổi.
  - **Kiểm:** `list-id.test.mjs` 2 / 2; bỏ phần sửa ⇒ ca 1 hỏng.

### Thêm (S007-T-10 phần 1 — hợp đồng phía nhận của đồng bộ `bizcity_sync@1`; lane T)
- 2026-11-30 — <!-- [2026-11-30 07:18 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 1 — hợp đồng phía nhận bizcity_sync@1 + vector -->
  - `@bizcity/contracts` (`sync.ts`): `changePageSchema` (khuôn trang feed), `decideApply` (cổng chủ rồi phiên bản ⇒ `insert · update · tombstone · skip STALE / DUPLICATE · quarantine`), `nextCursor` (trang rỗng giữ con trỏ cũ), `diffDigest` (thiếu · thừa · cũ · mới hơn bất thường · lệch trạng thái xoá). Tài liệu: [docs/DONG-BO-PHIA-NHAN.md](docs/DONG-BO-PHIA-NHAN.md).
  - Vector chung `packages/contracts/vectors/sync.vectors.json` (`bizcity_sync_vectors@1`): 30 ca. Gửi lặp không áp hai lần; dòng cũ đến muộn không hồi sinh bản ghi đã xoá; sai chủ / sai epoch ⇒ cách ly. Feed chưa có `owner` ⇒ nhận khi trục là bản chiếu nhưng đánh dấu `ownerUnverified`.
  - <!-- [2026-11-30 07:28 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 — chủ duyệt meta.owner + ChangeRow.ref vào bizcity_master_data@1 1.2.0 (bizcity-platform #49) --> Chủ duyệt: `meta.owner { instance, epoch }` và `ChangeRow.ref { code, as_of }` vào `bizcity_master_data@1` **1.2.0** (bizcity-platform #49) — chỉ thêm trường.
  - **Kiểm:** `sync-vectors.test.mjs` 4 / 4. Một bên nhận "ngây thơ" (có bản ghi rồi thì luôn ghi đè, không xét version) hỏng 3 / 14 ca áp dòng (lặp, dòng cũ sau bia mộ).

### Thêm (S005-F1-2c — nhãn cho giá trị enum; lane T, yêu cầu lane I từ app mẫu)
- 2026-11-30 — <!-- [2026-11-30 08:08 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2c — nhãn giá trị enum -->
  - `field.enum(nhãn, giá trị, { valueLabels: { 'may-tinh': 'Máy tính' } })`: khai sai (khoá không phải giá trị đã khai, nhãn rỗng / trùng, dùng trên kiểu khác enum) ⇒ lỗi lúc nạp. `core.meta.screens` mang `valueLabels` ở `form.fields[]`, `list.columns[]`, `list.filters[]` — web-shell hiện nhãn thay vì mã thô.
  - API vẫn chỉ nhận **mã**; nhập từ tệp nhận cả nhãn (không phân biệt hoa thường) và lưu mã.
  - **Kiểm:** ca mới trong `entity-ref.test.mjs` (4 / 4); tắt đổi nhãn ⇒ mã khi nhập ⇒ ca hỏng.

## [0.7.2] — 2026-11-30
<!-- [2026-11-30 08:26 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.2 — lane R phát hành (LANES §1). -->

> **Lưu ý khi nâng từ 0.7.1**
> - **Sửa lỗi chạy thật:** nhiều site (nhiều CSDL) cùng máy chủ cài cùng module một lúc không còn lỗi trùng vai `23505` (`ensureModuleDb`).
> - **Migration lõi mới: 0012** (`0012_platform_giao_ban_cai_khac.sql` — giao tới bản cài khác, ADR-0003; lane T). Chỉ thêm. Trên CSDL open-ketoan: **hoãn** (`CORE_COVERED_BY_KETOAN`).
> - **Trình chạy migration chặn hai tệp cùng số trong một nguồn** (R-DB-3) — app có trùng số sẽ dừng trước khi chạm CSDL; đổi số tệp mới hơn.
> - **Kiểu bảng kế toán bắt kịp open-ketoan** tới `dev` 6acfd6f: bảng hợp đồng (0188 / 0193), thời hạn sử dụng mặt hàng (0194), `vouchers.ts` (khu cách ly / gói kế toán).
> - **open-ketoan đổi nguồn:** dùng 0.7.2 (`--ban 0.7.2`), theo PHASE-004 · 10 §7.1 (bước 0: bắt trôi tới commit đổi nguồn).
> - open-cake: không phải sửa gì.

### Tài liệu (LOI-DA-GAP — sổ lỗi đã gặp và lỗ hổng)
- 2026-11-30 — <!-- [2026-11-30 08:23 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP --> `docs/LOI-DA-GAP.md`: 51 mục L-xx (lõi · web-shell · open-cake · quy trình), mỗi mục có triệu chứng, nguyên nhân, cách đã sửa, cách phòng, trạng thái + lane chủ; kèm phép kiểm 7 bước trước khi báo xong. Gặp lỗi mới thì thêm dòng.

### Thêm (S005-F1-2 — trường tham chiếu + cờ theo người xem cho bộ vẽ form; lane T, mở khoá S007-V-2 của lane I)
- 2026-11-30 — <!-- [2026-11-30 07:00 PM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — field.ref + cờ theo người xem trong metadata màn -->
  - `field.ref(label, to, { display? })` (`kind: 'ref'`, lưu id bản ghi đích). Ghi (thêm / sửa / nhập) ⇒ máy chủ kiểm bản ghi đích **có thật, cùng đơn vị, chưa lưu trữ** và người ghi **xem được** thực thể đích; sai ⇒ `VALIDATION_ERROR` có `details.field` hoặc `FORBIDDEN`. Ô trống ⇒ không gắn. Khai sai (`to` lạ, `display` trên trường không phải ref) ⇒ lỗi lúc nạp. Phần mở rộng chưa nhận `ref` (dùng `registerRelation`).
  - Metadata form (`core.meta.screens`): mỗi trường thêm `scale` (tiền mặc định 2), `ref: { entity, list, get, value, display }` và hai cờ tính **theo người xem**: `masked`, `readOnly`. Hợp đồng ở [PHASE-005 · 40 §2b](docs/phases/PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/40-VIEW-FRAMEWORK.md).
  - **Kiểm:** `entity-ref.test.mjs` 3 / 3 trên CSDL thật. Bỏ lệnh kiểm ref ở action thêm ⇒ ca 2 hỏng (`OK` thay vì `VALIDATION_ERROR`).

### Sửa (PHASE-039 — nhiều site cùng máy chủ cài cùng module một lúc)
- 2026-11-30 — <!-- [2026-11-30 08:05 PM Johnny Chu - Chu Hoàng Anh] PHASE-039 --> `ensureModuleDb`: vai `mod_<khoá>_owner` / `_rw` là của **cả máy chủ**, khoá advisory 727002 chỉ trong **một CSDL** ⇒ nhiều site (nhiều CSDL) cài cùng module một lúc đua, một bên lỗi `23505` (tái hiện 3 CSDL × 10 lượt ⇒ **20 / 30 lỗi**; sau sửa 0). Bắt trùng vai trong khối PL/pgSQL — không làm hỏng giao dịch người gọi. Test chạy thật `module-db-dua.test.mjs` (không có bản sửa ⇒ hỏng 23505). Đây cũng là nguồn "tệp test hỏng lúc nạp" còn lại khi nhiều lane chạy test catalog cùng máy Postgres thử.

### Thêm (S004-W2-8 · G-8 — kiểm ranh giới quét SQL migration; R-DB-3 trùng số)
- 2026-11-30 — <!-- [2026-11-30 07:58 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 --> **Luật R-SQL** ở `tools/kiem-ranh-gioi.mjs`: migration lõi **mới** (≥ 0012 — sau 0.7.1) chứa vai / quyền kế toán (`chief_accountant`, `cashier`, `'ledger:…'`…) bị đếm vào sổ nợ ⇒ `--check` chặn. Migration đã phát hành không sửa được nên không đếm; G-8 còn trong 0001 xử lý ở đợt C của 0.8 (PHASE-004 · 50).
- 2026-11-30 — <!-- [2026-11-30 07:58 PM Johnny Chu - Chu Hoàng Anh] R-DB-3 --> **`planMigrations` chặn trùng SỐ trong một nguồn** (hai nhánh cùng lấy 0012, khác tên) — trước đây chỉ chặn trùng tên, hai tệp cùng số đều chạy theo thứ tự chữ cái. Giữa các nguồn trùng số vẫn được. Đo: open-ketoan, open-cake, lõi hiện không có trùng số.

### Thêm (S007-V-2 — action-client HTTP + app mẫu chạy trên trình duyệt)
- 2026-11-30 — <!-- [2026-11-30 08:02 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 --> `@bizcity/web-shell/action-client` (`createHttpCall`, `buildRequest`): gọi action theo mã qua REST của lõi từ bảng tuyến của app, trả đầu ra action, ném phong bì lỗi của lõi, `Idempotency-Key` mới mỗi lần ghi. `examples/server.mjs` + `examples/web/`: hai app mẫu chạy thật trên trình duyệt (ảnh ở `examples/anh/`). Sửa app mẫu: quyền Duyệt là quyền module `vidu:duyet-nghi` (bản trước dùng nhầm `payments:approve` — không có trong lõi); migration đổi số `9001`/`9002` (bộ chạy gộp mọi nguồn theo tên, phải sau lõi).

### Thêm (S007-V-2 — hai app mẫu: sổ tài sản, đơn xin nghỉ)
- 2026-11-30 — <!-- [2026-11-30 07:44 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 --> `examples/so-tai-san` (23 dòng mã) và `examples/don-xin-nghi` (44 dòng, có action Duyệt) — mỗi app một tệp khai báo + một migration; web-shell vẽ màn từ metadata máy chủ. Test `app-mau.test.mjs` chạy thật trên Postgres. Đo được một lỗ hổng của lõi (báo lane T): dòng danh sách không có `id` (bấm dòng không mở được chi tiết).

### Sửa (S002-4b phần 2 — webhook app ngoài không còn gọi mạng trong giao dịch; lane T)
- 2026-11-30 — <!-- [2026-11-30 07:58 PM Johnny Chu - Chu Hoàng Anh] S002-4b phần 2 --> ADR-0003 D-4. Trước đây subscriber `<app>.webhook` gọi `fetch` **trong** giao dịch của dispatcher, giữ khoá dòng giao tới 5 giây, và một app chậm làm chậm mọi subscriber trong lượt.
  - `core/peer-delivery.ts` tổng quát thành **kênh gửi ra ngoài** (`registerOutboundChannel`): `registerPeer` và webhook app ngoài dùng chung bộ nhận – gửi – chốt; mỗi kênh tự dựng yêu cầu (`prepare`) và đọc phản hồi (`classify`), chọn có chặn subject khi việc đầu chết hay không.
  - `core/apps.ts`: webhook thành một kênh. **Hợp đồng với app không đổi:** consumer `<app>.webhook` (việc giao đang chờ chạy tiếp), thân phong bì 1.3, cùng header (`idempotency-key`, `bizcity-event-id`, `bizcity-event-type`, `bizcity-signature`, `user-agent: bizcity-webhook/1`), 2xx = xong, mọi lỗi khác = thử lại tối đa 10 lần, `dead` không chặn sự kiện sau, kết nối tắt sau lúc phát ⇒ xong không gửi, phân hệ tắt ⇒ `skipped`. Khác bên trong: giãn nhịp nay có jitter; thân trả về của app được đọc (trần 64 KB) thay vì huỷ.
  - `signWebhook` gọi `sync-wire.signHmac` (một khuôn chữ ký); tên cũ giữ nguyên.
  - **Kiểm:** `app-webhook.test.mjs` — 5 ca khoá hành vi chạy **đạt trên mã cũ trước khi chuyển** và đạt lại trên mã mới (mỗi lượt gọi cả `dispatchOnce` lẫn `dispatchPeersOnce`) + 2 ca chỉ đúng sau chuyển (lúc app chậm: dòng giao khoá được bằng `NOWAIT`, 0 giao dịch mở; `dead` không chặn subject). Đột biến: cho webhook chặn subject ⇒ ca cuối hỏng. `pnpm test` 317 / 317, mã thoát 0.

### Thêm (S002-4b phần 1 — giao tới bản cài khác: nhận – gửi – chốt; lane T)
- 2026-11-30 — <!-- [2026-11-30 07:32 PM Johnny Chu - Chu Hoàng Anh] S002-4b --> ADR-0003 §2.3, chuẩn `bizcity_sync@1` 0.1 (bizcity-platform #48). Không phụ thuộc mới.
  - **`core/peer-delivery.ts`** (mới): `registerPeer({ instance, from, url, on, key, accepts?, targetTenant?, lane? })` khai một bản cài đích ⇒ consumer `peer.<instance>` trong sổ subscriber, nên `emitEvent` tạo việc giao **cùng giao dịch** với dữ liệu như mọi subscriber. `dispatchPeersOnce()` giao theo ba bước: **① nhận** (giao dịch ngắn, `FOR UPDATE SKIP LOCKED`, đặt hạn giữ chỗ + mã giữ chỗ, chỉ việc đầu của subject) · **② gửi** (không giao dịch; phong bì `bizcity_sync@1`, chữ ký `Bizcity-Signature` theo khuôn webhook đang có + `Bizcity-Key-Id`, `Idempotency-Key = event.id`, không theo chuyển hướng) · **③ chốt** (giao dịch ngắn, chỉ khi mã giữ chỗ còn khớp). Song song giữa các đích; mỗi đích tối đa `concurrency` việc.
  - 2xx chỉ xong khi có biên nhận khớp (`eventId`, `target`) — lưu ở `receipt`. Lỗi tạm thời (mạng, 5xx, 429, 503) ⇒ hẹn lại theo giãn nhịp **có jitter**, tôn trọng `Retry-After` có trần; lỗi vĩnh viễn (4xx, 3xx) ⇒ `dead`. Việc đầu của một subject `dead` ⇒ việc sau cùng subject **không** được gửi tới đích đó (ADR-0003 D-3). Nhận nhiều lần mà chốt ít (`started_attempts − attempts` > ngưỡng) ⇒ `dead` lớp `crash`.
  - **Bất biến lúc khai:** hạn gọi < hạn giữ chỗ; điểm nhận HTTPS (http chỉ cho máy cục bộ); khai trùng ⇒ lỗi.
  - **`core/sync-wire.ts`** (mới, hàm thuần): `canonicalJson`, `bodyHash`, `classifyResponse` + kiểu `SyncEvent`, `DeliveryEnvelope`, `DeliveryReceipt`.
  - **`core/events.ts`** (chỉ thêm): `SubscriberDef.external` — dispatcher nội bộ bỏ qua; `registerEventLoop` — vòng giao tới bản cài khác chạy trong `startEventRuntime` với cờ bận riêng (đích chậm không làm chậm subscriber nội bộ). Hành vi subscriber nội bộ không đổi.
  - **Migration lõi 0012** (chỉ thêm cột vào `event_deliveries`): `locked_until`, `lease_token`, `started_attempts`, `error_class`, `receipt`, `receipt_at`. CSDL open-ketoan: **chờ** lên lõi (R-FLOW) — `CORE_COVERED_BY_KETOAN`.
  - **Kiểm:** `peer-delivery.test.mjs` 10 / 10 trên Postgres thật + máy chủ HTTP cục bộ đóng vai bản cài đích (*fixture*): vector chung (băm, phân lớp 15 ca, chữ ký) · T22 (lúc đích chậm đang treo: dòng giao khoá được bằng `NOWAIT`, 0 giao dịch mở, đích nhanh đã xong) · T09 · T03 (mất phản hồi ⇒ gửi lại cùng mã, thân giống từng byte) · 2xx không biên nhận ⇒ chưa xong · T21 cho đích · `Retry-After` 120 · T07 giữ chỗ · T23 · bất biến. Đột biến bản dựng: việc đầu dead không chặn ⇒ T21 hỏng · bỏ kiểm giữ chỗ ⇒ T07 hỏng · bỏ kiểm crash ⇒ T23 hỏng · giao tuần tự giữa các đích ⇒ T22 hỏng · coi 2xx là xong ⇒ ca biên nhận + vector hỏng. `pnpm test` 310 / 310, mã thoát 0.
  - **Chưa có (S002-4b phần 2):** webhook app ngoài vẫn gọi mạng trong giao dịch — chuyển sang bộ giao này ở PR kế tiếp. Ngắt tạm đích lỗi liên tiếp: chưa làm (giãn nhịp từng việc đã giới hạn tải).

### Thêm (S007-V-2 bước 2 — ô tham chiếu, ô che / chỉ xem)
- 2026-11-30 — <!-- [2026-11-30 07:17 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 --> Theo hợp đồng PHASE-005 · 40 §2b (lane T, PR #122): kiểu `ref` ⇒ `RefPicker` tải lười khi mở, gọi `ref.list` với `q` + `cursor`, "Tải thêm"; `RefLabel` đọc nhãn qua `ref.get` (chưa có ⇒ hiện mã). Cờ `masked` / `readOnly` theo người xem ⇒ ô khoá + nhãn "đã che" / "chỉ xem"; `formInput` KHÔNG gửi lại ô chỉ đọc / bị che (gửi lại giá trị đã che thì máy chủ từ chối cả lệnh — FORBIDDEN; lane T xác nhận); `validateForm` bỏ qua ô chỉ đọc. Giao diện không tự kiểm quyền — FORBIDDEN của máy chủ hiện thành câu báo trong ô.

### Sửa + Thêm (S007-V-2 bước 1 — sổ kiểu trường của renderer)
- 2026-11-30 — <!-- [2026-11-30 07:05 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 --> **Sửa:** web-shell hiện số / tiền bằng `Number(v)` (sai với số lớn, ví dụ 9007199254740993) và ô số là `type="number"`. Nay số / tiền giữ CHUỖI thập phân: hiện nhóm nghìn kiểu Việt bằng thao tác chuỗi, ô nhập là ô chữ `inputMode="decimal"`, kiểm cùng luật `checkDecimal` của lõi (test so khớp từng ca), `min` / `max` so bằng số nguyên lớn, nhận `scale` khi lõi gửi. **Thêm:** `@bizcity/web-shell/field-kinds` — `fieldKind`, `registerFieldKind` (thêm kiểu không sửa renderer, không ghi đè kiểu của lõi; kiểu lạ hiện như chữ).

### Thêm (S007-V-6 + V-4 — khe mở rộng công khai của `@bizcity/web-shell`)
- 2026-11-30 — <!-- [2026-11-30 06:56 PM Johnny Chu - Chu Hoàng Anh] S007-V-6 --> `@bizcity/web-shell/slots`: app / module chèn khối vào màn mà không sửa web-shell. Khe của khung `shell:header:trailing`, `shell:footer:before` + khe theo màn `list|form|detail:<key>:<vị trí>` (danh sách công bố ở `slots.lock.json`, chỉ thêm). Thứ tự theo `priority` rồi mã; trùng mã, khe lạ, hai khối cùng thay một khối ⇒ `SlotError`; khối `guard` không bị thay / tắt; không chèn HTML thô; khối lỗi chỉ hỏng khối đó. Màn danh sách / form / chi tiết đã có khe; thanh Bàn soi cắm vào `shell:footer:before` bằng `registerInspectorBar()`.

### Thêm (S006-I5-3 — thanh Bàn soi trong `@bizcity/web-shell`)
- 2026-11-30 — <!-- [2026-11-30 05:56 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 --> `InspectorBar` (`@bizcity/web-shell/inspector-bar`) + `InspectorStyles` (`/inspector-css`): thanh một dòng ở chân app (lượt · thời gian · SQL · câu trùng · đệm · lỗi · ◀ ▶ các lượt gần nhất) và bảng 6 thẻ (Tổng quan, Lỗi, SQL, Action, Sự kiện, Đệm) đọc từ `core.inspect.*`; đủ 4 trạng thái, Esc / Ctrl+`, nhớ thu gọn, sheet đáy trên điện thoại. Bàn soi tắt ⇒ không vẽ gì. Màu chỉ token. Theo mockup `ban-soi.html` #i1…#i5.

### Tài liệu (S002-4 — ADR-0003 giao nhận xuyên app; lane T)
- 2026-11-30 — <!-- [2026-11-30 07:15 PM Johnny Chu - Chu Hoàng Anh] S002-4 — ADR-0003 --> **ADR-0003** (Đề xuất; hướng đi chủ duyệt 2026-11-30): mỗi app một CSDL, HTTPS trực tiếp, không broker / WAL; subscriber nội bộ giữ một giao dịch, giao tới app khác theo nhận – gửi – chốt; một điểm nhận + một sổ nhận chống trùng theo (nguồn, mã, băm); biên nhận giao nhận tách biên nhận nghiệp vụ; không phụ thuộc mới. PHASE-002: S002-4 chia 4a…4e, thêm S002-7b, ma trận nghiệm thu T01–T23. CLAIMS giữ migration 0014, 0013. Không đổi mã.

### Thêm (S002-4a — bộ ca đặc tả Event Engine; lane T)
- 2026-11-30 — <!-- [2026-11-30 07:15 PM Johnny Chu - Chu Hoàng Anh] S002-4a --> `event-engine-spec.test.mjs`: khoá hành vi giao dịch của outbox / việc giao **trước** khi thêm bộ giao tới app khác (S002-4b) và sổ nhận (S002-4c). Chỉ test, không đổi mã.
  - **5 ca, Postgres thật:** T01 huỷ giao dịch ⇒ không sự kiện ma, không việc giao · T02 commit rồi không chạy dispatcher ⇒ sự kiện còn, giao sau đúng một lần · T06 handler lỗi giữa chừng ⇒ ghi bảng và sự kiện con qua `ctx` cùng bị huỷ, thử lại ra đúng một hiệu ứng, `causation_id` đúng · T07 hai `dispatchOnce` cùng lúc ⇒ handler chạy một lần · T21 subscriber **nội bộ**: việc đầu `dead` thì việc sau cùng subject vẫn được giao — giữ có chủ ý; bộ giao tới app khác sẽ làm ngược lại (ADR-0003).
  - **Kiểm ca có bắt lỗi:** bỏ `FOR UPDATE SKIP LOCKED` trong bản dựng ⇒ T07 hỏng; đưa handler kết nối ngoài giao dịch ⇒ T06 hỏng.
  - **Kiểm:** `pnpm test` trên Postgres 16 thật — 300 / 300 đạt, 0 bỏ qua, mã thoát 0; riêng tệp mới chạy ba lần liền 5 / 5.

### Thêm (BRAND — sơ đồ ba trụ cột trên README)
- 2026-11-30 — <!-- [2026-11-30 06:53 PM Johnny Chu - Chu Hoàng Anh] BRAND — sơ đồ ba trụ cột → OpenSilk vào README -->
  - `docs/brand/opensilk-ba-tru-cot.svg`: **Vibe nhanh** (Build Fast — ít code, ít token, tập trung nghiệp vụ) · **Tin cậy** (Trust — toàn vẹn, kiểm chuẩn, truy vết được) · **Kết nối** (Connect — ứng dụng độc lập, nghiệp vụ xuyên suốt), sợi chỉ đỏ `#E6040E` nối về **OpenSilk** — *Business Continuity by Design · One Thread. Infinite Apps.* Nền tối nằm sẵn trong ảnh nên hiện giống nhau ở giao diện sáng và tối của GitHub; chữ là văn bản SVG, có `title` / `desc` và `alt` đầy đủ.
  - README: sơ đồ đặt ngay dưới khẩu hiệu. Chủ chốt viết liền **OpenSilk** (Q-P7-2); phần chữ còn lại của README / BRAND đổi một lần ở việc S007-A-2 (lane R).

### Thêm (S007-T-6 — định danh + chủ dữ liệu: ma trận và vector chung; lane T)
- 2026-11-30 — <!-- [2026-11-30 06:02 PM Johnny Chu - Chu Hoàng Anh] S007-T-6 — ma trận định danh + chủ dữ liệu, vector chung -->
  - [`docs/DINH-DANH-CHU-DU-LIEU.md`](docs/DINH-DANH-CHU-DU-LIEU.md): mỗi trục — ID trong bản cài, cái gì đi trên dây, chủ khi đứng riêng / khi nối kế toán, bản chiếu sửa bằng gì, tra ngược bằng gì; 5 chỗ trống đã biết.
  - `@bizcity/contracts` thêm ba hàm thuần (`identity-authority.ts`): `resolveCodeAt` (mã + ngày ⇒ `current · superseded · not_yet · not_found · conflict`), `decideLocalWrite`, `decideIncomingChange` (bản chiếu chỉ nhận thay đổi đúng chủ, đúng epoch; `STALE_EPOCH` / `EPOCH_AHEAD` / `NOT_OWNER` / `NOT_REPLICA`) — hợp đồng cho sổ nhận và chuyển chủ, viết **trước** mã đồng bộ.
  - Vector chung `packages/contracts/vectors/identity-authority.vectors.json` (`bizcity_identity_vectors@1`): 16 ca tham chiếu trên dây, 9 ca tra mã, 5 ca ghi cục bộ, 7 ca nhận thay đổi. App PHP / SQL chạy cùng tệp.
  - `dataAuthority.assertWritable` và `resolve` của Common Catalog (mặt hàng, đơn vị, kho, đối tác) dùng chung các hàm này thay cho logic chép tay.
  - **Sửa kèm:** tra mã khi ngày rơi vào khoảng mã tạm ngừng rồi dùng lại — trước đây lấy dòng đầu / cuối theo thứ tự chèn (ra `not_yet` hoặc khoảng tương lai); nay ra `superseded` với khoảng đã qua gần nhất. Mã trỏ tới hai bản ghi cùng ngày (trái ADR-0008 D4) ⇒ `CONFLICT` thay vì chọn bừa.
  - **Kiểm:** `identity-vectors.test.mjs` 4 / 4; ca CSDL mới trong `catalog/test/don-vi-kho-doi-tac.test.mjs` — với `ma.ts` cũ hỏng (`not_yet`), với mã mới qua.

### Thêm (S007-A-5 — máy kiểm liên kết trong tài liệu; lane T)
- 2026-11-30 — <!-- [2026-11-30 06:16 PM Johnny Chu - Chu Hoàng Anh] S007-A-5 — máy kiểm liên kết trong pnpm test -->
  - `tools/kiem-lien-ket.mjs`: mọi link tương đối trong `.md` (git theo dõi) phải trỏ tới tệp / thư mục có thật; báo `tệp:dòng → đích` + cách sửa; thoát 1 khi có link chết. Nằm trong `pnpm test` (bước thứ ba). Bỏ qua link ngoài, chỉ neo, khối mã, mã trong dòng, chú thích.
  - Sửa 3 link chết có từ trước: `packages/contracts/README.md` (bảng trụ cột nay ở canon open-hub R-CANON-18 — ghi tên, không link chéo repo), `packages/platform/README.md` (module-sdk không có README ⇒ trỏ `src/index.ts`; lộ trình cũ ⇒ `docs/ROADMAP.md`).
  - **Kiểm:** `kiem-lien-ket.test.mjs` 2 / 2 trên repo giả (bắt link chết đúng dòng; không báo nhầm 7 kiểu link hợp lệ). Bỏ phần sửa README ⇒ máy kiểm báo đủ 3 link, thoát 1.

### Sửa (HOTFIX-TEST — hai nguồn test chập chờn khi nhiều lane chạy cùng máy Postgres thử)
- 2026-11-30 — <!-- [2026-11-30 05:46 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST --> (1) `migrate`, `nen-tang`, `roles` dựng lược đồ ngay trên CSDL quản trị chung (`TEST_DATABASE_URL`) ⇒ hai lane cùng lúc tạo cùng bảng ⇒ "duplicate key … pg_type_typname_nsp_index"; nay mỗi tệp một CSDL trống riêng của worktree (`csdlTrong`). (2) `CREATE ROLE oc_app` của `csdlMoi` đua giữa các lane (vai là của cả máy chủ) ⇒ tệp hỏng lúc nạp, không dòng lỗi — tái hiện: 3 tiến trình × 10 lượt ⇒ 18 lỗi 23505; nay trùng vai = đã có.

### Thêm (S004-W1-13 — bắt trôi nền riêng của open-ketoan)
- 2026-11-30 — <!-- [2026-11-30 05:24 PM Johnny Chu - Chu Hoàng Anh] S004-W1-13 --> open-ketoan còn sửa nền riêng sau khi tách (146 commit tới c60e027, 2 tệp): **kiểu bảng hợp đồng (0188 / 0193), thời hạn sử dụng (0194) và `vouchers.ts` đã chép sang lõi** (khu cách ly / gói kế toán). Công cụ `tools/doi-nguon/bat-troi.mjs` (`--do`, `--kieu-bang --ghi`); ma trận báo trôi theo `docs/scoreboard/troi-ketoan.json`, `--strict` chặn.

### Thêm (S007-T-8 — bộ test âm cho một đường action; lane T)
- 2026-11-30 — <!-- [2026-11-30 12:33 PM Johnny Chu - Chu Hoàng Anh] S007-T-8 — bộ test âm một đường action -->
  - `action-negative.test.mjs`: REST / MCP / giao diện / nhập đều đi `runAction`, nên mỗi ca chặn cho mọi đường vào. **7 ca:** hai lệnh "gửi" đồng thời ⇒ đúng một thắng (`CONFLICT` cho lệnh thua, một dòng hoạt động) · cùng khoá idempotency ở đơn vị khác chạy riêng · thu quyền rồi gửi lại khoá cũ ⇒ `FORBIDDEN` (không phát lại kết quả đã lưu) · chèn SQL qua danh sách: cột sắp / lọc lạ ⇒ `VALIDATION_ERROR`, giá trị lạ chỉ là dữ liệu, bảng còn nguyên · `tenantId` trong thân bị bỏ, chứng từ của đơn vị khác ⇒ `NOT_FOUND` · gọi qua MCP: cùng quyền, cùng khuôn, quyền rủi ro cao trợ lý không làm thay, bằng chứng ghi `actor_kind = ai` + `on_behalf_of`.
  - Không lặp ca đã có: huỷ giao dịch ⇒ không lọt outbox và cùng khoá khác nội dung (`actions-runtime.test.mjs`), RLS ở tầng CSDL (`document-spine.test.mjs`).
  - **Sửa (chủ chốt 2026-11-30)** <!-- [2026-11-30 05:12 PM Johnny Chu - Chu Hoàng Anh] S007-T-8 — khác người gọi ⇒ IDEMPOTENCY_CONFLICT -->: trước đây người 2 cùng đơn vị dùng trùng khoá của người 1 ⇒ nhận lại phản hồi của người 1, lệnh của người 2 không chạy (cột `action_requests.actor` có lưu nhưng không so). Nay: phạm vi khoá giữ `(đơn vị, action, khoá)` như chuẩn §8; gửi lặp mà **khác người gọi** ⇒ `409 IDEMPOTENCY_CONFLICT` "khoá đã được người khác dùng — tạo khoá mới". Chính người đó gửi lại vẫn phát lại. Không migration. Bỏ dòng so người gọi ⇒ ca 7 hỏng.

### Sửa (S004-W1-6 — diễn tập nâng cấp trên CSDL dev)
- 2026-11-30 — <!-- [2026-11-30 12:31 PM Johnny Chu - Chu Hoàng Anh] S004-W1-6 --> Diễn tập open-ketoan 0.1 → lõi Release 0.7.1 trên CSDL dev: **ĐẠT** (PHASE-004 · 20 §5b). Bộ đo bất biến: S-2 chịu được CSDL chưa có cột `source`; mục W gắn migration (`mig`) — migration hoãn ⇒ mục "hoãn". Ma trận: không xoá CSDL mốc khi dùng lại bản ghi.

### Thêm (R-MONEY-11 §3b luật 3 — lỗi tiền phát hiện SAU khi ghi đi vào việc cần sửa; lane T)
- 2026-11-29 — <!-- [2026-11-29 11:37 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 §3b luật 3 — đối soát chứng từ đã ghi ⇒ việc cần sửa + dòng Hoạt động -->
  - `core.money.audit` (đọc, `documents:read`, `GET /api/v1/money/audit`, MCP): kiểm Σ dòng = tổng trên chứng từ đã ghi của một loại (bỏ chứng từ đã huỷ / lưu trữ), theo trang `after` / `limit`; mỗi lỗi có số chứng từ, link, luật, mong / thực / lệch (chuỗi thập phân đúng), cách sửa.
  - `core.money.audit-record` (ghi, `documents:write`, `POST /api/v1/money/audit`): như trên, rồi mỗi lỗi: việc "Sửa lệch tiền: …" giao người lập (hiện ở "Việc của tôi") + thông báo có link + một dòng Hoạt động `money.audit.finding`. Đã có việc đang mở cho chứng từ ⇒ không tạo thêm. Người lập không phải người dùng đang hoạt động ⇒ vẫn ghi Hoạt động, trả ở `unassigned`.
  - App khai dòng tiền của loại chứng từ bằng `registerDocumentLines(type, provider)` (module-sdk) — lõi không biết bảng dòng của app. Không bảng mới: dùng `entity_tasks` và `document_activities`.
  - Tổng đọc từ CSDL được chuẩn hoá (`normalizeDecimal`) trước khi so — không có bước này, `numeric` có số 0 thừa (`300.0000`) bị báo nhầm là "số tiền không hợp lệ".
  - **Kiểm:** `money-audit.test.mjs` 2 / 2 (chứng từ lệch ⇒ đủ trường; chứng từ khớp không báo; ghi việc + Hoạt động + thông báo; chạy lại không trùng; phân trang; chỉ xem ⇒ FORBIDDEN). Bỏ bước chuẩn hoá ⇒ ca 1 hỏng.

### Thêm (R-MONEY-11 — bất biến tiền truy được tới chứng từ / dòng; lane T)
- 2026-11-29 — <!-- [2026-11-29 10:50 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 — bất biến tiền truy được; trục chứng từ chặn ghi khi Σ dòng ≠ tổng -->
  - `core/money-invariants.ts` (xuất ở `@bizcity/module-sdk`): `assertLinesTotal` (Σ dòng = tổng), `assertBalanced` (Σ Nợ = Σ Có ⇒ `UNBALANCED_ENTRY`), `assertAllocation` (Σ phân bổ = tổng gốc). Tính bằng số nguyên lớn theo đơn vị nhỏ nhất của tiền — đúng tới xu cả khi vượt độ chính xác của số thực.
  - Lỗi theo [docs/R-MONEY.md §3b](docs/R-MONEY.md): câu báo nêu số chứng từ + hai số tiền + độ lệch (vd "Hoá đơn HD-2026-0142: tổng các dòng 1.249.999, tổng chứng từ 1.250.000 — lệch -1"); `details` có `rule`, `docRef` / `docNo` / `link`, `field`, `expected` / `actual` / `diff` (chuỗi chính xác), danh sách dòng, `remedy` theo `bizcity_remedy@1` (bước, vai, kiểm lại, việc không được làm). Số tiền sai ở dòng ⇒ báo **từng dòng**. `requestId` / `traceId` do lớp HTTP gắn như mọi lỗi.
  - `documentSpine.create / update` nhận `lines` (không lưu ở trục): Σ dòng ≠ tổng ⇒ chặn ghi; số chứng từ vừa cấp không bị tiêu (giao dịch huỷ).
  - **Sửa kèm (R-MONEY-13):** `checkDecimal` đếm chữ số lẻ như người dùng gõ, trước khi bỏ số 0 cuối — `"1.000"` với tiền (tối đa 2 số lẻ) trước lọt thành **1**, nay báo lỗi kèm gợi ý bỏ dấu chấm ngăn nghìn; `"12.500"` với tiền cũng báo. Thêm tuỳ chọn `maxDigits`. Vector +5 ca.
  - **Kiểm:** `money-invariants.test.mjs` 6 / 6 (kiểm đủ trường truy lỗi, không chỉ "có lỗi"). Bỏ phần "chứng từ nào" khỏi lỗi ⇒ 2 ca hỏng; cộng qua số thực ⇒ 1 ca hỏng.

## [0.7.1] — 2026-11-29
<!-- [2026-11-29 11:39 PM Johnny Chu - Chu Hoàng Anh] PHÁT HÀNH 0.7.1 — lane R phát hành (LANES §1). -->

> **Lưu ý khi nâng từ 0.7.0**
> - **Bắt buộc với open-ketoan:** 0.7.0 không dùng được để đổi nguồn — `exports` của gói phát hành còn điều kiện `development` (trỏ `./src/*.ts`), vitest của open-ketoan nạp .ts trong `node_modules` và hỏng 362 / 396 tệp. 0.7.1 bỏ điều kiện này. Đổi nguồn theo PHASE-004 · 10 §7.1 (codemod `--ban 0.7.1`, bỏ ba gói nền, **bỏ mục gói lõi trong `package-lock.json`**).
> - **Repo đổi tên open-core → open-silk:** URL Release mới `https://github.com/hoanganh8389/open-silk/releases/download/v0.7.1/…` (URL `open-core` cũ GitHub còn chuyển hướng).
> - **Gói mới trong Release:** `@bizcity/catalog` (Common Catalog — mặt hàng, ĐVT, cây đơn vị, kho, đối tác; lane T).
> - **Phá vỡ nhỏ** (chỉ app import từ `@bizcity/contracts`): `ROLES` / `Role` / `ROLE_LABELS` và `SCREENS` sang `@bizcity/accounting-contracts`; `ERROR_REMEDY` rỗng phần kế toán tới khi gói kế toán nạp. open-cake: không dùng — không sửa gì.
> - Không migration lõi mới so với 0.7.0 ngoài các mục ghi bên dưới (nếu có, xem từng khối).

### Sửa (S004 cổng ② — gói phát hành dùng được với open-ketoan)
- 2026-11-29 — <!-- [2026-11-29 11:35 PM Johnny Chu - Chu Hoàng Anh] S004 cổng ② --> **Gói phát hành bỏ điều kiện `development` khỏi `exports`** (`tools/dong-goi.mjs`): 0.7.0 trỏ `development` → `./src/*.ts` ⇒ app chạy với điều kiện này (vitest của open-ketoan) nạp .ts trong node_modules và Node từ chối — 362 / 396 tệp test hỏng. `dong-goi --goc <tiền tố>`: gói trỏ nhau bằng tiền tố khác URL Release (ma trận: `file:`). Ma trận `--tgz`: open-ketoan cài lõi từ tgz, đúng 1 bản mỗi gói, so mốc — **3116 / 22** (nền riêng 3122 / 21). Quy trình đổi nguồn: bỏ mục gói lõi trong `package-lock.json` (PHASE-004 · 10 §7.1).

### Đổi (S004-W2-8 phần 2b-1 — phương án khắc phục kế toán rời @bizcity/contracts)
- 2026-11-29 — <!-- [2026-11-29 11:01 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2b-1 --> **Phá vỡ với app import `SCREENS` từ `@bizcity/contracts`** (màn của open-ketoan) ⇒ `@bizcity/accounting-contracts`. `RemedyRole` mở (vai chung + chuỗi); `REMEDY_ROLE_LABELS` / `ERROR_REMEDY` cùng đối tượng, **rỗng phần kế toán** tới khi gói nội dung gọi **`registerErrorRemedies({ roles, remedies, stopTheLineRole })`**. Gói kế toán đăng ký lúc nạp: 4 phương án sổ (`UNBALANCED_ENTRY`, `PERIOD_LOCKED`, `POSTING_FAILED`, `LEDGER_APPEND_ONLY`), nhãn `accountant` / `chief_accountant`, vai bước dừng ghi sổ `chief_accountant` (lõi riêng: `owner`). open-ketoan (`@ketoan/contracts`) thấy như cũ — ma trận 650 import, thiếu 0, kiểu MỚI 0. Ranh giới **75 → 69**.

### Thêm (R-MONEY-8 — máy kiểm tĩnh "không tính tiền bằng số thực"; lane T)
- 2026-11-29 — <!-- [2026-11-29 11:17 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-8 — máy kiểm tĩnh tools/kiem-tien.mjs (cùng heuristic SC-STD-5 của open-ketoan) -->
  - `tools/kiem-tien.mjs`: bắt (1) làm tròn tiền bằng `Math.round / floor / ceil / trunc / toFixed`, (2) hàm chia tiền tự viết khi tệp không dùng `allocate / schedule` chung — **cùng heuristic và cùng mã SC-STD-5** với bộ kiểm của open-ketoan để hai repo báo giống nhau; thêm (3) `parseFloat` trên tiền, (4) ép tiền sang `float8 / real / double precision` trong SQL. Mỗi dòng báo: mã luật · tệp:dòng · dòng mã · cách sửa · trỏ `docs/R-MONEY.md`.
  - Sổ nợ `docs/scoreboard/tien.json` theo dấu vân, chỉ được giảm; `--check` trong `pnpm test`. Lõi hiện **0 vi phạm** (miễn có lý do: `contracts/src/money.ts` — chính là thư viện tiền). Bỏ qua có chủ ý: chú thích `kiem-tien: bỏ qua — <lý do>` trên dòng.
  - Khác SC-STD-5 một chỗ: `\bck[A-Z_]` thay `ck[A-Z_]` — mẫu cũ khớp giữa chữ "TICKET" (báo nhầm `apps.ts:137`); đã báo lại open-ketoan.
  - Quét repo app: `node tools/kiem-tien.mjs --goc ../open-cake --duoi apps/api/src,packages` (chỉ đọc). Đo 2026-11-29 trên open-cake: 3 chỗ (thành tiền dòng và tổng đơn ở `orders/service.ts:67, 205`; kiểm số lẻ của giá ở `catalog/standard.ts:36`).
  - **Kiểm:** `kiem-tien.test.mjs` 3 / 3 trên repo giả (bắt đủ bốn loại; không báo nhầm roundMoney / allocate dùng chung, "TICKET", chú thích, dòng bỏ qua có lý do, tệp test). Bỏ `\b` trước `ck` ⇒ 2 ca hỏng.

### Đổi (S004-W2-8 phần 2a — vai kế toán rời @bizcity/contracts)
- 2026-11-29 — <!-- [2026-11-29 10:44 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2a --> **Phá vỡ với app import `ROLES` / `Role` / `ROLE_LABELS` từ `@bizcity/contracts`:** danh sách vai tĩnh (`chief_accountant`, `accountant`…) là của open-ketoan ⇒ nay ở **`@bizcity/accounting-contracts`** (nội dung giữ nguyên). open-ketoan import từ `@ketoan/contracts` (= gói kế toán) — **không đổi dòng nào**; open-cake không dùng. Lõi dùng vai theo sổ đăng ký (`core/roles.ts`). Ranh giới **78 → 75**.

### Tài liệu (R-MONEY-7…13 — bảo toàn số cho kế toán; lane T)
- 2026-11-29 — <!-- [2026-11-29 10:04 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-7…13 — bảy nguyên tắc bảo toàn số (chủ chốt) -->
  - [docs/R-MONEY.md](docs/R-MONEY.md) (bản gốc): số đã ghi sổ là nguồn duy nhất · không tính tiền bằng số thực · làm tròn một lần bằng một hàm · chênh lệch làm tròn nhìn thấy được · bất biến kiểm ngay khi ghi · báo cáo cộng từ số đã ghi sổ · Excel / CSV không đoán định dạng. R-MONEY-1…6 giữ bản gốc ở open-ketoan (PHASE-030 · 18).
  - Danh sách việc ở lõi (tổng danh sách `numeric`, máy kiểm tĩnh, bất biến khi ghi chứng từ) và câu hỏi ADR-0009 ghi trong tệp.
  - §3b (chủ yêu cầu): lỗi bất biến phải **truy được** — `details` có `rule`, chứng từ (`docRef`, `docNo`, `link`), dòng, trường, `expected` / `actual` / `diff` dạng chuỗi chính xác, `remedy` theo `bizcity_remedy@1`, `requestId`; báo từng dòng; câu báo nêu số chứng từ + số tiền; lỗi phát hiện sau vào danh sách việc cần sửa + Hoạt động của chứng từ.

### Sửa (R-MONEY-12 — danh sách không qua float8; lane T)
- 2026-11-29 — <!-- [2026-11-29 10:13 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-12 — danh sách đọc số và tổng không qua float8 -->
  - **Lỗi:** `listEngine` đọc cột money / number / qty bằng `::float8` và đổi tổng (`sum`, vốn cộng bằng numeric) sang `::float8`. Tổng hoặc giá trị vượt ~15 chữ số có nghĩa bị **làm tròn âm thầm** (vd tổng `99999999999999.99` ra `…98`); con trỏ phân trang so trên số đã đổi.
  - **Sửa:** đọc `::numeric::text` rồi đổi qua `decimalFromDb` (vượt ⇒ `CONFLICT` có tên cột, không trả số sai); tổng cũng vậy. Số được đổi **trước** khi che, nên cột số bị che vẫn ra rỗng (không lộ chữ số). Con trỏ mang chuỗi numeric chính xác.
  - **Lỗi ẩn đi kèm, đã sửa:** tên cột đầu ra trùng tên cột bảng làm `ORDER BY` của PostgreSQL khớp cột đầu ra trước cột bảng; trước đây đúng nhờ đầu ra là float8, đổi kiểu đầu ra sẽ sắp theo chữ và sót dòng khi phân trang. Nay đầu ra đặt tên `__c_<field>`.
  - **Kiểm:** `decimal.test.mjs` +1 ca (tổng vượt độ chính xác, che số, phân trang theo cột số). Phá phần tổng ⇒ hỏng; phá phần đổi-trước-khi-che ⇒ hỏng; để tên đầu ra trùng ⇒ test con trỏ keyset hỏng.

### Sửa (R-MONEY — số thập phân không còn sai âm thầm; lane T)
- 2026-11-29 — <!-- [2026-11-29 09:54 PM Johnny Chu - Chu Hoàng Anh] R-MONEY — kiểm số thập phân vào / ra; ADR-0009 đề xuất -->
  - **Lỗi (đo được):** trường `field.money` / `field.number` của `defineEntity` dùng `z.coerce.number()`, nên nhận âm thầm: ô trống / `null` ⇒ **0** (ô tiền bỏ trống khi nhập tệp thành 0 đồng), `true` ⇒ 1, `"0x10"` ⇒ 16, `"1e3"` ⇒ 1000, `"12.345"` (CSDL tự làm tròn thành 12.35), `"99999999999999.99"` ⇒ …98 (mất xu), `"Infinity"` (lọt kiểm, CSDL báo lỗi 500).
  - **Sửa, giữ hợp đồng JSON là number:** hàm mới `checkDecimal` / `decimalFromDb` ở `@bizcity/contracts` (`decimal.ts`) + tệp vector chung `vectors/decimal.vectors.json` (TS / PHP / SQL). Đầu vào chỉ nhận number hữu hạn hoặc chuỗi thập phân thuần, tối đa `scale` chữ số lẻ (tiền mặc định 2, khai được bằng `scale` trên trường) và 15 chữ số có nghĩa. Ô trống của số tuỳ chọn / có mặc định = không nhập (lấy mặc định), không phải 0. Đọc cột numeric vượt độ chính xác của số JSON ⇒ lỗi, không trả số sai.
  - **Thay đổi hành vi:** đầu vào trước đây bị nhận sai âm thầm nay bị từ chối (lỗi kiểm, có tên trường; nhập tệp báo theo dòng). Đầu vào hợp lệ không đổi.
  - **Kiểm:** `decimal.test.mjs` 4 / 4 (vector 25 + 6 ca; thêm / sửa / nhập / đọc trên Postgres thật); gỡ phần kiểm trong bản build ⇒ 3 / 4 hỏng.
  - **Còn:** tổng danh sách (`sum(…)::float8` ở `listEngine`); chọn number hay chuỗi trên dây ⇒ [ADR-0009](docs/adr/ADR-0009-so-thap-phan-tren-day.md), chờ chủ.

### Tài liệu (BRAND — repo đổi tên open-core → open-silk; lane T)
- 2026-11-29 — <!-- [2026-11-29 09:38 PM Johnny Chu - Chu Hoàng Anh] BRAND — chủ duyệt đổi tên repo open-core → open-silk; giữ mã định danh app "open-core" và tên gói @bizcity/* -->
  - Repo GitHub đổi tên `hoanganh8389/open-core` → **`hoanganh8389/open-silk`** (chủ duyệt). Tên cũ GitHub tự chuyển hướng: trang repo, `git clone`, và link tải bản phát hành (`…/open-core/releases/download/v0.7.0/…` ⇒ 301 tới tên mới, đã kiểm).
  - **Bổ sung phần #96 (lane I) chưa đổi**; README / BRAND / ECOSYSTEM / FOUNDATION lấy theo #96. Sửa theo tên mới: link cài trong README, `repository.url` của sáu gói, `REPO` trong `tools/dong-goi.mjs` và `tools/doi-nguon/ketoan-0.7.mjs` (+ test), `repo` trong `bizcity.app.json`, tiêu đề bản phát hành trong `release.yml`, tài liệu cửa trước, BRAND §1.
  - **Giữ nguyên:** mã định danh app `"id": "open-core"`, khoá `open-core` trong bảng điểm, `requires: { "open-core": … }`, tên gói `@bizcity/*`; link lịch sử trong LANES / CLAIMS / CHANGELOG cũ (đã tự chuyển hướng).
  - **App đang cài lõi** (open-cake, open-ketoan): link `.tgz` cũ vẫn chạy nhờ chuyển hướng; đổi sang tên mới khi nâng bản lõi kế tiếp.

### Sửa (HOTFIX-SEC — chặn CSV injection khi xuất danh sách; lane T)
- 2026-11-29 — <!-- [2026-11-29 09:18 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-SEC — chặn CSV injection (OWASP) -->
  - **Lỗi:** `listEngine.export` (mọi action xuất danh sách, kể cả `core.document.export` và `<key>.export` sinh từ `defineEntity`) ghi nguyên ô văn bản vào CSV. Ô do người dùng nhập bắt đầu bằng `=` `+` `-` `@` sẽ chạy như công thức khi mở bằng Excel / LibreOffice / Google Sheets (OWASP "CSV Injection").
  - **Sửa:** hàm `csvCell` (xuất ở `core/list.ts`): ô **văn bản** mở đầu `=` `+` `-` `@` tab CR được thêm dấu `'` phía trước; số và boolean giữ nguyên (số âm vẫn là số). Cả nhãn cột cũng qua hàm này. JSON / NDJSON không đổi.
  - **Kiểm:** `list-action.test.mjs` thêm ca chèn công thức (15 giá trị).

### Thêm (S004-W1-10/11 — làn chạy thật open-ketoan, danh sách tệp trỏ nền riêng)
- 2026-11-29 — <!-- [2026-11-29 08:14 PM Johnny Chu - Chu Hoàng Anh] S004-W1-12 — G-10, G-11 --> **`KETOAN_PERMISSIONS`** (`@bizcity/platform/ketoan-legacy/index`): 18 quyền như `PERMISSIONS` 0.1 của open-ketoan; codemod đổi import `PERMISSIONS` của app sang đây (vé iframe giữ `catalog:read`). Ma trận: `DATA_DIR` riêng mỗi lần chạy (nhật ký JSONL lần trước làm đơn vị "mới" có dữ liệu cũ).
- 2026-11-29 — <!-- [2026-11-29 07:12 PM Johnny Chu - Chu Hoàng Anh] S004-W1-10 --> `tools/ma-tran-app.mjs`: mặc định `--ketoan-ref origin/main`; **`--chay-that` cho open-ketoan** (`KETOAN_TEST_DATABASE_URL`): vitest `apps/api` trên CSDL test mới, một lần trên nền riêng (mốc — dùng lại bản ghi cùng bản app, `--chay-lai-moc` để chạy lại) và một lần trên lõi sau codemod; so **tệp hỏng MỚI**; `--vitest-loc <tệp…>` chạy riêng vài tệp; bản ghi `open-ketoan-vitest-{nen,loi}.log`; bản tạm bị bộ test làm hỏng ⇒ báo và chép lại `apps/api` từ git. Lần đo đầu: 9 tệp hỏng mới (PHASE-004 · 40 §4, G-10 / G-11).
- 2026-11-29 — <!-- [2026-11-29 04:40 PM Johnny Chu - Chu Hoàng Anh] S004-W1-11 --> PHASE-004 · 10 §8: 53 tệp mã / cấu hình + 21 tài liệu quy trình của open-ketoan trỏ thẳng nền riêng (việc của open-ketoan khi xoá nền riêng).

### Thêm (S005-ML-2 — chạy vòng đời module)
- 2026-11-29 — <!-- [2026-11-29 03:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-2 — vòng đời --> `core/module-lifecycle.ts`: **`registerModules`**, **`installModules`** (thứ tự theo phụ thuộc; migration riêng qua `runModuleMigrations` có sẵn — schema `mod_<khoá>`, vai trò `mod_<khoá>_owner` / `_rw`, bảng thiếu `tenant_id` / RLS / FORCE / chính sách ⇒ quay lui, sổ `<khoá>/<tệp>` <!-- [2026-11-29 04:22 PM Johnny Chu - Chu Hoàng Anh] S005-ML-2 (G-3) -->; `module_registry` + `history` chỉ thêm; `onInstall` lần đầu, `onUpgrade { from, to }` khi đổi bản, cài lại cùng bản không gọi lại; **không ghi băm giả** — bắt buộc `dir` hoặc `hashOf`), **`setModuleEnabled`** (bật cần module phụ thuộc đang bật; tắt bị chặn khi module đang bật khác cần — nêu tên; `onEnable` / `onDisable`), **`moduleHealth`** (giới hạn thời gian), action **`core.module.list`** (`GET /api/v1/modules`, `conformance:read`) / **`core.module.enable` / `disable`** (`settings:write`, có lý do). `core/module-plan.ts`: semver + `planModules` + `dependentsOf` dời từ module-sdk xuống lõi (module-sdk xuất lại). 6 ca trên Postgres.

### Sửa (HOTFIX-DOC — liên kết gãy do đổi tên thương hiệu ở #81; lane T)
- 2026-11-29 — <!-- [2026-11-29 09:05 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-DOC — trả đường dẫn …-OPEN-CORE trong liên kết -->
  - **Lỗi:** lệnh đổi "OPEN-CORE" → "OPEN SILK" ở #81 đổi luôn tên **thư mục** trong liên kết (`PHASE-001-OPEN-KETOAN-TREN-OPEN-CORE`, `NC-003-TACH-OPEN-CORE`) ⇒ 6 liên kết gãy ở README, AGENTS, ARCHITECTURE, ECOSYSTEM, PROGRESS, mục lục phase.
  - **Sửa:** trả đúng đường dẫn; chạy bộ kiểm liên kết tương đối trên mọi `.md`: không còn link chết do lần đổi tên. Còn 3 link chết có từ trước trong README của gói (`packages/contracts`, `packages/platform`), chưa sửa ở đây.
  - **Phòng lại:** đổi chữ hàng loạt không đụng đường dẫn; chạy bộ kiểm liên kết trước khi đẩy.

### Tài liệu (BRAND — token màu thương hiệu; lane T)
- 2026-11-29 — <!-- [2026-11-29 08:44 PM Johnny Chu - Chu Hoàng Anh] BRAND — thêm --brand / --brand-ink, giữ --primary xanh -->
  - Thêm `--brand: #E6040E`, `--brand-ink: #13171A` vào bản chép token `bizcity_ux@1` (`docs/ui/mockup-src/tokens.css`); giữ `--primary` xanh. Luật dùng ở BRAND §2.
  - Token gốc ở ui-kit của open-cake: chưa thêm (repo khác), ghi yêu cầu ở LANES.

### Tài liệu (BRAND — tên sản phẩm Open Silk; lane T)
- 2026-11-29 — <!-- [2026-11-29 08:14 PM Johnny Chu - Chu Hoàng Anh] BRAND — Open Silk: sợi chỉ đỏ của dữ liệu doanh nghiệp (docs/BRAND.md) -->
  - **Tên sản phẩm:** Open Silk — sợi chỉ đỏ của dữ liệu doanh nghiệp, by BizCity. Chuẩn tên gọi và câu chuyện ở [docs/BRAND.md](docs/BRAND.md).
  - **Đổi:** README (tiêu đề, mục "Vì sao tên là Open Silk"), AGENTS, ARCHITECTURE, ECOSYSTEM, FOUNDATION, KERNEL, PROGRESS, ROADMAP, mục lục phase; mô tả `package.json` của các gói; `name` hiển thị trong `bizcity.app.json`.
  - **Giữ, có chủ ý:** tên repo `open-core`, tên gói `@bizcity/*`, khoá `open-core` trong bảng điểm và công cụ, `id` trong `bizcity.app.json`, dấu thời gian trong chú thích, nhật ký và tài liệu phase đã ghi. BizCity là tên công ty.
  - **Logo** <!-- [2026-11-29 08:27 PM Johnny Chu - Chu Hoàng Anh] BRAND — chủ duyệt logo opensilk (chữ đen, chấm đỏ trên chữ i, sợi chỉ đỏ đi qua chữ o); màu đo từ ảnh gốc -->: `docs/brand/opensilk-logo.png` (chủ duyệt), hiện ở đầu README. Màu đo từ ảnh: đỏ sợi chỉ `#E6040E`, mực `#13171A`, nền trắng; luật dùng ở BRAND §2.
  - **Chưa làm (chủ quyết):** nhãn hiệu Open Silk trong `TRADEMARK.md`, logo SVG + nền tối, màu vào token `bizcity_ux@1`, đổi tên repo / gói, mockup + ảnh chụp.

### Thêm (S005-F4-2 — che trường nhạy cảm của phần mở rộng; lane T)
- 2026-11-29 — <!-- [2026-11-29 08:01 PM Johnny Chu - Chu Hoàng Anh] S005-F4-2 — che trường sensitive của phần mở rộng (TP-17) -->
  - Trường mở rộng (`extendEntity` / `registerField`, `storage: 'meta' | 'extension'`) nhận `sensitive` như trường của chủ. `true` ⇒ quyền ghi của phần mở rộng (`permissions.write` truyền cho `extensionActions`); hoặc nêu tên quyền xem. Quyền chưa đăng ký bị chặn lúc nạp.
  - `<app>.<thực-thể>-ext.get` che giá trị cho người thiếu quyền (giữ `source`); `.set` ghi trường mình không thấy ⇒ `FORBIDDEN`. Metadata phần mở rộng đánh dấu `sensitive`.
  - **Chứng từ:** đầu phiếu ở lõi chỉ có cột cố định (số, ngày, tiêu đề, mã đối tác, trạng thái, tổng tiền), không có trường tự do ⇒ không có chỗ gắn `sensitive` ở lõi. Trường nhạy cảm của dòng chứng từ nằm ở bảng của app, app che bằng `sensitive` khi khai thực thể của mình.
  - **Kiểm:** `entity-ext-sensitive.test.mjs` 2 / 2; gỡ che ở `.get` ⇒ test hỏng.

### Thêm (S005-F4-1 — che trường nhạy cảm; lane T)
- 2026-11-29 — <!-- [2026-11-29 06:54 PM Johnny Chu - Chu Hoàng Anh] S005-F4-1 — che trường sensitive (TP-17) -->
  - **`field.<kiểu>(…, { sensitive })`:** `true` ⇒ chỉ người có quyền GHI của thực thể thấy nguyên giá trị; hoặc nêu tên quyền xem (vd `'reports:read'`). Khai sai (thực thể chỉ đọc mà `true`, quyền chưa đăng ký) bị chặn lúc nạp.
  - **Che ở mọi đường ra:** danh sách và xuất (cơ chế cột có sẵn, kèm `meta.masked`), `<key>.get`, kết quả `create` / `update`. Giá trị che dạng `09…567`; trường trống cũng che (`***`) để không lộ có / không.
  - **Nhật ký sửa:** ai đọc được hoạt động cũng thấy, nên chỉ ghi "trường này đã đổi" (`•••`), không ghi trước / sau.
  - **Ghi:** không thêm / sửa / nhập được trường mình không thấy ⇒ `FORBIDDEN` (tránh gửi lại giá trị đã che đè mất dữ liệu thật).
  - **Metadata:** `core.meta.entities` đánh dấu `sensitive` để giao diện biết.
  - **Kiểm:** `entity-sensitive.test.mjs` 4 / 4; gỡ che ở `get` ⇒ test hỏng. Bảng điểm DX TP-17: D1 ⇒ D2.
  - **Chưa có:** che ở trường phần mở rộng (`meta` / `extension`), và ở chứng từ.

### Thêm (S005-F7-3 — quy tắc thông báo, kênh ngoài, chuông; lane T)
- 2026-11-29 — <!-- [2026-11-29 06:36 PM Johnny Chu - Chu Hoàng Anh] S005-F7-3 — defineNotificationRule + kênh ngoài + chuông, migration 0011 -->
  - **`defineNotificationRule`** (`@bizcity/platform/core/notify-rules`, xuất ở `@bizcity/module-sdk`): module khai `on` · `to` · `title` · `link` · `channels`, không viết mã gửi. Một quy tắc ⇒ một subscriber outbox mỗi kênh (`<quy tắc>.<kênh>`), nên mỗi kênh thử lại / dead riêng. Khai báo sai bị chặn lúc nạp.
  - **Người nhận:** một người; mọi người có một quyền; hoặc hàm trả `users.id` từ sự kiện. Chỉ người dùng đang hoạt động. Gửi theo quyền tính quyền như lúc đăng nhập (vai trò chính ∪ vai trò bổ sung còn hiệu lực), tối đa 200 người.
  - **Chuông (`in_app`):** gửi theo quyền ⇒ một dòng theo quyền; gửi theo người ⇒ một dòng mỗi người. Giao lại sự kiện không thêm dòng. Chuông luôn bật.
  - **Kênh ngoài (`email` / `zalo` / `webhook`):** qua sổ bộ gửi `registerNotificationChannel`; lõi không giữ khoá nhà cung cấp. Chưa cấu hình ở đơn vị ⇒ `skipped`; người tắt nhận ⇒ `skipped`. Mỗi (quy tắc, sự kiện, người, kênh) một dòng `notification_deliveries`; khoá chống trùng chuyển cho bộ gửi để khi thử lại nhà cung cấp không gửi hai lần.
  - **Migration lõi 0011:** `notification_deliveries`, `notification_prefs` (RLS). Kế toán: "chờ".
  - **Action:** `core.notify.mine` (chuông của người gọi), `core.notify.read`, `core.notify.prefs`, `core.notify.prefs-set` (bật / tắt một kênh, mọi quy tắc hoặc một quy tắc). Khoá API ⇒ `FORBIDDEN`.
  - **web-shell `NotificationBell`:** số chưa đọc trên nút, danh sách, mở đường dẫn, đọc tất cả, trạng thái rỗng.
  - **Kiểm:** `notify-rules.test.mjs` 4 / 4, `web-shell.test.mjs` 11 / 11. Gỡ chốt chống trùng trong bản build ⇒ test hỏng. Bảng điểm DX TP-27: D1 ⇒ D2.
  - **Còn:** bộ gửi email / Zalo thật (app cấp); `traceparent` trên dòng gửi.

### Sửa (HOTFIX-DOC — gỡ đoạn chép thừa trong tài liệu của #66; lane T)
- 2026-11-29 — <!-- [2026-11-29 04:47 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-DOC — gỡ đoạn chép thừa do "$`" trong chuỗi thay thế -->
  - **Lỗi:** commit bde6921 (#66) sửa tài liệu bằng `String.replace` với chuỗi thay thế chứa `{25}$` + dấu huyền; với `replace`, cặp "$`" nghĩa là "chèn toàn bộ phần đứng trước chỗ khớp". Kết quả trên `main`: LANES.md lặp nguyên §1–§6 (~13 700 ký tự); `docs/adr/README.md`, tài liệu 36 và CHANGELOG có đầu tệp chép vào giữa câu.
  - **Sửa:** dựng lại đúng đoạn chép từ bản trước lỗi (5430162) và mô phỏng các lần thay của bde6921, chỉ gỡ khi văn bản khớp từng ký tự; rà mọi tệp `.md` trên `main`: tiêu đề đầu tệp không còn xuất hiện lần hai.
  - **Phòng lại:** script sửa tài liệu của lane T dùng `split(a).join(b)` (không diễn giải `$`), không dùng `replace` với chuỗi thay thế.

### Thêm (S005-CC-3 — Common Catalog: cây đơn vị, kho, đối tác; lane T)
- 2026-11-29 — <!-- [2026-11-29 03:53 PM Johnny Chu - Chu Hoàng Anh] S005-CC-3 — cây đơn vị, kho, đối tác (khoá uid + mã có phiên bản, MD-4, ADR-P2 §8) -->
  - **Trục khoá bằng mã** (ADR-P2 §1): bảng dùng `uid` (ULID) làm khoá, ID vật lý không lên dây. Mã có phiên bản ở nguồn nền mới `catalog-core` (`cc_code_history`), luôn chạy cùng mọi module con; đổi mã bằng `<key>.recode`, xem lịch sử bằng `<key>.codes`; mã đã cấp không cấp lại.
  - **Module con `organization`** (`catalog.org-unit`, bảng `cc_org_units`): pháp nhân là gốc; chi nhánh, phòng ban cần cha không "nhỏ" hơn mình; cây không vòng; không lưu trữ khi còn đơn vị con hoặc kho đang dùng.
  - **Module con `warehouse`** (`cc_warehouses`), cần `organization`: kho thuộc một chi nhánh có thật (MD-4); kho con một tầng, cùng chi nhánh với kho cha; tối đa một kho mặc định mỗi chi nhánh.
  - **Module con `partner`** (`cc_partners`): khách / nhà cung cấp / cả hai; mã duy nhất; mã số thuế trùng được phép, `catalog.partner.same-tax` chỉ báo — không tự gộp (ADR-P2 §8).
  - <!-- [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 --> **Theo ADR-0008:** mã giữ nguyên chữ (spine `partner_code`); chi nhánh và kho theo `branch_code` (chữ HOA, ≤ 20); lịch sử mã theo ngày; `uid` ULID ký tự đầu 0–7, chỉ nội bộ; mã chỉ khác hoa / thường thì báo `case_twins`; `<key>.resolve({code, as_of})` cho đơn vị, kho, đối tác trả đúng một bản ghi (kể cả mã đã đổi) + `ref: {code, as_of}` không mang `uid` + chủ dữ liệu (D5).
  - Test `don-vi-kho-doi-tac.test.mjs` 5 ca chạy thật.

### Thêm (S005-CC-2 — Common Catalog: mặt hàng + ĐVT quy đổi; lane T)
- 2026-11-29 — <!-- [2026-11-29 03:44 PM Johnny Chu - Chu Hoàng Anh] S005-CC-2 — module con mặt hàng + ĐVT quy đổi (MD-1…MD-3, MD-5) -->
  - **Module con `item`** (`cc_items`, `cc_item_codes` lịch sử mã), bảy trường lõi `item_id · code · name · category · uom · brand · status`:
    - MD-1: `item_id` = `newId('item')` (ULID), không xoá; `draft → active → retired`, ngừng là cuối; biến thể là `item_id` riêng, một tầng; không ngừng mặt hàng gốc khi còn biến thể đang dùng;
    - MD-2: `catalog.item.recode` đóng khoảng hiệu lực mã cũ, mở mã mới; mã từng thuộc mặt hàng khác không cấp lại; `catalog.item.codes` xem lịch sử;
    - phân loại / thương hiệu đúng loại (thương hiệu = phân loại `brand`).
  - **Module con `uom`** (`cc_item_units`, khuôn `product_units` của kế toán), cần `item`:
    - MD-3: ĐVT gốc tỷ lệ 1 ở mặt hàng; ĐVT quy đổi tỷ lệ > 0 và ≠ 1, khác tên ĐVT gốc; đổi tỷ lệ = phiên bản mới + sự kiện; tối đa một mặc định; ngừng không xoá; không đổi ĐVT gốc khi đã có quy đổi;
    - `catalog.uom.of` trả dòng gốc tỷ lệ 1 trước rồi ĐVT quy đổi — cùng khuôn feed kế toán.
  - **MD-5 trong gói:** `registerCatalogReference` — phân loại đang được mặt hàng (chưa ngừng) dùng thì không lưu trữ.
  - <!-- [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 --> **Theo ADR-0008:** mã mặt hàng giữ nguyên chữ, khuôn spine `^[A-Za-z0-9_./-]{1,64}$`; lịch sử mã có `kind` (sku · barcode · alias · external:*) và hiệu lực theo ngày như `item_codes` của kế toán; `catalog.item.code-add` / `code-close` cho mã phụ; (kind, mã) không cấp lại cho mặt hàng khác kể cả khi đã thôi dùng (D4); `catalog.item.resolve` tra (kind, mã, ngày) ra đúng một mặt hàng, trạng thái `current · superseded · not_yet · not_found`, `ref` dạng ItemRef và chủ dữ liệu (D5); ĐVT theo spine (không khoảng trắng, ≤ 20); ULID ký tự đầu 0–7.
  - Test `item-uom.test.mjs` 6 ca chạy thật.

### Thêm (S005-CC-1 — gói @bizcity/catalog, Common Catalog Modules; lane T)
- 2026-11-29 — <!-- [2026-11-29 03:35 PM Johnny Chu - Chu Hoàng Anh] S005-CC-1 — gói @bizcity/catalog + khung module con + module con Phân loại -->
  - **Gói tuỳ chọn mới `@bizcity/catalog`** (ADR-0002): danh mục trung lập ngành cho app chạy độc lập. open-ketoan không cài.
  - **Một module `catalog` gồm module con.** Mỗi module con có nguồn migration riêng `catalog-<tên>` (dải 09xx) và khoá bật / tắt theo đơn vị `catalog-<tên>`.
    - `catalogModule({ instance, parts })`: chọn module con, kiểm phụ thuộc, trả `ModuleDef` (module-sdk) + nguồn migration;
    - `catalogGate`: module con được chọn và đang bật; khi ghi thì ghi nhận chủ `local` nếu trục chưa có chủ, rồi `assertWritable` (bản chiếu / chủ khác ⇒ `CONFLICT AXIS_READ_ONLY`).
  - **Module con `category`** (bảng `cc_categories`): nhóm, nhãn, ngành, thương hiệu.
    - Đọc do `defineEntity` lớp `master` sinh; ghi `catalog.category.create / update / archive` viết một lần ở gói.
    - Luật: mã duy nhất theo loại, cha cùng loại và đang dùng, cây không vòng, không lưu trữ khi còn con đang dùng, khôi phục cần cha đang dùng.
    - Mỗi lần ghi: validator của Domain Extension, sự kiện `catalog.category.changed`, dòng Hoạt động, tăng phiên bản. Màn mặc định `defineScreen`.
  - Test `packages/catalog/test/catalog.test.mjs` 4 ca chạy thật; `pnpm test` 152 / 152.
  - Còn: action đọc sinh tự động chưa qua cổng module con; module con `uom`, `item` (CC-2).
  - <!-- [2026-11-29 04:19 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 --> Theo ADR-0008 Q-ID-1: mã phân loại giữ nguyên chữ người dùng nhập, khớp chính xác; mã chỉ khác hoa / thường thì báo ở `case_twins`, không chặn. Gói lên 0.7.0 cùng lõi (R-CORE-1).
### Đổi (ADR-0008 — định danh ổn định; lane T)
- 2026-11-29 — <!-- [2026-11-29 04:08 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — chủ chốt định danh ổn định -->
  - **ADR-0008 chấp nhận:** mặt hàng / khách / chứng từ dùng ULID, một thuật toán ở open-core; đối tác / chi nhánh / kho / đơn vị lên dây bằng mã + ngày hiệu lực; `uid` chỉ nội bộ; mã không cấp lại; truy nguồn gốc qua lịch sử mã, `entity_links`, chụp lại trên chứng từ.
  - **`@bizcity/contracts`:** `ULID_RE` là khuôn chung duy nhất, siết thành `^[0-7][0-9A-HJKMNP-TV-Z]{25}$` (trước nhận ký tự đầu 8–Z, tràn 48 bit); `ulidTime`, `ulidSchema` (spine), `itemId` của chứng từ dùng chung khuôn này.
  - **Sửa lỗi (D5 truy nguồn gốc):** `entityLinks.resolveLocal` / `resolveRemote` không có `at` nay so bằng `now()` của CSDL thay vì đồng hồ tiến trình Node; trước đó đồng hồ Node chậm hơn Postgres vài ms làm tra "hiện tại" ra ánh xạ cũ (bắt được khi chạy cả bộ `pnpm test`).
  - **Vector chung** `packages/contracts/vectors/ulid.vectors.json` (`bizcity_ulid_vectors@1`, phát hành cùng gói): 6 ca, 8 chuỗi sai, 3 đầu vào lỗi. Test `ulid-vectors.test.mjs` 3 ca.

### Tài liệu (PHASE-005 · 36 — định danh ổn định qua nhiều nền tảng; lane T)
- 2026-11-29 — <!-- [2026-11-29 04:03 PM Johnny Chu - Chu Hoàng Anh] PHASE-005 · 36 — phân tích định danh ổn định qua nhiều nền tảng -->
  - Đo năm bộ sinh ULID (open-core ×2, open-cake, open-kiot PHP, open-ketoan SQL), UUID v7 của sự kiện và `bigint` tự tăng; đối chiếu spine 1.2 và lược đồ kế toán.
  - Kết luận: dữ liệu ULID đã cấp hợp lệ, không viết lại; cần một thuật toán + một bộ vector cho TS / PHP / SQL; trục khoá bằng mã lên dây bằng `{code, as_of}`, `uid` chỉ nội bộ.
  - Liệt kê bảy chỗ lệch khuôn mã ở Common Catalog (C1…C7) để sửa trước khi merge #58 / #60 / #63; câu chờ chủ Q-ID-1…6.
### Đổi (S006-C2-2 / C1-2 / I7-1 — đệm phiên dùng defineCache, đơn vị tường minh, khối Cache trên Bàn soi; lane I)
- 2026-11-29 — <!-- [2026-11-29 04:22 PM Johnny Chu - Chu Hoàng Anh] S006-C2-2 / S006-I7-1 --> `core/security/session-state.ts`: bỏ `Map` tự viết, dùng `defineCache` `core.auth.session-state` (hạn 15 s); người dùng không tồn tại vẫn không đệm; `sessionStillValid` / `checkSession` / `bumpSession` / `forgetSession` giữ chữ ký. Test mới `session-state.test.mjs` 4 / 4.
- `@bizcity/platform/cache`: `scope: 'tenant'` nhận `{ tenantId }` tường minh (action truyền `ctx.tenant.id`); khác đơn vị của ngữ cảnh ⇒ `CacheScopeError`.
- Bàn soi: mỗi lần đọc `defineCache` trong yêu cầu vào trace (khoá chỉ ở dạng băm 8 hex); action mới `core.inspect.caches` (`GET /api/v1/system/inspect/caches`, `devtools:read`) trả số đếm theo vùng tên. Test `inspect-cache.test.mjs` 4 / 4.

### Sửa (HOTFIX-TEST — CSDL thử tách theo worktree, hết lỗi "tệp hỏng lúc nạp" chập chờn)
- 2026-11-29 — <!-- [2026-11-29 04:34 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST --> `packages/platform/test/_csdl.mjs`: tên CSDL thử có hậu tố 6 hex của đường dẫn gốc repo (`HAU_TO`, `tenCsdl(name)`; `TEST_DB_SUFFIX` ghi đè). Trước đây tên cố định (`oc_t_entity` …): hai lane chạy `pnpm test` cùng lúc trên một máy Postgres thử thì `DROP DATABASE … WITH (FORCE)` của lane này cắt kết nối của lane kia ⇒ một tệp test hỏng ở mức tệp, chạy lại thì đạt. `dien-tap-buoc.test.mjs` đổi theo (CSDL nguồn + nhãn diễn tập có hậu tố). Kiểm phân biệt: hai bản `entity.test.mjs` chạy song song cùng hậu tố ⇒ một bản hỏng 3 / 3 lần; khác hậu tố ⇒ cả hai đạt 3 / 3 lần.

### Thêm (TAM-NHIN — README mới, lộ trình, tiến độ, phương án kỹ thuật của nhân, hệ sinh thái; lane I — chỉ tài liệu)
- 2026-11-29 — <!-- [2026-11-29 04:45 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN --> **README** viết lại phần đầu: "Business Application Kernel for the AI Era", sứ mệnh, điểm khác biệt (ba trụ cột dữ liệu chạy xuyên suốt, nói bằng ví dụ), ví dụ mã thật từ module mẫu, sơ đồ năm lớp + sợi chỉ, bảng hệ sinh thái, sáu thước đo; khối "Cài" theo 0.7.0.
- **`docs/ROADMAP.md`**: sáu thước đo kèm số hôm nay (chưa đo thì ghi chưa đo), bảy cột mốc M1…M7 gắn vào phase / lane có sẵn (đề xuất thứ tự).
- **`docs/PROGRESS.md`**: tiến độ theo lớp L1–L5 + sợi chỉ, theo phase, theo lane; mỗi dòng có tệp / test / PR; chỗ scoreboard ERP đang lệch.
- **`docs/KERNEL.md`**: mười nguyên tắc của nhân gắn vào R-CORE / R-PLAT, bề mặt của nhân, mục lục 44 chuẩn, chính sách ổn định.
- **`docs/ECOSYSTEM.md`**: repo nền, app chạy trên nhân kèm bản lõi đo được, app nối qua hợp đồng, app trong kế hoạch.
- PHASE-006 · 20 §7 + ADR-0007: đối chiếu `defineCache` với chuẩn `bizcity_cache@1` (còn lệch — S006-C1-3).

### Đổi (S006-C1-3 — `defineCache` khớp chuẩn `bizcity_cache@1`, lane I)
- 2026-11-29 — <!-- [2026-11-29 05:07 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 --> **`@bizcity/platform/cache`**:
  - **R-CACHE-3:** hạn mặc định 5 phút; khai `ttlMs` quá 300 000 ⇒ ném lúc khai. `core.authz.extra-roles` (theo `authz_version` + ngày) nay cũng hết hạn sau 5 phút — đọc lại sớm hơn, không bao giờ cũ hơn.
  - **R-STD-CACHE-4:** `invalidatedBy` bắt buộc (cái gì làm đệm cũ), hiện ở `listCaches()`. **Phá vỡ với mã gọi `defineCache` không khai trường này** — trong lõi đã sửa đủ ba chỗ.
  - **R-STD-CACHE-1:** thêm `wrap`, `del`; `get` không hàm nạp = chỉ đọc đệm.
  - **SC-CACHE-P2:** biến môi trường `CACHE=off` ⇒ mọi lần đọc đi thẳng nguồn, không đọc / ghi đệm, số đo ghi `bypass`. `CACHE=off pnpm test`: 184 đạt + 15 bỏ qua (ca kiểm chính cơ chế đệm), 0 hỏng.

### Thêm (S006-I4-1 — `core.inspect.links`, lane I)
- 2026-11-29 — <!-- [2026-11-29 06:57 PM Johnny Chu - Chu Hoàng Anh] S006-I4-1 --> **`@bizcity/platform` Bàn soi:** action `core.inspect.links` (`GET /api/v1/system/inspect/traces/:traceId/links`, MCP, `devtools:read`): từ một trace ra các sự kiện đã đẩy (loại, subject, từng người nhận: trạng thái, số lần, lỗi cuối cắt 200 ký tự) và bằng chứng (`audit_logs`: action, đối tượng, kết quả). Chỉ đọc, lọc theo đơn vị người gọi, không trả nội dung sự kiện / trước-sau; Bàn soi tắt ⇒ `NOT_READY`. `INSPECTOR_ACTIONS` có bốn action.

### Thêm (S006-I3-2 — `core.inspect.pack`, lane I)
- 2026-11-29 — <!-- [2026-11-29 08:09 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 --> **`@bizcity/platform` Bàn soi:** action `core.inspect.pack` (`GET /api/v1/system/inspect/traces/:traceId/pack`, MCP, `devtools:read`) xuất gói truy vết `bizcity_trace_pack@1` (bizcity-platform, `0.1.0-draft`): lõi + module + migration cuối, cây span (thuộc tính qua danh sách cho phép), SQL đã chuẩn hoá, mã lỗi kèm cách sửa, sự kiện (không nội dung). Trần 512 KB (cắt span sâu trước); gói tự quét số điện thoại / email / token / đường dẫn tuyệt đối, trúng ⇒ không xuất; mỗi lần xuất ghi một dòng `audit_logs`.

### Thêm (S006-I2-3 — khối action trên Bàn soi, lane I)
- 2026-11-29 — <!-- [2026-11-29 08:38 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 --> **`@bizcity/platform` Bàn soi:** `core.inspect.trace` trả thêm `actions`: mỗi action trong yêu cầu một khối (effect, dry-run, kết quả, mã lỗi, đã qua cửa quyền / bị từ chối / chưa đăng nhập, chống gửi trùng new / replayed, action cha, SQL + đệm + bước thuộc riêng action). Chỉ đọc thuộc tính span đã có.

### Thêm (FOOTER-1 — thông tin phiên bản cho chân trang, lane I)
- 2026-11-29 — <!-- [2026-11-29 08:48 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 --> **`@bizcity/platform/core/about`:** action công khai `core.meta.about` (`GET /api/v1/meta/about`, MCP) trả tên + phiên bản app (`bizcity.app.json`), phiên bản **Open Silk** thật đang chạy (gói lõi, không phải gốc app), phiên bản chuẩn, commit rút gọn — nguồn duy nhất cho chân trang mọi app. Mockup khung dashboard + chân trang `docs/ui/mockup-src/dashboard.html`, ảnh `d1…d5`, đề xuất R-UX-5 / R-UX-6.

### Thêm (FOOTER-1 — chân trang gọn, lane I)
- 2026-11-29 — <!-- [2026-11-29 08:58 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 --> **`@bizcity/web-shell/footer`:** `OpenSilkFooter` — một dòng "Open Silk phiên bản x", chữ nhỏ, góc dưới phải, số từ `core.meta.about`; chưa có số ⇒ để trống. Chủ chốt kiểu chân trang 2026-11-29; mockup bỏ bảng thông tin phiên bản (d2).

### Thêm (R-UX-14 — DashboardScreen, lane I)
- 2026-11-29 — <!-- [2026-11-29 09:14 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 --> **`@bizcity/web-shell/dashboard`:** `DashboardScreen` + `DashboardCardView` + `cardState()` theo mockup d1 / d3 chủ duyệt: app khai thẻ (`kpi` · `list` · `bars`), mỗi thẻ tự gọi action riêng, đủ bốn trạng thái (đang tải · rỗng · lỗi có "Cách sửa" + mã · không có quyền), một thẻ lỗi không làm hỏng thẻ khác, nút Nạp lại.

### Thêm (S006-I6-1 — Bàn soi chế độ lấy mẫu, lane I)
- 2026-11-29 — <!-- [2026-11-29 09:34 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 --> **`@bizcity/platform` Bàn soi:** `INSPECTOR=sampled` (được phép ở bản thật) + action ghi `core.inspect.sample` (`POST /api/v1/system/inspect/sample`): đặt cờ lấy mẫu ≤ 20 % yêu cầu trong 1 … 60 phút, hết hạn tự gỡ; chỉ qua cổng Vận hành (`DEVTOOLS_OPS=true`, chủ đơn vị, bản cài một đơn vị); mỗi lần bật / tắt một dòng bằng chứng. Khi có cờ: quyết theo `traceId`, giữ dấu vân + bảng + thời gian, **không câu SQL, không nơi gọi**. ADR-0006 §5.

### Đổi (đợt 1 gỡ rủi ro + tên repo `open-silk`, lane I)
- 2026-11-29 — <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] lane I — đợt 1 gỡ rủi ro (chủ đồng ý các đề xuất 2026-11-29) --> **`core.meta.about`:** người chưa đăng nhập chỉ nhận `{ openSilk }`; phiên bản app, chuẩn, mã commit chỉ trả cho người đã đăng nhập. **Gói truy vết TP-7:** chỉ quét giá trị chữ (số đo không còn bị chặn nhầm). **ADR-0006 §5.7:** không đặt cờ lấy mẫu trên bản thật trước khi có mốc chi phí; cờ theo từng tiến trình. **Tên repo:** `hoanganh8389/open-silk` (chủ chấp nhận); BRAND §1 tách tên repo với mã máy `open-core` (giữ), cấm tạo lại repo tên cũ; link trong README / ECOSYSTEM / FOUNDATION / `bizcity.app.json` đổi theo.

### Thêm (đợt 3 — CSS dashboard + chụp mã thật, lane I)
- 2026-11-29 — <!-- [2026-11-29 10:28 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 — đợt 3 --> **`@bizcity/web-shell/dashboard-css`:** `DASHBOARD_CSS` và `<DashboardStyles />` — kiểu cho `DashboardScreen` và `OpenSilkFooter` theo mockup đã duyệt, chỉ dùng token `bizcity_ux@1` (không mã hex), có cỡ điện thoại. Biểu đồ cột: nhãn nằm trong thẻ, thẻ cột rộng hai cột lưới trên màn rộng. Trang thử `packages/web-shell/test/chup/chup-dashboard.mjs` vẽ mã thật và chụp `docs/ui/mockup-shots/that-*.png`. S006-I6-2 chốt: không ngưỡng thời gian trong `pnpm test`.

## [0.7.0] — 2026-11-29
<!-- [2026-11-29 03:15 PM Johnny Chu - Chu Hoàng Anh] S004-W2-6 — phát hành 0.7.0: lõi tách khỏi kế toán (PHASE-004 W1–W2), module-sdk (S005-ML-1), khung khai báo của lane T (PHASE-005 F1–F3, F7-1), cơ chế danh mục (S004-DM-1…3). Lane R phát hành (LANES §1). -->

> **Lưu ý khi nâng từ 0.6.0**
> - **Gói mới:** `@bizcity/accounting-contracts` (nội dung kế toán, chuyển tiếp tới 0.8 — giao open-ketoan), `@bizcity/module-sdk` (rút từ open-ketoan), `@bizcity/web-shell` (React 18.3.1 làm peer, ADR-0005).
> - **Migration mới:** 0006 (bậc cài đặt mở), 0007 (`entity_links`, `data_authority`), 0008 (`entity_field_values`), 0009 (`entity_activities`), 0010 (`entity_tasks`) — đều thêm / nới, không đổi dữ liệu cũ. Trên CSDL open-ketoan: 0006 "không chạy", 0007–0010 "chờ" (`CORE_COVERED_BY_KETOAN`). Bộ đo bất biến W-1…W-8: các bảng mới phải rỗng sau nâng cấp.
> - **Phá vỡ với app dùng phần kế toán của lõi** (open-cake: **không cần sửa gì** — ma trận 0 lỗi kiểu mới, chạy thật 199 / 199):
>   - `Database` của lõi chỉ còn bảng lõi; bảng kế toán ⇒ `import '@bizcity/platform/ketoan-legacy/db-types'` (khu cách ly, bỏ ở 0.8).
>   - `@bizcity/contracts` không còn khuôn chứng từ / hoá đơn / mẫu in / giá vốn / mã đầu vào / quy tắc VN / căn cứ pháp lý ⇒ `@bizcity/accounting-contracts`; `CATALOG_HINTS`, `FINDINGS_LIBRARY` rỗng (trừ thư viện `LIB-*`) tới khi gói nội dung đăng ký (`registerFindingsData`).
>   - `BOOK_MODE` rời `env` (app dùng `extendEnv`); `APP_SCOPES` chỉ còn phạm vi chung (`registerAppScopes`); bậc cài đặt `accounting_unit` phải được app đăng ký (`registerSettingScopes`, có `alias`); khoá `okti_` không còn sẵn (`registerApiKeyResolver`); phạm vi vai theo chi nhánh / kho / nút cần nhà cấp cổng `MASTERDATA` (không có ⇒ không cấp phạm vi); kỳ khoá / bể chờ của cài đặt (`registerSettingImpactSource`); bảng bắt buộc của bản sao lưu (`registerBackupRequiredTables`).
> - **open-ketoan đổi nguồn:** chạy `tools/doi-nguon/ketoan-0.7.mjs`, alias `@ketoan/contracts` → tgz `bizcity-accounting-contracts-0.7.0.tgz`, `installKetoanLegacy()` ở tệp nạp (codemod tự thêm) — đăng ký đủ các móc trên bằng đúng SQL / hành vi cũ. Chi tiết: PHASE-004 · 10.
> - **Migration của app cũ gọi không tham số** <!-- [2026-11-29 04:05 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8/9 — G-1 -->: `registerMigrationDefaults({ sources, hooks })` — `runMigrations()`, `pendingMigrations()`, `requiredSchemaVersion()` không tham số dùng cấu hình đăng ký (không đăng ký ⇒ như cũ); `installKetoanLegacy()` đăng ký nguồn lõi + app và `ketoanLegacyHooks`. Hook mới `deferred` (hoãn: không chạy, không ghi sổ) — mục "chờ" trên CSDL open-ketoan dùng hook này, nên khi bỏ hoãn tệp lõi vẫn chạy được.
> - **Codemod đổi nguồn** <!-- [2026-11-29 04:05 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8/9 — G-2, G-7 -->: tệp nạp ở đủ 7 điểm vào của `apps/api` (`main`, `test/setup`, `test/global-setup`, `db/setup`, `db/migrate`, `db/seed`, `cli/module`); `--ban 0.7.0` trỏ `package.json` sang URL tgz của Release.
> - **Kiểm ranh giới chặn:** `pnpm test` chạy `kiem-ranh-gioi --strict` — mọi vi phạm phải thuộc danh sách chuyển tiếp (78 vi phạm, 9 mục, mốc xoá 0.8).

### Thêm (S005-F7-2 — việc có hạn, @nhắc ⇒ thông báo, Việc của tôi; lane T)
- 2026-11-29 — <!-- [2026-11-29 03:13 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — việc có hạn + @nhắc ⇒ thông báo + Việc của tôi, migration 0010 -->
  - **Migration lõi 0010 `entity_tasks`:** việc gắn với một bản ghi (`ref` = `<module>.<loại>:<id>`), người được giao, hạn, trạng thái `open / done / cancelled`; RLS. Kế toán: "chờ".
  - **Bốn action chung** (`@bizcity/platform/entity/collab`), dùng được cho mọi thực thể `defineEntity` và mọi chứng từ:
    - `core.task.create`: bản ghi phải có thật; quyền theo bản ghi (thực thể ⇒ quyền ghi chú, chứng từ ⇒ `documents:write`); người được giao phải là người dùng đang hoạt động của đơn vị; báo người được giao; ghi vào Hoạt động;
    - `core.task.complete`: xong hoặc huỷ, chỉ người được giao hoặc người giao, việc đã đóng ⇒ `CONFLICT`;
    - `core.task.mine`: "Việc của tôi", quá hạn lên đầu;
    - `core.task.of`: việc trên một bản ghi.
  - **@nhắc:** `@user:<id>` trong ghi chú của thực thể và của chứng từ ⇒ thông báo kèm đường dẫn bản ghi. Bỏ chính người viết, người lạ, người đã nghỉ; ghi chú trùng không gửi lại.
  - **web-shell:** dòng việc trong Hoạt động ("Việc: … — giao … · hạn …", "Việc xong: …"); màn `MyTasks` (nút Xong, đánh dấu quá hạn).
  - Test `collab.test.mjs` 4 ca, `web-shell.test.mjs` thêm 1 ca.
  - **Scoreboard DX:** TP-28 ⇒ D3; TP-27 giữ D1 (quy tắc + kênh ở F7-3). Lõi 67 % ⇒ 70 %.

### Thêm (S005-ML-1 — gói @bizcity/module-sdk, defineModule mở rộng)
- 2026-11-29 — <!-- [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — đến từ app: open-ketoan --> **Gói `@bizcity/module-sdk`** — **đến từ app: rút từ open-ketoan `packages/module-sdk` @ 0237a4d** (R-CORE-10 đường A; S004-W3-2): mặt tiền duy nhất cho tác giả module (defineAction / Subscriber / Hook, kiểu ctx, Errors, workflow, z, sql, tiền, docRef, kiểm màn / bí mật). **`defineModule` mở rộng** (PHASE-005 · 50): `requires.core` (khớp bản lõi đang chạy, lệch ⇒ không nạp), `requires.modules` (khoá + khoảng semver), `entities` / `screens` / `settings` / `permissions` (tiền tố khoá module), `migrations`, `lifecycle` (`onInstall`, `onUpgrade`, `onEnable`, `onDisable`, `health`). **`planModules`** (thứ tự cài theo phụ thuộc; thiếu / sai bản / vòng ⇒ lỗi), **`dependentsOf`**, semver tối giản không phụ thuộc mới. Bỏ `IngestResult` / `LedgerQuery*` khỏi mặt tiền (kiểu sổ kế toán). 5 ca.

### Đổi (S004-W2-8 phần 1 — gói @bizcity/accounting-contracts; contracts giữ cơ chế)
- 2026-11-29 — <!-- [2026-11-29 02:14 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 --> **Gói mới `@bizcity/accounting-contracts`** (Q-P4-6 / 7 / 8 chốt): `vouchers`, `invoices`, `costing-formula`, `intake-findings`, `print-profile`, `print-templates`, `quy-tac/*`, nội dung luật nhắc danh mục (`BASE_HINTS`, `CATALOG_HINT_EXAMPLES_VN`), căn cứ VN (`LEGAL_BASES`, `FINDING_BASIS`, `BasisKey`) — **xuất lại toàn bộ `@bizcity/contracts`**, tự đăng ký nội dung khi được nạp. **`@bizcity/contracts`**: `CATALOG_HINTS`, `CATALOG_HINT_EXAMPLES`, `FINDINGS_LIBRARY` là sổ (cùng đối tượng) điền bằng **`registerFindingsData({ hints, hintExamples, intake, bases, basis })`**; `basisOf` giữ chữ ký (khoá kiểu `string`); chỉ lõi ⇒ còn thư viện `LIB-*` + căn cứ NOI-BO. **Phá vỡ với app import trực tiếp từ `@bizcity/contracts`:** `INTAKE_CATALOG`, `LEGAL_BASES`, `FINDING_BASIS`, `BasisKey`, `QT_*`, khuôn chứng từ / hoá đơn / mẫu in ⇒ import từ `@bizcity/accounting-contracts` (open-cake: 0 chỗ; open-ketoan: alias `@ketoan/contracts`). `dong-goi.mjs` đóng thêm tgz gói kế toán. Mốc trước tách trùng đúng (`test/accounting-contracts.test.mjs`). Sổ ranh giới 88 → 78.

### Thêm (S005-F7-1 — hoạt động trên mọi thực thể, lane T)
- 2026-11-29 — <!-- [2026-11-29 02:48 PM Johnny Chu - Chu Hoàng Anh] S005-F7-1 — hoạt động trên mọi thực thể, migration 0009 -->
  - **Migration lõi 0009 `entity_activities`:** chỉ thêm (trigger), RLS. Kế toán: "chờ".
  - **`logActivity` / `listActivities`:** mọi ghi sinh ra từ `defineEntity` tự ghi.
    - tạo, lưu trữ, khôi phục, nhập (`source: import`);
    - sửa **chỉ khi có trường đổi**, kèm `changed: { trường: [trước, sau] }`.
  - **Mỗi thực thể có thêm `<key>.activities` và `<key>.note`** (quyền ghi, hoặc quyền đọc nếu thực thể không có quyền ghi). Lớp `master` cũng có ghi chú, vì ghi chú không đổi dữ liệu thực thể.
  - **Metadata màn chi tiết** có `activityList` + `note`; `note` bị bỏ khi thiếu quyền.
  - **web-shell `EntityActivities`** thay khung trống: "Sửa: Chiết khấu % 10 ⇒ 12", ghi chú, nhập từ tệp, ô ghi chú theo quyền.
  - Test `entity-activities.test.mjs` 4 ca, `web-shell.test.mjs` thêm 1 ca.
  - **Scoreboard DX:** TP-10 ⇒ D3, TP-11 ⇒ D2.

### Thêm (S005-F3-3 — màn chứng từ: Hoạt động, Chuỗi chứng từ, nút workflow; lane T)
- 2026-11-29 — <!-- [2026-11-29 02:43 PM Johnny Chu - Chu Hoàng Anh] S005-F3-3 — màn chứng từ: Hoạt động, Chuỗi chứng từ, nút workflow -->
  - **`defineDocumentScreen({ type, columns?, filters?, create?, activities?, menu? })`** (`@bizcity/platform/entity/document-screen`) cho loại chứng từ quản lý.
    - Loại phản chiếu, cột lạ, `create` không phải action ghi ⇒ chặn lúc nạp.
    - Metadata: danh sách qua `core.document.list` **lọc sẵn loại** (`list.fixed`); trạng thái + nhãn từ workflow.
  - **Ba action chung:**
    - `core.document.detail`: đầu phiếu + nhãn + phiên bản + hoạt động + chuỗi chứng từ + **nút workflow đúng người gọi**, tách nhiệm (người lập không thấy "Duyệt");
    - `core.document.transition`: qua `workflow.plan`, lý do bắt buộc khi khai;
    - `core.document.note`.
  - **Sổ màn:** `screen.ts` nhận cả màn chứng từ (`registerScreenDef`, `anyScreenMeta`); `core.meta.screens` / `core.meta.menu` gộp hai loại màn.
  - **web-shell:**
    - `DocumentDetail`: số, nhãn trạng thái, @phiên bản, nút workflow, ô lý do trên màn (không `window.prompt`), Thông tin, Chuỗi chứng từ, Hoạt động + ô ghi chú theo quyền;
    - `ListScreen` gửi kèm `list.fixed`; `ScreenRenderer` chọn chi tiết chứng từ.
  - **Module mẫu:** giao diện Phiếu yêu cầu = 3 dòng (trước ước ≈ 175). Golden **89 dòng, đo thật toàn bộ**.
  - **Scoreboard DX:** TP-10 / TP-14 ⇒ D2, TP-13 ⇒ D3.
  - Test `document-screen.test.mjs` 3 ca, `web-shell.test.mjs` thêm 1 ca.

### Đổi (S004-W2-6b — kiểm ranh giới hiểu gói tuỳ chọn @bizcity/catalog)
- 2026-11-29 — <!-- [2026-11-29 01:57 PM Johnny Chu - Chu Hoàng Anh] S004-W2-6b --> `kiem-ranh-gioi`: trong `packages/catalog/src` (Common Catalog Modules, ADR-0002) R-BANG không tính 10 bảng danh mục trung lập ngành; bảng kế toán vẫn chặn (đã thử: `selectFrom('items')` không tính, `selectFrom('ledger_entries')` ⇒ KHÔNG ĐẠT). ADR-0001 có khối "Bổ sung D2 — xem ADR-0002".

### Thêm (S005-F3-2 — @bizcity/web-shell, lane T)
- 2026-11-29 — <!-- [2026-11-29 02:12 PM Johnny Chu - Chu Hoàng Anh] S005-F3-2 — @bizcity/web-shell --> **Gói mới `@bizcity/web-shell` 0.6.0** (ADR-0005: React 18.3.1 peer, không bundler, không import platform).
  - **`model`** (thuần):
    - `parseListUrl` / `listUrl` / `listInput` (URL ↔ trạng thái `bizcity_list@1`, chỉ nhận trường / phép / cột sắp trong metadata);
    - `filterChips`;
    - `validateForm` (cùng luật máy chủ, câu báo có "Cách sửa");
    - `serverErrors` (lỗi máy chủ ⇒ ô);
    - `viewState` (bốn trạng thái).
  - **`components`:**
    - `ListScreen`: tìm, chip ✕, sắp, hàng loạt, xuất, tải thêm;
    - `FormSheet`: tấm form, Esc, lỗi dưới ô;
    - `DetailScreen`;
    - `ScreenRenderer`: tuyến view + id + lọc.
  - Gọi action qua props `call`.
  - **Test** `packages/web-shell/test/web-shell.test.mjs` 7 ca: vẽ HTML bằng `react-dom/server` từ metadata **thật** của `defineEntity` + `defineScreen`.
  - **Module mẫu:** giao diện Nhóm khách = 8 dòng (`golden/man-hinh.mjs`) thay ≈ 108–118 dòng React. Mốc golden 78 ⇒ 86 vì phạm vi đo thêm giao diện.
  - **Scoreboard DX:** TP-07 / 08 / 09 D1 ⇒ D2, TP-15 / 24 ⇒ D3.
  - `package.json` gốc: build + test thêm web-shell.

### Thêm (S005-F3-1 — defineScreen phía máy chủ, lane T)
- 2026-11-29 — <!-- [2026-11-29 02:01 PM Johnny Chu - Chu Hoàng Anh] S005-F3-1 — defineScreen phía máy chủ --> **`@bizcity/platform/entity/screen`**: `defineScreen({ entity, views, searchable, filters, columns, actions, bulk, import, export, activities, app, menu })` (đúng mẫu của chủ), `registerScreens` (bí danh S003-3), `screenMeta`, action `core.meta.screens` (GET /api/v1/meta/screens) và `core.meta.menu` (GET /api/v1/meta/menu).
  - **Metadata màn:**
    - danh sách: cột, tìm, bộ lọc + phép + giá trị enum, sắp, ẩn lưu trữ;
    - form: ô theo kiểu, bắt buộc, giới hạn, mặc định, phần mở rộng của app;
    - chi tiết: action + hoạt động;
    - nút, hàng loạt, nhập, xuất, menu.
  - **Quyền lọc trước khi tới trình duyệt:** không có quyền thì không có nút; không đọc được thực thể thì không có màn.
  - **SC-ENT-4 chặn lúc nạp:**
    - nút không có action (lớp `master` / `document` không có ghi sinh sẵn — truyền action của chủ);
    - trường lạ ở cột / tìm / lọc;
    - tìm trên trường chưa khai `search`;
    - xlsx chưa có.
  - Test `screen.test.mjs` 5 ca.
  - **Scoreboard DX:** TP-07 / 08 / 09 / 18 lõi D0 ⇒ D1 (có metadata, chưa có bộ vẽ web-shell — F3-2).

### Thêm (S005-F1-3 — giá trị trường mở rộng, lane T)
- 2026-11-29 — <!-- [2026-11-29 10:14 AM Johnny Chu - Chu Hoàng Anh] S005-F1-3 — giá trị trường mở rộng, migration 0008 -->
  - **Migration lõi 0008 `entity_field_values`:** giá trị trường mở rộng `storage: 'meta'` theo phạm vi `tenant` / `org` / `branch` (trường phụ thuộc tổ chức); RLS.
    - Tên khác `entity_meta` của open-cake **có chủ ý** để Cake không vỡ khi nâng lõi.
    - Kế toán: "chờ" (T-2).
  - **`entityValues.get / set`:**
    - đọc giải chi nhánh > tổ chức > tenant, kèm nguồn; `null` xoá giá trị ở phạm vi đó;
    - `storage: 'extension'` đọc / ghi bảng 1-1 của app (`extendEntity({ app, table })`, bắt buộc khai bảng);
    - ghi kiểm kiểu, bản ghi phải tồn tại (đọc cũng vậy ⇒ `NOT_FOUND`), validator của app.
  - **`extensionActions(key, app, quyền)`** ⇒ `<app>.<thực-thể>-ext.get / .set` (REST + MCP, sự kiện `.changed`).
  - Test `entity-values.test.mjs` 4 ca.
  - Scoreboard DX: TP-26 lõi D1 ⇒ D2.

### Thêm (S005-BX-3 — Lõi trước, bánh xe đóng góp)
- 2026-11-29 — <!-- [2026-11-29 01:19 AM Johnny Chu - Chu Hoàng Anh] S005-BX-3 --> **R-CORE-10** trong AGENTS.md + khối chung "Lõi trước" (`bizcity:loi-truoc@1`, `bizcity_core_first@1` của bizcity-platform) + `.github/pull_request_template.md` có ô "Lõi hay app?". `standard-check --repo` SC-STD-4 đạt.

### Đổi (S004-W2-4c + S004-W2-6 — biến môi trường app, phạm vi khoá app mở, kiểm ranh giới chặn)
- 2026-11-29 — <!-- [2026-11-29 10:02 AM Johnny Chu - Chu Hoàng Anh] S004-W2-6 --> **`extendEnv(shape)`** + kiểu **`AppEnv`**: app thêm biến môi trường (kiểm zod, trùng biến lõi bị chặn); **`BOOK_MODE` rời lược đồ lõi** (open-ketoan: khu cách ly). **`APP_SCOPES`** chỉ còn `documents:read`, `documents:write`, `reports:read`; app khai thêm quyền đọc bằng `registerAppScopes` (`appScopes()`). **`registerSettingScopes`** nhận `alias` (trường tương thích, vd `accountingUnitId`) — lõi không còn nhắc `accounting_unit`. Remedy EVENT_DEAD dùng vai chung. `installKetoanLegacy()` đăng ký cả bốn (BOOK_MODE, `catalog:read` / `ledger:read`, bậc `accounting_unit`). **`kiem-ranh-gioi --strict`** trong `pnpm test`: mọi vi phạm phải thuộc danh sách chuyển tiếp (8 mục, mốc xoá + lý do) — 88 / 0 ngoài danh sách.

### Đổi (S004-W2-10 — cài đặt và sao lưu không đọc bảng kế toán)
- 2026-11-29 — <!-- [2026-11-29 01:09 AM Johnny Chu - Chu Hoàng Anh] S004-W2-10 --> `registerSettingImpactSource({ lockedPeriodAt, pendingIntake })`: kỳ khoá (chặn đổi khoá loại A) và bể chờ nạp do app cấp — chưa đăng ký ⇒ không kỳ khoá, bể chờ 0. Bậc cài đặt `branch` xác nhận chi nhánh qua cổng `MASTERDATA` (thiếu nhà cấp ⇒ `NOT_FOUND`). `registerBackupRequiredTables([{ table, label }])`: bảng bắt buộc của bản sao lưu site; `inspectBackup` trả thêm `missing` (`ledger` cũ = đủ bảng bắt buộc). open-ketoan: `installKetoanLegacy()` đăng ký bản đúng SQL cũ + `ledger_entries`. Bộ kiểm ranh giới đo thêm 4 bảng.

### Thêm (S004-W2-9 — cổng MASTERDATA, phạm vi vai không đọc bảng kế toán)
- 2026-11-29 — <!-- [2026-11-29 12:55 AM Johnny Chu - Chu Hoàng Anh] S004-W2-9 --> `core/masterdata-port.ts`: `MASTERDATA` (`orgScopes({ branch, warehouse, orgUnit })`) — lõi hỏi chủ danh mục về cây đơn vị / kho (ADR-0001 D5). `authz/scope.ts` (`lanGanTheoChiNhanh`) và `authz/store.ts` (nút `org_unit`) chỉ đọc bảng của lõi rồi gọi cổng. **Thiếu nhà cấp ⇒ đóng:** lần gán theo chi nhánh / kho / nút không cấp phạm vi; nút không tra được ⇒ lần gán `org_unit` không có scope (trước: path rỗng lọt vào `orgPaths`). Nhà cấp của open-ketoan (đúng SQL cũ) ở khu cách ly, đăng ký trong `installKetoanLegacy()`. Tự kiểm so đúng câu SQL cũ.

### Đổi (S004-W1-7a — open-ketoan biên dịch trên lõi: 0 lỗi kiểu mới)
- 2026-11-29 — <!-- [2026-11-29 12:45 AM Johnny Chu - Chu Hoàng Anh] S004-W1-7a --> `pendingMigrations(q?, opts)`: không truyền kết nối ⇒ tự mở tới `DATABASE_URL` / `opts.connectionString` (chỗ gọi cũ `pendingMigrations()` chạy nguyên — E-1…E-4). Khu cách ly: `SYSTEM_ROLES` (danh sách vai tĩnh của kế toán, E-7); `installKetoanLegacy()` gọi luôn `ketoanAuthzPreset()` (R-1). Codemod đổi nguồn thêm luật E-5…E-7. Ma trận `--only ketoan --strict`: **ĐẠT, lỗi mới 0** (trước: 7).

### Thêm (S005-F1-2 — mở rộng thực thể, lane T)
- 2026-11-29 — <!-- [2026-11-29 10:00 AM Johnny Chu - Chu Hoàng Anh] S005-F1-2 — mở rộng thực thể --> `extendEntity(key, { app, fields, relations, validators })`, `registerField`, `registerRelation`, `registerValidator`, `runValidators`, `entityExtensions`; `entityMeta(def, app?)` có thêm `extensions` (trường + `storage` + quan hệ), lọc theo app.
  - **SC-ENT-3:**
    - app khác không đổi / trùng được trường của chủ;
    - tên mở rộng phải là `<app>.<cột>`, đúng app đang khai;
    - chủ không tự mở rộng chính mình.
  - **SC-ENT-5:** `money` không đặt ở `meta`.
  - **Validator:**
    - validator của **chủ** chạy thật trong `<key>.create` / `.update` (trên giá trị sau khi gộp) / `.import` (lỗi theo dòng + trường);
    - validator của app khác **không** chặn ghi của chủ.
  - **Sửa:** câu báo sửa bản đã lưu trữ nêu đúng tên thực thể (trước in `undefined`).
  - Test `entity-extend.test.mjs` 4 ca.
  - **Chưa có:** lưu / đọc giá trị trường mở rộng (`entity_meta`, bảng `extension`) — S005-F1-3.

### Thêm (tài liệu — ba lớp danh mục, ADR-0002, lane T)
- 2026-11-29 — <!-- [2026-11-29 01:27 AM Johnny Chu - Chu Hoàng Anh] YC-P5-16 --> **PHASE-005 · 35** + **ADR-0002** (chủ chốt): phân biệt ba lớp.
  - **Master Data Engine** — bắt buộc: định danh, phiên bản, chủ dữ liệu, kiểm, ánh xạ.
  - **Common Catalog Modules** — tuỳ chọn, gói `@bizcity/catalog`: Item, UOM, Category, Organization, Warehouse, Location, Partner; mỗi module một nguồn migration, bật theo nhu cầu.
  - **Domain Extensions** — của app.
  - **Ba trách nhiệm:** Core giữ mã, instance giữ dữ liệu, `data_authority` quyết ai ghi.
  - **Chạy độc lập:** Common Catalog là chủ cục bộ.
  - **Nối open-ketoan:** Kế toán là nguồn sự thật (bảng, migration, luật danh mục); Core giữ hợp đồng, định danh, cổng, đồng bộ; Cake / Kiot giữ bản chiếu.
  - Bổ sung ADR-0001 D2 (không sửa).
  - Cập nhật: YC-P5-16, gói `catalog` ở PHASE-005 · 10, ghi chú ở · 20 / · 30, CHECKLIST S005-CC-1…5, CLAIMS (ADR-0002), LANES (một yêu cầu T → R).

### Thêm (S005-F1 — Entity Registry bản đầu, lane T)
- 2026-11-29 — <!-- [2026-11-29 01:17 AM Johnny Chu - Chu Hoàng Anh] S005-F1 — Entity Registry bản đầu --> **`@bizcity/platform/entity/entity`**.
  - **API:**
    - `defineEntity({ key, label, class, storage: { table }, fields, permissions, lifecycle?, path? })` cùng `field.{text, code, number, money, bool, enum, date}`;
    - `listEntities`, `getEntity`, `entityMeta`;
    - action `core.meta.entities` (GET /api/v1/meta/entities, lọc theo quyền đọc).
  - **Một khai báo sinh:**
    - schema tạo / sửa (chữ hoa, mặc định, enum, ngày; số nhận chuỗi);
    - `<key>.list` / `.export` (qua `defineListAction`: cột, tìm, sắp, phép lọc theo kiểu, ẩn lưu trữ);
    - `<key>.get`.
  - **Riêng lớp `config` / `record`**, sinh thêm:
    - `<key>.create` / `.update` / `.archive`, có chống trùng `unique` (CONFLICT nêu trường) và sự kiện `<key>.changed`;
    - `<key>.import`: ghép cột theo nhãn + `aliases`, chạy thử mặc định, lỗi theo dòng + trường, có lỗi thì không ghi dòng nào.
  - **SC-ENT-1 chặn lúc nạp:** lớp `master` / `replica` / `document` / `ledger` không sinh ghi, và khai quyền ghi cho chúng là lỗi.
  - **Module mẫu:** Nhóm khách viết lại bằng `defineEntity` — **112 ⇒ 13 dòng**, cùng test, cùng mã action. Golden 177 ⇒ **78 dòng**; điểm DX lõi 31 % ⇒ **48 %**.
  - Test: `entity.test.mjs` 5 ca + golden 3 ca. `pnpm test` 98 / 98.
  - **Chưa có:** `extendEntity` / `registerField`, `storage: 'meta'`, `field.ref`, JSON Schema, che `sensitive`, XLSX.

### Thêm (S005-F0 — mốc đo Scoreboard DX, lane T)
- 2026-11-29 — <!-- [2026-11-29 01:14 AM Johnny Chu - Chu Hoàng Anh] S005-F0 — số đo thật -->
  - **`tools/scoreboard-dx.mjs`** + `docs/scoreboard/dx.json` → `DX.md`: 30 thao tác phổ thông × 3 app, mức D0–D3 có bằng chứng.
    - Điểm hôm nay: **open-core 31 %**, open-cake 20 %, open-ketoan 27 %.
    - Nợ viết tay đo thật: open-cake 17 route / 8 bảng tự vẽ; open-ketoan 211 / 108.
  - **Module mẫu `golden`** (`packages/platform/test/golden/`): Nhóm khách + Phiếu yêu cầu, viết bằng API lõi hiện có, chạy thật trên Postgres (`golden.test.mjs` 3 / 3).
    - **177 dòng viết tay** phần máy chủ (đo).
    - Giao diện chưa đo được (lõi chưa có web-shell), ước ≈ 350 theo màn tương đương ở app.
  - **`--check` vào `pnpm test`**, kiểu bánh cóc: số dòng golden và nợ viết tay (khi truyền `--app`) không được tăng.

### Thêm (tài liệu — PHASE-005 khung ứng dụng khai báo, lane T)
- 2026-11-29 — **PHASE-005** (<!-- [2026-11-29 12:53 AM Johnny Chu - Chu Hoàng Anh] PHASE-005 -->): thiết kế năm lớp L1–L5 trên mã đang có.
  - **10:** 14 gói ⇒ 10 gói phát hành + 4 đường con của `@bizcity/platform`, tiêu chí tách G-1…G-4, luật phụ thuộc.
  - **20:** Entity Registry — `defineEntity` sinh zod / JSON Schema / `ListDef` / API đọc / metadata giao diện / import mapping; sáu lớp thực thể; ghi nhạy cảm qua Action + Conformance Gate SC-ENT-1…6.
  - **30:** Item Master cùng `item_id`, mỗi app `extendEntity` (`meta` / `extension` / `column`).
  - **40:** `defineScreen` khớp mockup f1–f4; lối thoát.
  - **50:** Module Lifecycle (đặc tả cho lane R).
  - **60:** Scoreboard DX — 24 thao tác phổ thông, mức D0–D3, tính năng vàng, nợ viết tay, bánh cóc, đích theo bản.
  - **CHECKLIST** F0–F5; 8 câu hỏi Q-P5 chờ chủ chốt.
  - **Bổ sung** <!-- [2026-11-29 01:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-005 — YC-P5-10…15 -->:
    - **00:** sổ yêu cầu của chủ YC-P5-01…15.
    - **05:** phương án đề xuất Q-P5-1…14 kèm lý do / giá / quay lui (`reporting` thành gói).
    - **70:** Settings / Meta theo WordPress × Odoo, trường phụ thuộc tổ chức.
    - **75:** Activity & Notification — năm vai, một API.
    - **80:** Search / Import / Export — nhập qua action + dry-run.
    - **85:** Reporting — Core không tính số nghiệp vụ.
    - **90:** Upgrade & Conformance — dây chuyền 7 bước trên công cụ đang có.
    - **95:** bánh xe đóng góp — "Lõi trước", dò ứng viên lõi, core-dev, điểm đóng góp.
    - TP-25…30; CHECKLIST F6–F9, UC, BX.
  - Chỉ tài liệu.

### Thêm (S004-W1-3b / 3c / 5a — diễn tập nâng cấp: bộ đo bản 2, dò API, chạy lại + quay lui)
- 2026-11-29 — <!-- [2026-11-29 12:39 AM Johnny Chu - Chu Hoàng Anh] S004-W1-3b --> **`do-bat-bien.mjs` bản 2** (`bizcity_dien_tap_bat_bien@2`): nội dung từng dòng của sổ / chứng từ / danh mục (256 ô theo khoá, `--chi-tiet <mã> --o <ô>`, `--dong` + `--dong-truoc/--dong-sau` chỉ ra khoá dòng lệch); nhóm **M** Master Data (ADR-0001 MD-1…MD-4: ULID, mã chồng hiệu lực / cấp lại, ĐVT gốc + tỷ lệ, kho mồ côi, cây có vòng, loại kho); nhóm **R** báo cáo dựng lại (cân đối phát sinh, công nợ, nhập xuất kho, thuế GTGT); nhóm **S** vân lược đồ + sổ migration; **mục bắt buộc theo hồ sơ** (`--ho-so open-ketoan|core`) — thiếu bảng / cột ⇒ đo thoát 1 và so lệch; `--so --chat` đòi giống hệt. **`do-api.mjs`**: kịch bản báo cáo + ma trận quyền qua API (POST luôn `dryRun=1`), so bản A ↔ B. **`dien-tap.mjs`**: trên bản chép (không đụng nguồn) nâng cấp → chạy lại migration (giống hệt) → quay lui từ bản sao lưu (giống hệt trước) → nâng cấp lại (tái lập) → biên bản. Tự kiểm 16 ca.

### Thêm (S004-DM-1…3 — cơ chế danh mục ở lõi, NC-008 W2)
- 2026-11-29 — **Danh mục ở lõi = cơ chế, không phải bảng danh mục** (<!-- [2026-11-29 12:16 AM Johnny Chu - Chu Hoàng Anh] S004-DM-1…3 — NC-008 (chủ chốt ① Q-NC8-1…10, 2026-11-28) -->, ADR-P2 / P3 / P6 của NC-008): lõi không có bảng hàng / ĐVT / đối tác (R-CHAIN-0, R-PLAT-3).
  - **`newId(kind)`** (`@bizcity/contracts`): ULID cho trục khoá bằng ID (`item`, `contact`, `document`, `event`); trục khoá bằng `code` (`partner`, `branch`, `warehouse`, `org_unit`) bị từ chối. `ulidFrom(ms, bytes)` thuần cho vector (đúng 80 bit ngẫu nhiên, khác `newSiteId` cũ lấy byte % 32), `ulidTime`. Vector `01ARYZ6S41000G40R40M30E209` kiểm bằng cách tính độc lập; bản PHP cùng vector ở W1.
  - **Migration lõi 0007**: `entity_links` (ánh xạ ID ↔ instance khác; chỉ thêm — trigger chỉ cho đóng `valid_to` một lần; một canonical đang mở cho mỗi local và mỗi remote; RLS) và `data_authority` (chủ của trục trong tenant, ở chính app; `epoch` không giảm; `local → transferring → replica` một chiều, thành replica phải tăng epoch; không xoá; RLS). `0007` ghi `coveredBy` "chờ" trên CSDL open-ketoan (kế toán là chủ danh mục, nhận bảng ở W5 sau R-FLOW).
  - **`core/master-data.ts`**: `entityLinks.{link, resolveLocal, resolveRemote, close, history}` (gắn lặp idempotent; đổi ánh xạ = đóng + thêm; tra theo thời điểm; remote đã thuộc local khác ⇒ `CONFLICT`, không gộp ngầm; `proposal` không chiếm chỗ canonical) và `dataAuthority.{get, ensureLocal, assertWritable}` (không giành chủ; `CONFLICT` với `details.reason` `AXIS_TRANSFERRING` / `AXIS_READ_ONLY`). Hai mã lý do mới ở `ERROR_REASONS` — đưa vào BIZCITY-ERRORS §4 ở W1. Chưa có hàm chuyển chủ (W4).
  - Test 6 ca chạy thật trên Postgres (`test/master-data.test.mjs`). `pnpm test` 72 / 72, 0 bỏ qua; open-cake 0 lỗi kiểu mới; open-ketoan vẫn đúng 7 lỗi kiểu cũ (so `origin/main`: giống hệt).

### Thêm (tài liệu — LANES / CLAIMS)
- 2026-11-29 — **Hai lane trên open-core** (<!-- [2026-11-29 12:29 AM Johnny Chu - Chu Hoàng Anh] LANES -->): `docs/phases/LANES.md` — lane **R** (ranh giới + tương thích open-ketoan: PHASE-004 W1–W3, S004-W2-9, PHASE-001, ADR-0001, phát hành) và lane **T** (ba trụ cột: `S004-DM-*` Danh mục, `S004-CT-*` Chứng từ, `S004-DB-*` + W5 Đồng bộ, chuẩn NC8-STD); chỗ giáp ranh đã chốt (`MASTERDATA` ≠ `entity_links`; bảng cơ chế ≠ bảng danh mục); luật sửa tệp chung; khuôn bàn giao + nhật ký; yêu cầu giữa hai lane. `docs/phases/CLAIMS.md` — giữ chỗ việc, số migration (0008 trống), số ADR (0002–0004 lane T), số R-CORE. Trỏ từ AGENTS.md, mục lục phase, checklist PHASE-004.

### Đổi (S004-W2-2 — kiểu bảng kế toán ra khỏi Database của lõi)
- 2026-11-29 — <!-- [2026-11-29 12:10 AM Johnny Chu - Chu Hoàng Anh] S004-W2-2 --> **`Database` = `CoreDatabase` + `AppDatabase`**: chỉ 21 bảng do migration lõi tạo có kiểu sẵn; 110 bảng / khung nhìn của open-ketoan sang **khu cách ly** `@bizcity/platform/ketoan-legacy/db-types` (gộp vào `AppDatabase` khi được import). Kiểu trợ giúp `Timestamp`, `TimestampDefault`, `DateOnly`, `Numeric`, `Json`, `JsonDefault`, `JsonNullable` xuất ra cho app. `masterdata/*`, `documents/signature.routes`, `core/catalog-warn` vào khu cách ly — đường cũ là tệp trỏ (deprecated, xoá ở 0.8). **Mới:** `registerApiKeyResolver({ prefix, resolve })` — khoá có tiền tố riêng do app giải; khoá cài đặt open-pos `okti_` sang `ketoan-legacy` (`installKetoanLegacy()`). **Phá vỡ với app đang dùng bảng kế toán:** chạy `tools/doi-nguon/ketoan-0.7.mjs` (open-ketoan: 13 tệp sửa · 3 tệp thêm). Kiểm: `tsconfig.core-only.json` + `test/types-ketoan` + `test/api-key-resolver.test.mjs` trong `pnpm test` (76 / 76); ma trận: open-cake 0 lỗi mới, open-ketoan sau codemod 0 lỗi mới (vẫn 7 lỗi cũ); sổ ranh giới 154 → 97.

### Thêm (S004-W1-3 — bộ đo bất biến cho diễn tập nâng cấp)
- 2026-11-28 — **`tools/dien-tap/do-bat-bien.mjs`** (<!-- [2026-11-28 10:08 PM Johnny Chu - Chu Hoàng Anh] S004-W1-3 -->, PHASE-004 · 20 §3): đo **chỉ đọc** (giao dịch `READ ONLY`, SAVEPOINT mỗi mục) sổ cái L-1…L-7 (số dòng theo đơn vị, Nợ = Có, phát sinh theo tài khoản × tháng, số dư ngày khớp dòng sổ, băm nội dung bút toán, đảo mồ côi, khoá kỳ), chứng từ D-1…D-7 (sự việc kế toán, lịch sử payload nộp sổ, đầu phiếu theo **cột cũ**, phiên bản / liên kết / chữ ký / đính kèm / bộ đếm số, 9 bảng nghiệp vụ), lịch sử H-1…H-5 (nhật ký + **chuỗi băm** cùng phép kiểm EVIDENCE_CHAIN, giao sự kiện, người dùng / vai, cài đặt, bí mật dạng mã) và danh sách trắng W-1…W-3 (cột 0005 đúng mặc định, `document_activities` rỗng, khuôn loại chứng từ). `--so` so hai lần đo: lệch ngoài danh sách trắng ⇒ exit 1; **mốc sai sẵn** của dữ liệu thật phải giữ nguyên (nâng cấp làm nặng thêm hay tự sửa đều là lệch). `--chi-tiet <mã>` theo đơn vị. Tự kiểm 8 ca (`test/dien-tap.test.mjs`) trên CSDL lõi + bảng sổ dựng theo cột thật của open-ketoan: nâng cấp sạch ⇒ ĐẠT; lệch Nợ / Có, đổi trạng thái đầu phiếu, sửa payload, thêm bút toán, cột mới khác mặc định, hoạt động bịa ra, bảng sổ mất ⇒ bắt đúng mục. `pnpm test` có CSDL 74 / 74.

### Thêm (S004-W2-4 — móc khai báo thay mã kế toán cứng)
- 2026-11-28 — **Bậc cài đặt mở + migration 0006** (<!-- [2026-11-28 09:52 PM Johnny Chu - Chu Hoàng Anh] S004-W2-4 -->, PHASE-004 Q-P4-4): `registerSettingScopes([{ key, between?, exists }])` — bậc app khai (kế toán: `accounting_unit`) chèn giữa hai bậc chỉ định (mặc định giữa tenant và branch); thứ tự giải hẹp thắng trước: user → branch → (bậc app) → tenant. `SettingScope.scopes` cho bậc app (`accountingUnitId` giữ làm tương thích). Migration lõi **0006** bỏ ràng buộc `setting_values_scope_type_check` liệt kê cứng `accounting_unit`, thay bằng kiểm khuôn tên; giữ `tenant ⇔ scope_id rỗng`. Bậc chưa đăng ký ⇒ `VALIDATION_ERROR` nêu `registerSettingScopes`. `0006` ghi `coveredBy` "không chạy" trên CSDL open-ketoan (ràng buộc cũ của kế toán vẫn hợp lệ). Sửa kèm: kiểu `scopes` của `authz-manifest` không còn liệt kê cứng.
- 2026-11-28 — **`registerDbErrorClassifier`** (Q-P4-3): bộ phân loại lỗi CSDL do app đăng ký — app trước, mặc định sau; `{ replaceDefaults: true }` tắt mặc định. `errorCodeOf` và `core/http.ts` gọi `classifyDbError`. `classifyLedgerTriggerError` còn là bộ mặc định **chuyển tiếp** (nợ, dời sang kế toán ở B-6, xoá ở W2-6).
- Test 4 ca (`test/hooks-w24.test.mjs`): ràng buộc 0006, thứ tự giải branch > don_vi > tenant, `between`, phân loại lỗi. `pnpm test` 66 / 66; open-cake 199 / 199; open-ketoan vẫn đúng 7 lỗi kiểu cũ. Sổ nợ ranh giới giảm 158 → 154.

### Thêm (S004-W2-3 — cổng mở có kiểu)
- 2026-11-28 — **`definePort` / `providePort` / `ctx.port`** (<!-- [2026-11-28 09:41 PM Johnny Chu - Chu Hoàng Anh] S004-W2-3 -->, PHASE-004 Q-P4-1): `core/ports.ts` — khoá cổng có kiểu `PortKey<T>`; nhà cung cấp nhận `PortCall { tx, auth, tenantId, actionId, effect, dryRun }` để **tự kiểm luật của nó** (vd cổng sổ của kế toán: action đọc không nộp / huỷ, docKey mang tiền tố module — lõi không biết các luật ấy); chưa có nhà cung cấp ⇒ `CAPABILITY_MISSING` nêu tên cổng. `ctx.port(KEY)` trong action. **`ctx.ledger` thành bí danh chuyển tiếp (deprecated):** app đã `providePort` cổng tên `ledger` thì `ctx.ledger.{query, submit, cancel, get, allocateDebt}` chuyển thẳng sang cổng đó, chưa cấp thì chạy cổng cũ (`registerLedger*`) ⇒ kế toán đổi dần, không phải sửa 25 tệp một lúc. Test 5 ca chạy thật + bài kiểm kiểu (`test/types/port-typed.ts`: sai tham số / sai kiểu trả ⇒ lỗi biên dịch). `pnpm test` 62 / 62; open-cake 199 / 199; open-ketoan vẫn đúng 7 lỗi kiểu cũ, không thêm.

### Thêm (S004-W2-1 — kiểm ranh giới Core)
- 2026-11-28 — **`tools/kiem-ranh-gioi.mjs`** (<!-- [2026-11-28 09:37 PM Johnny Chu - Chu Hoàng Anh] S004-W2-1 -->, R-CORE-8): đo theo (tệp, luật) mã lõi còn chứa nghiệp vụ kế toán — R-BANG, R-IMPORT, R-SO, R-VAI, R-THANG, R-ENV, R-TEP (bỏ chú thích) — so với sổ nợ `docs/scoreboard/ranh-gioi.json`; `--check` (trong `pnpm test`) **chặn khi số vi phạm tăng**, `--ghi` chỉ ghi khi không tăng, `--strict` cho S004-W2-6. Đo lần đầu **158 vi phạm / 22 tệp** (R-BANG 65 · R-VAI 65 · R-SO 19 · R-THANG 6 · R-TEP 2 · R-ENV 1). Phát hiện: `@bizcity/contracts` cũng chứa nội dung kế toán ⇒ PHASE-004 B-12 + Q-P4-6.

### Thêm (tài liệu — PHASE-004)
- 2026-11-28 — **PHASE-004 Core độc lập** (<!-- [2026-11-28 09:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-004 — R-CORE-8 (chủ 2026-11-28) -->): R-CORE-8 (Core sở hữu hạ tầng chứng từ, app sở hữu loại chứng từ và nghiệp vụ) ở AGENTS + ARCHITECTURE; năm hạng mục W1–W5 có điều kiện xong đo được; **10 — bản đồ tương thích open-ketoan** (đo: nền riêng 0.1 có 65 tệp, 38 giống / 27 khác / 9 chỉ lõi; 18 tệp khác chỉ là đường import; 0 commit kế toán sửa nền sau mốc tách; gói, API E-1…E-7 / R-1…R-11 / N-1…N-3, migration lõi 0001–0005 ↔ kế toán, cấu hình); **20 — diễn tập nâng cấp trên bản sao CSDL** (bất biến sổ cái L-1…L-8, chứng từ D-1…D-7, lịch sử / quyền H-1…H-5, danh sách trắng, 11 bước có quay lui); **30 — ranh giới Core** (kiểm kê B-1…B-11, cổng `definePort` thay `ctx.ledger`, bộ kiểm ranh giới, thứ tự W2 tới 0.7.0). Sửa: ghi chú `coveredBy` của lõi 0005 trỏ đúng `0187_truc_chung_tu.sql` (open-ketoan đã tới 0186).

### Thêm (S006-I0-1 — PHASE-006 Bàn soi, lane I — chỉ tài liệu)
- 2026-11-29 — <!-- [2026-11-29 02:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 --> **PHASE-006 Bàn soi (Inspector)**: khảo sát mã lõi, thiết kế, checklist, ADR-0006 (đề xuất); lane I ở LANES §9. Bàn soi nghe span OpenTelemetry có sẵn (`addLocalSpanSink`) + kênh chi tiết SQL trong bộ nhớ (dấu vân, nơi gọi); không bảng, không phụ thuộc mới, không gói mới. Chưa có mã.

### Thêm (S006-I1 — Bàn soi: bộ thu + câu SQL theo nơi gọi, lane I)
- 2026-11-29 — <!-- [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S006-I1 --> **`@bizcity/platform/inspect/collector`**, **`@bizcity/platform/inspect/sql`** (ADR-0006): Bàn soi nghe span đã kết thúc trong tiến trình và gắn từng câu SQL vào span action của nó.
  - `core/tracing.ts` (chỉ thêm): `LocalSpan`, `addLocalSpanSink`, `localSpanSinkErrors`, `currentSpanId`; bộ xử lý rẽ nhánh luôn gắn, rỗng khi không ai nghe. `TRACE_ATTRIBUTES` không đổi.
  - `db/client.ts`: thêm một lời gọi `inspectDbQuery` trong `log` của Kysely; tắt ⇒ trả về ngay.
  - `config/env.ts`: `INSPECTOR` (`''` / `off` / `dev`, mặc định tắt); `dev` + `NODE_ENV=production` ⇒ dừng khởi động.
  - Câu SQL chuẩn hoá bỏ mọi giá trị (chuỗi, chuỗi `$`, số, chú thích); gộp `IN (…)` / `VALUES (…), (…)`; dấu vân 12 hex; nơi gọi `tệp:dòng` tương đối. Không bao giờ giữ tham số.
  - Bộ đệm vòng có trần (50 trace · 500 span · 300 câu · 15 phút), nhãn "trùng" / "nghi N+1" / "chậm", lọc theo đơn vị, ẩn trace `core.inspect.*`.
  - Không bảng, không migration, không phụ thuộc mới. Test: `inspect-sql.test.mjs` 6 / 6, `inspect.test.mjs` 6 / 6 trên Postgres; vector che dữ liệu `test/inspect/sql-vectors.json`.

### Thêm (S006-I2 — Bàn soi: đọc ra qua action, lane I)
- 2026-11-29 — <!-- [2026-11-29 03:21 PM Johnny Chu - Chu Hoàng Anh] S006-I2 --> **`@bizcity/platform/inspect/actions`**: `core.inspect.traces` (`GET /api/v1/system/inspect/traces`) và `core.inspect.trace` (`GET /api/v1/system/inspect/traces/:traceId`), REST + MCP, quyền `devtools:read` có sẵn.
  - Chỉ trả trace của đơn vị người gọi; trace không có đơn vị không xem được qua action.
  - Bàn soi tắt ⇒ danh sách `enabled: false`, chi tiết `NOT_READY` (mã có sẵn, không thêm mã lỗi).
  - App tự gắn: `mountActions(app, [...INSPECTOR_ACTIONS])` — lõi không tự mở đường.
  - Test `inspect-actions.test.mjs` 7 / 7 trên Postgres, gồm action không quyền hiện trên Bàn soi với `FORBIDDEN` / `rejected`.

### Thêm (FOUNDATION — tuyên ngôn nền tảng, lane I — chỉ tài liệu)
- 2026-11-29 — <!-- [2026-11-29 03:11 PM Johnny Chu - Chu Hoàng Anh] FOUNDATION --> **`docs/FOUNDATION.md`**: tuyên ngôn của chủ (Standalone by default. Connected by design.) nguyên văn + §11 đối chiếu với mã @ `fd6436a` và giao FND-01…14 cho lane có sẵn. README đổi đoạn định vị ("AI-ready TypeScript Business Application Framework"); ARCHITECTURE thêm §6 dẫn về tuyên ngôn. Không đổi mã, không đổi canon.

### Thêm (S006-C0 — lớp cache chung: khảo sát + ADR-0007, lane I — chỉ tài liệu)
- 2026-11-29 — <!-- [2026-11-29 03:45 PM Johnny Chu - Chu Hoàng Anh] S006-C0-1 --> PHASE-006 · 20 + **ADR-0007 (đề xuất)**: khảo sát 7 bộ đệm rời rạc của lõi (khoá, hạn, cách huỷ); thiết kế `defineCache` ở `@bizcity/platform/cache` — lõi tự ghép site / đơn vị vào khoá, hạn + phiên bản, LRU, chống dồn nạp, số đo theo vùng tên; đường dời từng bộ đệm. FOUNDATION §11: Q-FND-1 / Q-FND-2 đã chốt (FND-05 ⇒ T, FND-11 ⇒ I). Chưa có mã.

### Sửa (HOTFIX — đệm vai trò bổ sung tách theo site)
- 2026-11-29 — <!-- [2026-11-29 03:37 PM Johnny Chu - Chu Hoàng Anh] HOTFIX --> `core/security/role-assignments.ts`: khoá đệm `extraAuthz` / `forgetRoles` kèm site (`siteScopedKey`, như `session-state.ts`). Trước đây khoá chỉ là `userId`: ở `SITE_MODE=multi`, cùng `user_id` ở hai site và cùng `authz_version` thì site B nhận vai trò / luật Cho / Cấm của site A từ đệm (đường xác thực dùng lại đệm cả ngày khi cùng version). Một site (`SITE_MODE=single`) không bị. Test `role-cache-site.test.mjs` hỏng trước sửa, đạt sau sửa.

### Đổi (S006-C2-1 — đệm vai trò bổ sung dùng `defineCache`, lane I)
- 2026-11-29 — <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C2-1 --> `core/security/role-assignments.ts`: bỏ `Map` + `siteScopedKey` tự viết, dùng hai vùng tên `defineCache` (`core.authz.extra-roles` theo `authz_version` + ngày; `core.authz.extra-roles-ttl` hạn 15 s). `extraAuthz`, `extraRoles`, `forgetRoles`, `forgetAllRoles` giữ nguyên chữ ký. Thêm ca test đường không version.

### Thêm (S006-C1-1 — lớp cache chung `defineCache`, lane I)
- 2026-11-29 — <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-1 --> **`@bizcity/platform/cache`** (ADR-0007): `defineCache<T>({ name, scope, ttlMs, max })` — lõi tự ghép site (+ đơn vị) vào khoá từ ngữ cảnh yêu cầu (`scope: 'tenant'` thiếu đơn vị ⇒ `CacheScopeError`; `'global'` chỉ cho dữ liệu đọc từ tệp); hạn + phiên bản; LRU có trần; nhiều lời gọi cùng khoá ⇒ nạp một lần; lỗi nạp không vào đệm; `forget` / `forgetScope` / `forgetAll`; `listCaches()` và số đo `bizcity_cache_requests_total{cache,result}`, `bizcity_cache_evictions_total{cache,reason}` (không khoá, không đơn vị). Không phụ thuộc mới, không bảng. Test `cache.test.mjs` 10 / 10.

## [0.6.0] — 2026-11-28
<!-- [2026-11-28 09:36 PM Johnny Chu - Chu Hoàng Anh] S004-W0 — phát hành 0.6.0: gom S003-20 (tìm chứng từ) + S003-4 (defineListAction). Số phiên bản: thêm API, không đổi API đã phát hành 0.5.0. -->

> **Lưu ý khi nâng từ 0.5.0:** `core.document.list` trả hàng theo **tên cột** (`doc_no`, `total_fc`…) và `sums` theo tên cột — kiểu này chưa có app nào dùng ở 0.5.0 (open-cake chỉ dùng `documentSpine.mirror`). Không có migration mới (lõi vẫn 0001–0005).

### Thêm (S003-4 — defineListAction)
- 2026-11-28 — **`defineListAction`** (<!-- [2026-11-28 09:15 PM Johnny Chu - Chu Hoàng Anh] S003-4 -->, `bizcity_list@1`): `core/list.ts` — khai một danh sách (nguồn + cột + quyền xem / xuất + phạm vi vai) ⇒ lõi sinh **action danh sách** (`<id>`, GET, MCP chỉ đọc) và **action xuất** (`<module>.<thực thể>.export`, quyền xuất riêng, ghi bằng chứng gồm số dòng + băm bộ lọc, không mở cho AI): `q` · `f.<cột>.<phép>` · `sort` ≤ 3 khoá · con trỏ keyset gắn chữ ký sắp xếp · `count` · `sums` (có `sumOnlyWith`) · phạm vi vai giao với bộ lọc · **che cột theo quyền xem cột** (R-STD-LIST-11: thiếu quyền ⇒ che, không bỏ cột, `meta.masked`). Xuất **csv** (BOM, nhãn cột, số thuần, thoát dấu phẩy / nháy kép), **json** (`bizcity_list_export@1` có bộ lọc + cột + tổng) và **ndjson** (dòng đầu là header); ≤ 10 000 dòng, lớn hơn ⇒ `NOT_READY` nêu cách xử lý (xuất nền: S003-11; xlsx: cần quyết định thư viện). `listDefJson` sinh ListDef JSON hợp lệ theo schema của bizcity-platform; `validateListDef` chặn khai sai lúc khai (định danh SQL, cột trùng, defaultSort). **Cột là định danh do mã khai — không bao giờ lấy từ người dùng.**
- **Đổi:** `core.document.list` nay là một `defineListAction` (cùng hành vi, thêm `core.document.export`); hàng trả về theo **tên cột** (`doc_no`, `total_fc`…) thay vì camelCase; `sums` theo tên cột (`total`, `total_fc`). Test 57 / 57 có CSDL; open-cake chạy thật 199 / 199 trên lõi này.

### Thêm (S003-20 — tìm chứng từ chuẩn hoá)
- 2026-11-28 — **`core.document.list`** (<!-- [2026-11-28 08:48 PM Johnny Chu - Chu Hoàng Anh] S003-20 -->, NC-006 §3, R-DOCX-6): `core/list-query.ts` (tham số URL ⇄ ListQuery của `bizcity_list@1`, chạy cùng vector với bizcity-platform), `core/document-search.ts` — `documentSearch.list` trên trục chứng từ: `q`, `f.<cột>.<phép>` (16 cột, phép khai theo cột), `sort` tới 3 khoá, con trỏ keyset gắn chữ ký sắp xếp (đổi cách sắp xếp mà giữ con trỏ cũ ⇒ báo rõ), `count=exact`, `sums` (tính theo tiền hạch toán; nguyên tệ khi lọc một tiền tệ); mặc định ẩn chứng từ lưu trữ; phạm vi vai (đơn vị / module) giao với bộ lọc, không mở rộng được. `documentListAction` (GET /api/v1/documents, MCP chỉ đọc) — app đưa vào `mountActions`. Chứng từ của mọi app ghi qua document-spine (quản lý hoặc phản chiếu) có mặt ở đây — palette ⌘K, danh sách chéo module. Test 6 ca. `pnpm test` có CSDL 51 / 51.

## [0.5.0] — 2026-11-28
<!-- [2026-11-28 08:18 PM Johnny Chu - Chu Hoàng Anh] S003-14b — phát hành 0.5.0: trục chứng từ (quản lý + phản chiếu), đa tiền tệ, test runtime lõi -->

### Thêm (S003-14b — loại chứng từ phản chiếu)
- 2026-11-28 — `defineDocumentType` khai **đúng một** cách ghi: `workflow` (lõi cấp số, giữ trạng thái — `create` / `update` / `transition`) hoặc `mirror: { statuses }` (app giữ bảng nguồn + trạng thái, vd yêu cầu đặt hàng của open-cake do cửa hàng báo trạng thái). `documentSpine.mirror()` thêm / cập nhật đầu phiếu `<type>:<key>`, đổi trạng thái ⇒ hoạt động `transition`; gọi lặp không ghi thêm. Loại chứng từ nhận gạch dưới ở phần loại (khớp doc_ref spine 1.2: `cake.order_request`). Test 7 ca.

### Thêm (S003-14, S003-19 — trục chứng từ + đa tiền tệ)
- 2026-11-28 — **Trục chứng từ chung** (<!-- [2026-11-28 08:12 PM Johnny Chu - Chu Hoàng Anh] S003-14 -->, NC-007 §3): migration lõi `0005_platform_truc_chung_tu.sql` (đầu phiếu thêm `currency`, `fx_rate`, `total_fc`, `org_unit_code`, `archived_at`; bảng `document_activities` chỉ thêm + RLS; `doc_type` nhận gạch nối); `core/document-spine.ts` — `defineDocumentType` (loại + dãy số + workflow YAML + khoá meta zod), `create` / `get` / `update` (chỉ nháp) / `transition` (workflow.plan) / `note` / `archive` (chỉ khi đã kết thúc, cần lý do) / `restore` / `activities`; `ctx.documents.*` trong action (chỉ loại của module mình). Không chạy 0005 trên CSDL open-ketoan lúc này (`CORE_COVERED_BY_KETOAN`, PHASE-001 R-4): `business_documents` của open-ketoan sinh ở 0156.
- 2026-11-28 — **Đa tiền tệ** (S003-19, Q-ERP-1, NC-007 §8): contracts `CURRENCY_RE`, `BASE_CURRENCY`, `Money`, `currencyDigits`, `roundCurrency`, `toBaseAmount` (theo quy ước R-MONEY: số tiền là number); `resolveMoney` — cùng tiền ⇒ tỷ giá 1; ngoại tệ cần tỷ giá + nguyên tệ, tổng tiền hạch toán do máy chủ tính; đóng băng khi rời nháp.
- `tools/ma-tran-app.mjs`: vitest dừng trước dòng tổng thì in đuôi lỗi thay vì NaN.
- Kiểm: `pnpm test` có CSDL 44 / 44; ma trận `--chay-that` open-cake 199 / 199 trên lõi mới; open-ketoan 7 lỗi kiểu MỚI giống hệt trên main (lệch có sẵn của PHASE-001, không do thay đổi này).

### Thêm (S001-T — test lõi chạy thật)
- 2026-11-28 — **Test runtime lõi trên Postgres** (<!-- [2026-11-28 07:41 PM Johnny Chu - Chu Hoàng Anh] S001-T -->): `test/_csdl.mjs` (CSDL mới mỗi tệp, migration lõi, vai `oc_app` để RLS có hiệu lực), `workflow.test.mjs` (chép từ open-ketoan), `actions-runtime.test.mjs` (quyền, khuôn input, Idempotency-Key gửi lặp / xung đột, bằng chứng thành công + thất bại, huỷ giao dịch, chạy thử, vùng tên sự kiện), `documents-events.test.mjs` (cấp số, phiên bản, DocLink, RLS, outbox → subscriber, thử lại → dead). `pnpm test` có CSDL: 38 / 38.

### Sửa
- 2026-11-28 — **Bộ đếm số chứng từ mặc định ở lõi** (S001-T): `documents.nextNumber` trước đây ném lỗi nếu app chưa `registerDocumentNumberer` (open-cake chưa có) dù bảng `document_sequences` là bảng lõi; nay lõi có `defaultNumberer` (chép cách của open-ketoan Kernel — cùng bảng, cùng khoá), open-ketoan vẫn đăng ký bộ đếm của mình như cũ.

### Thêm (S003-12, S003-13)
- 2026-11-28 — **Scoreboard + kiến trúc + mockup** (<!-- [2026-11-28 06:57 PM Johnny Chu - Chu Hoàng Anh] PHASE-003 S003-13 -->): `docs/scoreboard/scoreboard.json` (20 mục × open-core / open-cake / open-ketoan, mức 0–4 có bằng chứng, 10 khoảng trống lớn) + `tools/scoreboard.mjs` (kiểm + sinh `SCOREBOARD.md` + dữ liệu màn Tình trạng nền tảng; `--check` trong `pnpm test`); `docs/ARCHITECTURE.md`; mockup web-shell 6 khung (`docs/ui/mockup-src/web-shell.html`, ảnh `docs/ui/mockup-shots/`) chờ chủ duyệt. Đo lần đầu: open-core 44 %, open-cake 48 %, open-ketoan 65 %.

### Thêm (tài liệu)
- 2026-11-28 — **PHASE-003 khung quản trị chung** (<!-- [2026-11-28 06:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-003 -->): người dùng + `user_meta`, vai / màn × thao tác, menu, hook danh sách đóng, danh sách / lọc / xuất theo `bizcity_list@1`, web-shell; việc S003-1…8.

## [0.4.0] — 2026-11-28

<!-- [2026-11-28 05:45 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-5 -->
**Lõi sẵn sàng cho open-ketoan chuyển sang (PHASE-001 phía open-core xong) + định danh chung trên dây (PHASE-002).** Không phá API của 0.3.x: tên export giữ nguyên; migration lõi không thêm tệp mới.

### Thêm (S001-5)
- Ma trận app: làn **chạy thật** `--chay-that` — đóng lõi thành tgz, cài vào bản tạm của open-cake, chạy đủ test trên Postgres (`CAKE_TEST_DATABASE_URL`); báo số qua / hỏng / bỏ qua. 0.4.0: open-cake **199 / 199**, 0 bỏ qua; open-ketoan khớp tên 646 / 646, không lỗi kiểu mới ngoài 7 lỗi đã biết (PHASE-001 §1.1, sửa phía app ở S001-6).

### Thêm (S002-1)
- 2026-11-28 — **`tools/kiem-luoc-do.mjs`** (<!-- [2026-11-28 05:34 PM Johnny Chu - Chu Hoàng Anh] PHASE-002 S002-1 -->): dựng CSDL chỉ có migration lõi và CSDL của app (open-ketoan: dãy riêng + `ketoanLegacyHooks`), so **cột · ràng buộc · trigger · RLS** của mọi bảng lõi; khác biệt có chủ ý ghi kèm lý do (`DA_BIET`), khác lạ ⇒ KHÔNG ĐẠT. Lần đầu: 28 bảng, 547 mục, 12 khác có chủ ý (ràng buộc vai kế toán, khoá ngoại / trigger kế toán), **0 khác lạ** — bốn bảng chứng từ, `document_sequences`, `document_signatures`, `mcp_confirm_tokens`, `event_outbox` đã có trong `0001` lõi và khớp từng cột với open-ketoan.

### Thêm (S002-2)
- 2026-11-28 — **`@bizcity/contracts` spine.ts** (<!-- [2026-11-28 05:25 PM Johnny Chu - Chu Hoàng Anh] PHASE-002 S002-2 -->): zod cho định danh chung trên dây theo spine 1.2 — `tenantSchema`, `siteSchema`, `blogRefSchema`, `subSchema`, `ulidSchema`, `uomSchema`, `branchCodeSchema`, `partnerCodeSchema`, `spineDocRefSchema` (`SPINE_DOC_REF_RE`), `qtySchema`, `ratioSchema`, `itemRefSchema`, `partnerRefSchema`, `contactRefSchema`, `branchRefSchema`, `uomRefSchema`, `qtyLineSchema`, `docLinkSchema`, `envelopeSchema`, `qtyMatchesUnits` (số nguyên, không số thực). Test chạy **vector của open-platform** (`refs.vectors.json`): mọi ca hợp lệ / sai khớp; thêm trục ở spine mà chưa có zod ⇒ test đỏ. `DOC_REF_RE` (khuôn lưu, CHECK 0045 open-ketoan) giữ nguyên — khuôn trên dây là tập con.

### Thêm (tài liệu)
- 2026-11-28 — **PHASE-002 dòng dữ liệu xuyên app** (<!-- [2026-11-28 05:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-002 -->): ba lớp liền mạch (hình giống nhau · định danh chung · đường chuyển có hợp đồng), sáu thiếu sót G-1…G-6 và phương án, Q-DD-1…4, việc S002-1…7.

### Thêm (S001-4)
- 2026-11-28 — **`schema_migrations.source`** (<!-- [2026-11-28 05:17 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-4 -->): trình chạy tự thêm cột `source` (mặc định `app`, dòng cũ giữ `app`) và `module` (trước chỉ open-ketoan có, từ 0053) — chạy lại vô hại; mỗi dòng mới ghi đúng nguồn (`platform` / `app` / `mod_<key>`), kể cả dòng ghi nhận bằng `coveredBy`. Khoá chính giữ `name` (planMigrations đã chặn trùng tên giữa các nguồn). Thử lại 183 migration open-ketoan: cài mới / nâng cấp như S001-3.

### Thêm (S001-3)
- 2026-11-28 — **hook `coveredBy`** (<!-- [2026-11-28 05:11 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-3 -->): migration của nguồn khác mà app đã có sẵn nội dung ⇒ ghi nhận, không chạy (trình chạy + `pendingMigrations`); `ketoanLegacyHooks` khai `CORE_COVERED_BY_KETOAN` (lõi 0001 / 0002 ⇐ dãy gốc open-ketoan, 0003 ⇐ 0183, 0004 ⇐ 0184). Thử thật với 183 migration của open-ketoan trên Postgres 16: cài mới — 183 tệp chạy, 4 tệp lõi ghi nhận, pending 0; nâng cấp — bản cũ 139 bảng, bật lõi chạy thêm 0 tệp, vẫn 139 bảng.

### Thêm (S001-2)
- 2026-11-28 — **`appRoot()` / PlatformConfig** (<!-- [2026-11-28 05:03 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-2 -->): `core/app-root.ts` — gốc app theo thứ tự `BIZCITY_APP_ROOT` → gói trong repo app (cách cũ) → gói trong `node_modules` thì đi lên tới `bizcity.app.json`; năm chỗ tính "lùi N cấp" (`db/paths.ts`, `core/settings.ts`, `core/version.ts`, `core/libraries/{index,context}.ts`) dùng chung; `CONTROL_MIGRATIONS_DIR` ghi đè được bằng biến môi trường. Tên export giữ nguyên (R-CORE-2). Test 5 ca (repo, npm, pnpm, Docker, biến môi trường). Ma trận: open-ketoan không lỗi mới (vẫn 7 lỗi §1.1), open-cake 0; **chạy thật**: tgz cài vào bản tạm của open-cake ⇒ `appRoot` đúng gốc open-cake, 199 / 199 test.

### Thêm
- 2026-11-28 — **S001-1 ma trận app** (<!-- [2026-11-28 04:52 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-1 -->): `pnpm run ma-tran` (`tools/ma-tran-app.mjs`) — chép open-ketoan / open-cake vào thư mục tạm, đo khớp tên (import ↔ export lõi) và khớp kiểu (`tsc` trên lõi đang sửa so với mốc), báo lỗi MỚI; `--strict` chặn khi có lỗi mới. Lần đầu: open-ketoan 646 / 646 tên, 7 lỗi kiểu mới (PHASE-001 §1.1); open-cake 65 / 65, 0 lỗi mới.
- 2026-11-28 — **PHASE-001 open-ketoan chạy trên open-core** (tài liệu; <!-- [2026-11-28 04:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 -->): đo khớp tên 646 / 646 import, khớp kiểu 7 lỗi mới (đều do P2b), 11 vấn đề lúc chạy R-1…R-11, phương án B (lớp chuyển tiếp trước), việc S001-1…9.

## [0.3.1] — 2026-11-28

### Thêm (C3 — gom bản nền mới của open-ketoan)
- <!-- [2026-11-28 12:18 AM Johnny Chu - Chu Hoàng Anh] C3 --> Gộp ba chiều (gốc = open-ketoan `6ad77b6`, ta = open-core 0.3.0, họ = open-ketoan `dev` `4e5cbc8`): **platform.secrets** (`core/secrets.ts`, `ctx.secrets`, quyền `secrets:read:<module>`, migration lõi **0004** `tenant_secret_keys` + `tenant_secrets`, bỏ GRANT vai `ketoan_app`), **`users.external_sub`** (migration lõi **0003**), `config/env.ts`, `core/apps.ts`, `security/tool-password.ts`, `core/actions.ts` + `db/types.ts` gộp tự động, `core/auth.ts` gỡ tay, contracts `errors.ts` (`KHO_STOCK_SHORT`, `SECRETS_*`). Test gói 11/11; open-cake 199/199 trên tgz 0.3.1.

## [0.3.0] — 2026-11-27

### Thêm
- **C2 dời mã** (<!-- [2026-11-27 11:31 PM Johnny Chu - Chu Hoàng Anh] C2 -->): `packages/platform` (219 commit) và `packages/contracts` (138 commit) từ bizcity-platform bằng `git subtree`, giữ lịch sử; cả hai lên **0.3.0** (một số, R-CORE-1); `@bizcity/contracts` dùng `workspace:*`; schema chuẩn (`packages/contracts/schema`) **ở lại** open-platform (không nằm trong gói phát hành); `tools/dong-goi.mjs` + `gom-migration-nen.cjs` dời theo, Release ở repo open-core; CI + release có Postgres 16; test `authz-manifest` đọc `users-check` từ open-platform (`BIZCITY_PLATFORM_DIR`). Test gói 11/11; open-cake 199/199 trên tgz 0.3.0. Nội dung = HEAD bizcity-platform `32cc32c` (gồm `authz-manifest` chưa có ở v0.2.0), không đổi hành vi.
- 2026-11-27 — **C1 khung repo** (<!-- [2026-11-27 11:20 PM Johnny Chu - Chu Hoàng Anh] C1 -->): pnpm workspace, `.gitattributes eol=lf`, `tools/kiem-khung.mjs` (R-CORE-1 một số phiên bản, R-PLAT-1 cảnh báo tới C4), CI chạy kiểm khung + bộ kiểm của open-platform, AGENTS (R-PLAT-1…5, R-CORE-1…3). Chưa có gói — dời ở C2, phát hành 0.3.0.
