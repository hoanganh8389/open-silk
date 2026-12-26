// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 (S005-ML-3, ADR-0014 D1–D3, 20-HOP-DONG §9) — CLI của lõi, đợt 1: CLI / API / MCP chung thao tác.
//   Lệnh TỪ XA gọi đúng action của lõi qua HTTP (core.module.list / enable / disable — cùng action REST + MCP dùng), chỉ cần địa chỉ + khoá / vé: không SSH, không root, không CSDL.
//   Lệnh TRIỂN KHAI (migrate plan / apply, module install / uninstall) chạy tại chỗ bằng vai migration, gọi hàm của @bizcity/server mà app ĐÃ CÀI (không bản lõi thứ hai).
//   Mọi lệnh: --json in MỘT dòng theo khuôn của API ({ ok: true, data } / { ok: false, error: { code, message, remedy?, details? } }); thoát 0 đạt · 1 thao tác lỗi · 2 dùng sai.
//   Lệnh của app cắm vào qua package.json "bizcity": { "cli": "./bizcity.cli.mjs" } (D3). Rút từ open-ketoan packages/cli @ d2311968: khuôn cờ, mã thoát, BIZCITY_SERVER / BIZCITY_API_KEY.
// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 — lệnh instance backup | check | verify
import { BACKUP_COMMANDS, BACKUP_RENDER } from './backup.mjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { run as uifRun, summaryLine as uifSummary, writeLedger as uifWriteLedger } from './uif-check.mjs';
import { userInfo } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CHECKS as CORE_CHECKS, corePkgOf, findCoreDir, printDoctor, runDoctor, tim } from './doctor.mjs';
import { supportText } from './support.mjs'; // [2026-12-26 12:15 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR
// [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 — `dev link-core` (chỉ máy dev) + `module new` (khuôn module thả vào): ADR-0014 §4 hai mục còn lại.
import { linkCore, unlinkCore } from './link-core.mjs';
import { moduleNew } from './module-new.mjs';
import { moduleCheck } from './module-check.mjs';
// [2026-12-07 10:38 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 4 — `template list | check | digest | create`: hàm của tools/opensilk-template.mjs (lane I) qua bản open-silk
import { template } from './template.mjs';
// [2026-12-15 11:14 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02a (ADR-0019) — `upgrade plan`: kế hoạch nâng cấp chỉ đọc, sáu chiều kế thừa
import { renderPlan, upgradePlan } from './upgrade.mjs';
// [2026-12-16 08:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02c — apply / rollback một kế hoạch đã duyệt (nhật ký trong thư mục git của worktree)
import { readPlanFile, renderApply, upgradeApply, upgradeRollback } from './upgrade-apply.mjs';
// [2026-12-16 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04a — `tool`: công cụ Platform đúng commit ghim, chỉ thao tác trong danh sách cho phép
import { renderTool, runOperation, toolList } from './toolchain.mjs';
// [2026-12-16 12:04 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07a — `release check` (S005-UC-1): bảy bước, một báo cáo bizcity_conformance_report@1
import { parseApp, provenanceOf, releaseCheck, renderRelease } from './release-gate.mjs';
import { phaseClosure, renderClosure } from './phase-close.mjs';
import { phaseScoreboard, renderScoreboard } from './phase-scoreboard.mjs';
import { BoardError, phaseBoard, renderBoard } from './phase-board-cmd.mjs';
import { applyReceipt, applyReceipts, ledgerRegression, planReceipts, toolReceipt, toolReceipts } from './phase-receipts.mjs';
// [2026-12-17 09:22 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b — `migrate meta`: since / reversible / sha256 theo tệp, đọc tĩnh
import { checkMigrationMeta, CORE_MIGRATION_DIRS, latestRelease, migrationRange, renderMigrationMeta, stableTags, writeMigrationMeta } from './migration-meta.mjs';

export const EXIT = Object.freeze({ OK: 0, FAILED: 1, USAGE: 2 });
// [2026-12-07 06:41 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — phiên bản của chính gói CLI (package.json cạnh src/)
export const CLI_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

/** Lệnh từ xa ⇒ action lõi + đường HTTP của nó (cùng `expose.http` của action; test AT-35 đối chiếu với định nghĩa action). */
export const REMOTE_ACTIONS = Object.freeze({
  'module list': { action: 'core.module.list', method: 'GET', path: () => '/api/v1/modules' },
  'module enable': { action: 'core.module.enable', method: 'POST', path: (key) => `/api/v1/modules/${encodeURIComponent(key)}/enable` },
  'module disable': { action: 'core.module.disable', method: 'POST', path: (key) => `/api/v1/modules/${encodeURIComponent(key)}/disable` },
});
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] ADR-0015 (UAR-AT-23) — SelfFix: lệnh repair gọi đúng action core.repair.* qua HTTP (cùng expose.http của action)
export const REPAIR_ACTIONS = Object.freeze({
  'repair list': { action: 'core.repair.list', method: 'GET', path: '/api/v1/system/repair/recipes' },
  'repair plan': { action: 'core.repair.plan', method: 'POST', path: '/api/v1/system/repair/plan' },
  'repair apply': { action: 'core.repair.apply', method: 'POST', path: '/api/v1/system/repair/apply' },
});
const READY_PATH = '/api/v1/system/health/ready';
const CORE_COMMANDS = ['uif check', 'doctor', 'status', 'module list', 'module enable', 'module disable', 'module install', 'module uninstall', 'migrate plan', 'migrate apply', 'migrate meta', 'instance export', 'instance restore', 'instance backup', 'instance check', 'instance verify', 'module new', 'module check', 'dev link-core', 'template list', 'template check', 'template digest', 'template create', 'repair list', 'repair plan', 'repair apply', 'upgrade plan', 'upgrade apply', 'upgrade rollback', 'tool list', 'tool run', 'release check', 'phase close-check', 'phase scoreboard', 'version', 'help'];
const VALUE_FLAGS = new Set(['--dir', '--keep', '--prefix', '--admin-url', '--app', '--url', '--key', '--token', '--reason', '--by', '--policy', '--core', '--limit', '--label', '--id', '--owner', '--into', '--template', '--to', '--param', '--recipe', '--out', '--platform', '--release', '--plan', '--level', '--budget', '--ref', '--base', '--head', '--changed', '--kind', '--apps', '--cohort', '--evidence', '--release-report', '--receipt', '--tool-receipt', '--app-ledger', '--apply-receipt', '--from', '--since',
  // [2026-12-16 01:36 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b — cờ có giá trị của tool run intake.start / intake.report
  // [2026-12-16 02:39 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-AT-20 — cờ của tool run silk.new (--rule lặp được)
  // [2026-12-20 09:14 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD — phase scoreboard --report <vitest json>
  '--report',
  '--title', '--intent', '--rule', '--keywords', '--related', '--distinct-from', '--language', '--repo-name', '--origin',
  '--task', '--target', '--query', '--decision', '--ids', '--pr', '--contributor', '--attribution', '--mode', '--runs', '--compare', '--required-skipped', '--review', '--manual', '--body', '--rules-used', '--changed-reason', '--profile', '--agent',
  // [2026-12-18 09:55 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-7 — silk.shadow --business-path (trước đây parser coi là công tắc ⇒ luôn bị từ chối)
  '--business-path',
  // [2026-12-18 10:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-7 — silk.gate --pr-body, intake.start --assets (0.9.6: parser bỏ giá trị ⇒ "unexpected argument")
  '--pr-body', '--assets',
  // [2026-12-20 01:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-10 — silk.maturity / silk.bind; test uiu10 giữ cho mọi cờ có giá trị của OPERATIONS đều có ở đây
  '--silk', '--library', '--with', '--role', '--case']);
const MULTI_FLAGS = new Set(['--param', '--rule', '--plan', '--tool-receipt', '--app-ledger', '--apply-receipt', '--business-path']);
// [2026-12-18 09:55 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-7 — một giá trị là chuỗi (intake.report --contributor, migrate meta --from); lặp lại ⇒ danh sách (silk.new ghi công nhiều người, nhiều nguồn)
const LIST_WHEN_REPEATED = new Set(['--contributor', '--from', '--with', '--evidence']); // lặp được: --param a=1 --param b=2 ⇒ ['a=1', 'b=2']

const USAGE = `bizcity <command> [--json]   (alias: opensilk)

Against a running app (HTTP — no SSH, no database access):
  status                                   readiness of the app (GET ${READY_PATH})
  module list                              modules, versions, enabled for your tenant      (action core.module.list)
  module enable  <key> --reason "<why>"    enable a module for your tenant [--dry-run]     (action core.module.enable)
  module disable <key> --reason "<why>"    disable a module for your tenant [--dry-run]    (action core.module.disable)
    --url <base>   or BIZCITY_SERVER          e.g. https://erp.example.com
    --key <key>    or BIZCITY_API_KEY         API key (x-api-key) — read scopes
    --token <jwt>  or BIZCITY_TOKEN           operator session (Authorization: Bearer) — needed to enable / disable
  repair list                              fixes the core knows (risk F1…F3, check they fix, what they change)   (action core.repair.list)
  repair plan <CHECK> [--recipe <id>] [--out plan.json]
                                           dry run: run the check, return a signed plan; changes nothing         (action core.repair.plan)
  repair apply <plan.json | ->             apply a signed plan (F1 only), then re-run the check                  (action core.repair.apply)
                                           exit 1 unless the fix is VERIFIED; F2 / F3 are refused (plan only)

Deploy time, in the app folder, with the migration role (DATABASE_URL):
  migrate plan                             migrations not applied yet (core + app)
  migrate apply [--dry-run]                apply them (advisory lock, checksums)
  migrate meta [--dir <d>,…] [--strict] [--from <v> --to <v>] [--write [--since <v> | --from-tags]]
                                           no database: each migration folder's migrations.meta.json (since, reversible, sha256).
                                           Checks every file is listed, released files are unchanged (or the change is in accepted_changes
                                           with a reason), versions follow file order. An irreversible file not released yet without an
                                           owner-approved plan is a warning; --strict makes it an error (release check). --from/--to lists the files an
                                           upgrade runs and which are irreversible. --write adds new files (version from --since or the
                                           release tags) and never rewrites a released entry. Default folders: the core's. Exit 1 on a problem.
  module install [--dry-run]               record the app's modules (order, code hash, lifecycle hooks)
  module uninstall <key…> [--dry-run]      soft uninstall: data and schema stay
  instance export <file.dump>              dump this app's database + <file>.manifest.json (release artifact, schema, row counts)
  instance restore <file.dump> [--allow-other-artifact]
                                           restore into an EMPTY database (DATABASE_URL) of the same release artifact,
                                           then check schema + row counts; run migrate apply afterwards for the runtime role
  instance backup [--dir backups] [--keep 14] [--prefix <name>]
                                           export into the backup folder (name = prefix + UTC time), keep the newest N, remove older ones
  instance check <file.dump> | --latest    check a backup without a database: manifest readable, dump complete, sha256 matches
  instance verify <file.dump> | --latest --admin-url <url>   (or BACKUP_ADMIN_URL)
                                           restore into a NEW scratch database, compare schema + row counts, run the app's verify
                                           command on it (package.json "bizcity.backup.verify", DATABASE_URL = scratch), drop it
                                           (--keep-db keeps it). Never touches the running database.
    --app <dir>      app folder (default: current folder); modules from package.json "bizcity.modules" or ./modules.mjs
    --by <name>      who did it (history; default INSTALLED_BY or cli:<user>)
    --policy dev|production   same version + changed code: production refuses (default from NODE_ENV)

Build (on your machine):
  module new <key> --owner @team           create modules/<key>/: a drop-in module (one entity on its own schema mod_<key>, one screen,
                                           a migration with row level security). Changes nothing else.
    --label "<name>"  --id <ns>.<key>  --into <folder> (default modules)
  module check <key|dir>                   check a module without a database: the install-time manifest rules, module.mjs loads and matches
                                           its manifest, and it is in the app's module list (warning if not)
  dev link-core <open-silk dir>            run this app on a local open-silk checkout: node_modules/@bizcity/* become links to its packages.
                                           package.json and the lockfile stay as they are; refused when CI is set or NODE_ENV=production.
  dev link-core --undo                     put the pinned core packages back (pnpm install does too)

Templates (bizcity_template@1 — same rules as tools/opensilk-template.mjs; never runs template code):
  template list                            templates in the open-silk checkout (templates/, examples/, OPENSILK_TEMPLATES) and whether they fit the core
  template check <folder>                  manifest, files, digest, core range (TPL-1…5)
  template digest <folder> [--write]       compute the digest; --write stores it in bizcity.template.json
  template create <name> --template <id|folder> [--to <folder>] [--param k=v]… [--by <name>] [--dry-run]
                                           copy the template's files into a NEW folder, fill {{params}}, write bizcity.template.lock.json

Upgrade (PHASE-009, ADR-0019 — development work trees only; never installs, commits, migrates a database or deploys):
  upgrade plan [--to <version>] [--release <folder>] [--platform <dir>] [--core <open-silk>] [--out <file>]
                                           plan the upgrade of this app without changing it: every workspace's @bizcity/* pins (release,
                                           "*", range…), mixed or floating versions, installed vs declared, the managed AGENTS block (compared
                                           with bizcity-platform's template when --platform is given), Silk index, Lint / test / hooks, and
                                           the pin changes to --to. --release checks the downloaded release folder (manifest,
                                           SHA256SUMS, SBOM, every .tgz) and blocks on a broken release or a package it lacks. States: CONFIGURED · DRIFT · BLOCKED · UNKNOWN (never PASS without a run).
                                           Prints a plan digest; same inputs ⇒ same digest. --out must be outside the app folder.
                                           --core (or OPENSILK_CORE_DIR) matches the release source commit with its tag; apply needs it.
  upgrade apply --plan <file> [--release <folder>] [--platform <dir>] [--core <open-silk>] [--receipt <file outside the app>]
                                           apply a reviewed plan on a clean work tree: re-plans with the same inputs and refuses a stale or
                                           edited plan, then rewrites only the @bizcity/* pins. Journal in the git folder; a second apply
                                           changes nothing; an interrupted apply finishes on the next run. Then run the install yourself.
  upgrade rollback --plan <file>           restore the files that apply changed, only while they are unchanged since; never other edits.

Pinned Platform tooling (PHASE-009, ADR-0019 D9 — Silk / Neuralese / Library at the commit this CLI's release pins):
  tool list [--platform <dir>]             the allowed operations, the pinned commit and where the tool was found (cache, checkout) or why not
  tool run <operation> [args…] [options]   run one allowed operation for this app, e.g. tool run silk.find "<intent>" ·
                                           tool run silk.project <id> --budget 800 · tool run library.search "<intent>" [--release <core>].
                                           Uses a verified cache or a checkout at the pinned commit (git archive into OPENSILK_CACHE_DIR, never
                                           pull / checkout); otherwise UNAVAILABLE, nothing runs. States: OK · NOT_FOUND · INVALID ·
                                           BUDGET_TOO_SMALL · INDEX_STALE · DUPLICATES · REVIEW · UNSUPPORTED · UNAVAILABLE · FAILED.

Release (PHASE-009 UIU-07, S005-UC-1 — producer side, in an open-silk checkout; never tags, pushes or publishes):
  release check [--core <open-silk>] [--release <folder>] [--apps <dir>[@ref],…] [--out <report.json>]
                                           seven steps, one bizcity_conformance_report@1: release artifacts, dependency graph, contract
                                           conformance, migration on an empty database / interrupted / on a copy, data invariants with
                                           backup and verified restore, consumer app migrations on the candidate, readiness + provenance.
                                           Each command runs through the Evidence Ledger (run ids in the report). Database steps need
                                           TEST_DATABASE_URL on a local disposable server, never the DATABASE_URL server. SKIP is never PASS;
                                           exit 1 unless every step passed.
  phase close-check PHASE-009 --cohort <file> --evidence <ledger> --release-report <file> [--core <dir>] [--out <file>]
                                           may the phase close? Only when the release check report of this core commit and profile is
                                           ĐẠT 7/7 AND UIU-05b (pinned intake.gate on the frozen cohort) is PASS. A missing, edited or
                                           mismatched report is never PASS. Read-only: closes, tags and publishes nothing; exit 1 unless eligible.
  phase scoreboard PHASE-nnn [--report <vitest json> | --evidence <ledger>] [--write | --check] [--dir <repository>]
                                           the scoreboard of one phase (docs/phases/SCOREBOARD-PHASE.md): 40% checklist steps + 60% acceptance
                                           cases mapped in the phase's scoreboard.json. Results come only from a Vitest JSON report or verified
                                           bizcity-test runs at a clean commit; a case never run counts as 0. --write regenerates the board and
                                           appends to its history when a number changed; --check exits 1 when the board is older than its data.
  phase scoreboard PHASE-009 --cohort <file> --evidence <ledger> [--plan <file>]… [--tool-receipt <file>]… [--app-ledger <dir>]… [--apply-receipt <file>]… [--release-report <file>] [--core <dir>] [--out <file>]
                                           PHASE-009 metrics generated from receipts (README §12, addendum §7): intake numbers only from a
                                           trustworthy gate result; pin drift, managed instruction drift and coverage from one "upgrade plan
                                           --out" receipt per app (--plan, repeatable; edited, dirty-tree or duplicate plans are rejected);
                                           knowledge integrity from "tool run silk.check --receipt" (--tool-receipt, repeatable); new required
                                           regressions from each app's evidence ledger (--app-ledger: latest baseline/candidate pair at a clean
                                           commit, verified and re-compared by the core bizcity-evidence); idempotency from "upgrade apply
                                           --receipt" (--apply-receipt: a second apply of the same plan must write 0 files);
                                           metrics with no receipt source are UNKNOWN with the reason. A report,
                                           exit 0; not committed, never edited by hand; close-out is still close-check.

Checks and lookup:
  doctor                                   check this app before running it: node, core, DATABASE_URL, app modules, database, runtime role,
                                           migrations, installed modules, failure ledger (+ the app's own checks). Changes nothing.
  doctor --tim <words…> [--limit 20]       search the core (actions, exports, CHANGELOG) before writing your own — same result as tools/tim-loi.mjs
    --core <dir>   or OPENSILK_CORE_DIR       open-silk checkout for --tim, template and the failure ledger (default: found by walking up)

UIF (universal item framework — static, no database):
  uif check [--strict] [--write [--allow-increase]]
                                           check the app against bizcity_item_lifecycle@1: declaration, no per-type tables, no direct item
                                           state writes, golden-path test, step event; compared with bizcity.uif-no.json (more = exit 1)
    --platform <dir>  or BIZCITY_PLATFORM_DIR  bizcity-platform checkout for the strict declaration check (missing = SKIP, never PASS)

App commands: package.json "bizcity": { "cli": "./bizcity.cli.mjs" } exporting { commands: { "<name>": { describe, run } } }.
App checks:   package.json "bizcity": { "doctor": "./bizcity.doctor.mjs" } exporting { CHECKS: [{ id, title, run(ctx) }] }.
version   (or --version)                 versions: this CLI, the core (@bizcity/server) the app has installed, Node

Exit: 0 ok · 1 the operation failed · 2 usage error. --json prints one line: { ok, data } or { ok: false, error: { code, message, remedy?, details? } }.`;

class CliError extends Error {
  constructor(code, message, { remedy, details, exit = EXIT.FAILED, data } = {}) {
    super(message); this.code = code; this.remedy = remedy; this.details = details; this.exit = exit; this.data = data;
  }
}
const usage = (message, remedy) => new CliError('CLI_USAGE', message, { remedy, exit: EXIT.USAGE });

/** Tách cờ: `--x v` cho cờ có giá trị, `--x` cho cờ bật; còn lại là vị trí. */
export function parseArgs(argv) {
  const flags = {}; const pos = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = eq > 0 ? a.slice(0, eq) : a;
      if (VALUE_FLAGS.has(name)) {
        const v = eq > 0 ? a.slice(eq + 1) : argv[i + 1];
        if (v === undefined || (eq < 0 && v.startsWith('--'))) throw usage(`${name} needs a value`);
        const k = name.slice(2);
        if (MULTI_FLAGS.has(name)) (flags[k] ??= []).push(v);
        else if (LIST_WHEN_REPEATED.has(name) && flags[k] !== undefined) flags[k] = [].concat(flags[k], v);
        else flags[k] = v;
        if (eq < 0) i += 1;
      } else flags[name.slice(2)] = true;
    } else pos.push(a);
  }
  return { flags, pos };
}

// ── từ xa ──────────────────────────────────────────────────────────────────────────
function remoteTarget(flags, env) {
  const url = flags.url ?? env.BIZCITY_SERVER;
  if (!url) throw usage('no server address', 'pass --url <base> or set BIZCITY_SERVER');
  let base; try { base = new URL(url); } catch { throw usage(`"${url}" is not a URL`, 'e.g. --url https://erp.example.com'); }
  const headers = { accept: 'application/json' };
  const token = flags.token ?? env.BIZCITY_TOKEN; const key = flags.key ?? env.BIZCITY_API_KEY;
  if (token) headers.authorization = `Bearer ${token}`; else if (key) headers['x-api-key'] = key;
  return { base: base.toString().replace(/\/$/, ''), headers };
}

async function http(target, method, p, body) {
  const headers = { ...target.headers, ...(body ? { 'content-type': 'application/json' } : {}) };
  let res;
  try { res = await fetch(target.base + p, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) }); }
  catch (e) { throw new CliError('CLI_SERVER_UNREACHABLE', `cannot reach ${target.base}: ${e.cause?.code ?? e.message}`, { remedy: 'check --url / BIZCITY_SERVER and that the app is running' }); }
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { throw new CliError('CLI_BAD_RESPONSE', `${method} ${p} → HTTP ${res.status}, not JSON`, { details: text.slice(0, 300) }); }
  return { status: res.status, json };
}

/** Lỗi của API ⇒ giữ NGUYÊN mã / thông điệp / chi tiết của server (cùng khuôn, cùng mã với gọi REST / MCP). */
const apiError = (status, json) => {
  const e = json?.error ?? {};
  return new CliError(e.code ?? `HTTP_${status}`, e.message ?? `HTTP ${status}`, { details: { status, ...(e.details === undefined ? {} : { details: e.details }), ...(e.requestId ? { requestId: e.requestId } : {}) } });
};

/** SelfFix (ADR-0015): plan / apply trả trạng thái trong dữ liệu; CLI coi trạng thái không đạt là thao tác lỗi (thoát 1), dữ liệu gốc của API nằm trong error.details. */
async function repairRemote(cmd, pos, flags, env, cwd) {
  const def = REPAIR_ACTIONS[cmd];
  let body;
  if (cmd === 'repair list') { if (pos.length) throw usage('repair list takes no arguments'); }
  else if (cmd === 'repair plan') {
    if (pos.length !== 1) throw usage('repair plan needs one check code', 'bizcity repair plan MODULES_CACHE_FRESH');
    body = { check: pos[0], ...(flags.recipe ? { recipeId: flags.recipe } : {}) };
  } else {
    if (pos.length !== 1) throw usage('repair apply needs a plan file, or - for stdin', 'bizcity repair plan <CHECK> --out plan.json && bizcity repair apply plan.json');
    let text; try { text = readFileSync(pos[0] === '-' ? 0 : path.resolve(cwd, pos[0]), 'utf8'); } catch (e) { throw usage(`cannot read ${pos[0]}: ${e.code ?? e.message}`); }
    let j; try { j = JSON.parse(text); } catch { throw usage(`${pos[0]} is not JSON`); }
    const plan = j?.planId ? j : j?.plan ?? j?.data?.plan; // kế hoạch trần, hoặc nguyên đầu ra của repair plan (--json / --out)
    if (!plan?.planId) throw usage(`${pos[0]} holds no plan (expected the output of bizcity repair plan)`);
    body = { plan };
  }
  if (flags['dry-run'] && def.method !== 'GET') return { action: def.action, dryRun: true, request: { method: def.method, path: def.path, body } };
  const { status, json } = await http(remoteTarget(flags, env), def.method, def.path, body);
  if (status >= 400 || json?.ok === false) throw apiError(status, json);
  const data = { action: def.action, ...(json?.data !== undefined ? json.data : json) };
  if (cmd === 'repair plan' && flags.out && data.plan) writeFileSync(path.resolve(cwd, flags.out), `${JSON.stringify(data.plan, null, 2)}\n`);
  const bad = (cmd === 'repair plan' && !['PLAN_CREATED', 'NOTHING_TO_FIX'].includes(data.state)) || (cmd === 'repair apply' && data.state !== 'VERIFIED');
  if (bad) throw new CliError('CLI_OPERATION_FAILED', `${cmd}: ${data.state}${data.reason ? ` — ${data.reason}` : ''}`, { details: data });
  return data;
}

async function remoteAction(cmd, pos, flags, env) {
  const def = REMOTE_ACTIONS[cmd];
  const key = pos[0];
  if (cmd !== 'module list' && !key) throw usage(`${cmd} needs a module key`, `bizcity ${cmd} <key> --reason "<why>"`);
  const body = cmd === 'module list' ? undefined : { reason: flags.reason ?? '' };
  const p = def.path(key);
  if (flags['dry-run'] && def.method !== 'GET') return { action: def.action, dryRun: true, request: { method: def.method, path: p, body } };
  const t = remoteTarget(flags, env);
  const { status, json } = await http(t, def.method, p, body);
  if (status >= 400 || json?.ok === false) throw apiError(status, json);
  return { action: def.action, ...(json?.data !== undefined ? json.data : json) };
}

async function status(flags, env) {
  const { status: code, json } = await http(remoteTarget(flags, env), 'GET', READY_PATH);
  if (code >= 500 || json?.ok === false) throw new CliError('CLI_NOT_READY', `app is not ready (HTTP ${code})`, { details: json, remedy: 'see the failing checks' });
  if (code >= 400) throw apiError(code, json);
  // [2026-12-09 09:20 PM Johnny Chu - Chu Hoàng Anh] S045-13 H1/H2 — health theo khuôn BIZCITY-API-v1 ({ ok, data: { state, checks, … } }): mở phong bì, giữ khuôn phẳng { ok, state, checks } của `bizcity status`; app trả phẳng (bản cũ) vẫn đọc được
  return json?.data && typeof json.data === 'object' ? { ...json.data, ok: json.ok !== false } : json;
}

// ── tại chỗ (vai migration) ────────────────────────────────────────────────────────
function appDir(flags, cwd) {
  const dir = path.resolve(cwd, flags.app ?? '.');
  if (!existsSync(path.join(dir, 'package.json'))) throw new CliError('CLI_APP_NOT_FOUND', `no package.json in ${dir}`, { remedy: 'run in the app folder or pass --app <dir>', exit: EXIT.USAGE });
  return dir;
}
const pkgOf = (dir) => JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));

/** Bản @bizcity/server đã nạp trong lượt chạy này — đóng pool CSDL của chúng trước khi thoát (S005-ML-3 đợt 2). */
const loadedServers = new Set();
/** Gói @bizcity/<name> mà APP đã cài (đi lên từ thư mục app), không phải bản đi kèm CLI — một bản lõi cho app và thao tác. */
async function corePackageOf(dir, name, sub = '.') {
  for (let d = dir; ; d = path.dirname(d)) {
    const pj = path.join(d, 'node_modules', '@bizcity', name, 'package.json');
    if (existsSync(pj)) {
      const p = JSON.parse(readFileSync(pj, 'utf8'));
      const entry = p.exports?.[sub]?.import ?? p.exports?.[sub]?.default ?? (sub === '.' ? p.main ?? 'index.js' : undefined);
      if (!entry) throw new CliError('CLI_APP_NOT_FOUND', `@bizcity/${name} installed for ${dir} has no "${sub}" export`, { remedy: 'update the core packages of the app' });
      return import(pathToFileURL(path.join(path.dirname(pj), entry)).href);
    }
    if (path.dirname(d) === d) break;
  }
  throw new CliError('CLI_APP_NOT_FOUND', `@bizcity/${name} is not installed for ${dir}`, { remedy: 'pnpm install in the app folder' });
}
async function serverOf(dir) {
  const S = await corePackageOf(dir, 'server');
  loadedServers.add(S);
  return S;
}

// [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 — module check: luật của module-sdk app đã cài + đối chiếu manifest ↔ mã; không CSDL
async function moduleCheckCmd(pos, flags, cwd) {
  const dir = appDir(flags, cwd);
  if (pos.length !== 1) throw usage('module check needs exactly one module key or folder', 'bizcity module check <key|dir>');
  const sdk = await corePackageOf(dir, 'module-sdk');
  const dropInSdk = async () => (await corePackageOf(dir, 'module-sdk', './dev-loader')).DROP_IN_SDK;
  return reportOrFail('module check', await moduleCheck(dir, pos[0], { sdk, dropInSdk, loadApp: () => appModules(dir) }));
}

async function appModules(dir) {
  const rel = pkgOf(dir).bizcity?.modules ?? './modules.mjs';
  const file = path.resolve(dir, rel);
  if (!existsSync(file)) throw new CliError('CLI_APP_NOT_FOUND', `no module list ${file}`, { remedy: 'export { modules, migrations } from ./modules.mjs or set package.json "bizcity.modules"', exit: EXIT.USAGE });
  const m = await import(pathToFileURL(file).href);
  return { modules: m.modules ?? [], migrations: m.migrations ?? [] };
}

const byOf = (flags, env) => flags.by ?? env.INSTALLED_BY ?? `cli:${(() => { try { return userInfo().username; } catch { return 'unknown'; } })()}`;
const policyOf = (flags, env) => {
  const p = flags.policy ?? (env.NODE_ENV === 'production' ? 'production' : 'dev');
  if (p !== 'dev' && p !== 'production') throw usage(`--policy ${p}: use dev or production`);
  return p;
};
/** Báo cáo có lỗi ⇒ thao tác KHÔNG đạt (thoát 1), vẫn trả cả báo cáo trong error.details. */
const reportOrFail = (what, rep) => {
  if (rep.errors?.length) throw new CliError('CLI_OPERATION_FAILED', `${what}: ${rep.errors.length} error(s) — ${rep.errors[0]}`, { details: rep });
  return rep;
};

async function local(cmd, pos, flags, env, cwd) {
  const dir = appDir(flags, cwd);
  // cùng kiểm + cùng mã với preflightConfig của @bizcity/server, nhưng TRƯỚC khi nạp module của app: module-sdk đọc cấu hình lõi ngay lúc import (UAR-AT-06)
  if (!env.DATABASE_URL?.trim()) throw new CliError('UAR_CONFIG_MISSING', 'required environment variables are not set', { details: ['DATABASE_URL'], remedy: 'Set DATABASE_URL to the database of this app (migration role). The runner never falls back to a default database.' });
  const [S, app] = await Promise.all([serverOf(dir), appModules(dir)]);
  if (cmd === 'migrate plan' || (cmd === 'migrate apply' && flags['dry-run'])) {
    const pending = await S.pendingMigrationFiles({ migrations: app.migrations });
    return { pending, ...(cmd === 'migrate apply' ? { dryRun: true } : {}) };
  }
  if (cmd === 'migrate apply') return { applied: await S.migrate({ migrations: app.migrations }) };
  // [2026-12-11 05:46 PM Johnny Chu - Chu Hoàng Anh] T09-NO — lệnh instance / module tách khỏi local() (độ phức tạp 19 > 14 của sổ nợ ở 0.8.0-beta.19); cùng hành vi
  if (cmd.startsWith('instance ')) return instanceCmd({ S, cmd, pos, flags, dir, cwd, env });
  if (cmd.startsWith('module ')) return moduleCmd({ S, app, cmd, pos, flags, env });
  throw usage(`unknown command ${cmd}`);
}

// [2026-12-10 11:55 PM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32) — lock của app (bizcity.lock.json) xác định bộ phát hành; không có lock ⇒ chỉ so bản lõi
// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1: instanceCmd tra bảng (export / restore + backup / check / verify), không thêm nhánh vào local()
const fail = (message, details) => new CliError('CLI_OPERATION_FAILED', message, { details });
const INSTANCE_COMMANDS = {
  'instance export': ({ S, lock, file }) => S.exportInstance({ file: file(), lock }),
  'instance restore': ({ S, lock, file, flags }) => S.restoreInstance({ file: file(), lock, allowOtherArtifact: Boolean(flags['allow-other-artifact']) }),
  ...BACKUP_COMMANDS,
};
async function instanceCmd({ S, cmd, pos, flags, dir, cwd, env }) {
  const lockFile = path.join(dir, 'bizcity.lock.json');
  const lock = existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, 'utf8')) : null;
  const file = () => {
    if (pos.length !== 1) throw usage(`${cmd} needs one file`, `bizcity ${cmd} <file.dump>`);
    return path.resolve(cwd, pos[0]);
  };
  return INSTANCE_COMMANDS[cmd]({ S, pkg: pkgOf(dir), cmd, pos, flags, dir, cwd, env, lock, file, usage, fail });
}

async function moduleCmd({ S, app, cmd, pos, flags, env }) {
  const dry = flags['dry-run'] ? { dryRun: true } : {};
  if (cmd === 'module install') {
    const rep = await S.installModules(app.modules, { by: byOf(flags, env), policy: policyOf(flags, env), dryRun: Boolean(flags['dry-run']) });
    return reportOrFail('module install', { ...rep, ...dry });
  }
  if (cmd !== 'module uninstall') throw usage(`unknown command ${cmd}`);
  if (!pos.length) throw usage('module uninstall needs at least one module key', 'bizcity module uninstall <key…>');
  const rep = flags['dry-run'] ? await S.planUninstallModules(app.modules, pos) : await S.uninstallModules(app.modules, pos, { by: byOf(flags, env) });
  return reportOrFail('module uninstall', { ...rep, ...dry });
}

// ── doctor — [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 ──────────────────────────────────────────
async function doctor(pos, flags, env, cwd) {
  if (flags.tim) {
    if (!pos.length) throw usage('doctor --tim needs search words', 'bizcity doctor --tim <words…>');
    const coreDir = findCoreDir(flags, env, path.resolve(cwd, flags.app ?? '.'));
    if (!coreDir) throw new CliError('CLI_CORE_NOT_FOUND', 'no open-silk checkout to search', { remedy: 'pass --core <dir> or set OPENSILK_CORE_DIR', exit: EXIT.USAGE });
    const limit = Number(flags.limit ?? 20);
    if (!Number.isInteger(limit) || limit < 1) throw usage(`--limit ${flags.limit}: use a positive whole number`);
    return tim(coreDir, pos, limit);
  }
  if (pos.length) throw usage(`doctor takes no arguments (got "${pos.join(' ')}")`, 'bizcity doctor [--json]  ·  bizcity doctor --tim <words…>');
  const dir = appDir(flags, cwd);
  let server;
  const ctx = { env, app: dir, corePkg: corePkgOf(dir), coreDir: findCoreDir(flags, env, dir), loadApp: () => appModules(dir), server: () => (server ??= serverOf(dir)) };
  const rel = pkgOf(dir).bizcity?.doctor;
  let extra = [];
  if (rel) {
    const m = await import(pathToFileURL(path.resolve(dir, rel)).href);
    extra = m.CHECKS ?? m.default?.CHECKS ?? [];
    const clash = extra.filter((c) => CORE_CHECKS.some((k) => k.id === c.id)).map((c) => c.id);
    if (clash.length) throw usage(`app check id(s) ${clash.join(', ')} clash with core checks`, `rename them in ${rel} (e.g. "app:<name>")`);
  }
  const rep = await runDoctor(ctx, extra);
  if (!rep.ok) throw new CliError('CLI_DOCTOR_FAILED', `${rep.summary.fail} check(s) failed: ${rep.checks.filter((c) => c.status === 'fail').map((c) => c.id).join(', ')}`, { details: rep });
  return rep;
}

// ── dev link-core — [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 ──────────────────────────────────────────────────────
function devLinkCore(pos, flags, env, cwd) {
  const dir = appDir(flags, cwd);
  if (flags.undo) { if (pos.length) throw usage('dev link-core --undo takes no folder'); return { undo: true, ...unlinkCore({ appDir: dir }) }; }
  const coreDir = pos[0] ?? flags.core ?? env.OPENSILK_CORE_DIR;
  if (!coreDir) throw usage('dev link-core needs the open-silk folder', 'bizcity dev link-core ../open-silk');
  return linkCore({ appDir: dir, coreDir: path.resolve(cwd, coreDir), env });
}

// ── uif check — [2026-12-10 06:47 PM Johnny Chu - Chu Hoàng Anh] UIF-CLI-1: bộ kiểm UIF cho app chạy từ gói đã cài (trước chỉ có ở tools/ của open-silk) ──
function uifCheck(pos, flags, env, cwd) {
  if (pos.length) throw usage(`uif check takes no arguments (got "${pos.join(' ')}")`, 'bizcity uif check [--app <dir>] [--strict]');
  const dir = path.resolve(cwd, flags.app ?? '.'); // không đòi package.json: bộ kiểm chỉ đọc mã + tệp khai
  if (!existsSync(dir)) throw usage(`no folder ${dir}`, 'pass --app <dir>');
  const res = uifRun(dir, { strict: !!flags.strict, platformDir: flags.platform ? path.resolve(cwd, flags.platform) : env.BIZCITY_PLATFORM_DIR });
  const data = { app: dir, ok: res.ok, total: res.total, fresh: res.fresh, fails: res.fails, skips: res.skips, found: res.found, lines: res.lines, summary: uifSummary(res) };
  if (flags.write) {
    try { data.written = uifWriteLedger(dir, res, { allowIncrease: !!flags['allow-increase'] }); }
    catch (e) { throw new CliError(e.code ?? 'UIF_LEDGER_WOULD_GROW', e.message, { remedy: 'move the new writes through recordItemSteps, or add --allow-increase with the owner\'s approval' }); }
    return data;
  }
  if (!res.ok) throw new CliError('CLI_UIF_FAILED', data.summary, { details: data });
  return data;
}

// ── upgrade plan — [2026-12-15 11:14 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02a: không ghi gì vào app; --out chỉ được ngoài thư mục app (UIU-AT-01) ──
function upgradePlanCmd(pos, flags, env, cwd) {
  if (pos.length) throw usage(`upgrade plan takes no arguments (got "${pos.join(' ')}")`, 'bizcity upgrade plan [--app <dir>] [--to <version>] [--platform <dir>]');
  const dir = appDir(flags, cwd);
  const plan = upgradePlan({ appDir: dir, to: flags.to, ...upgradeInputs(flags, env, cwd) });
  if (flags.out) {
    const out = path.resolve(cwd, flags.out);
    const rel = path.relative(dir, out);
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw usage(`--out ${out} is inside the app folder; the plan never writes into the app`, 'write it elsewhere, e.g. --out ../plan.json');
    writeFileSync(out, `${JSON.stringify(plan, null, 2)}\n`);
    plan.written = out;
  }
  return plan;
}

// ── upgrade apply / rollback — [2026-12-16 08:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02c ──
function upgradeInputs(flags, env, cwd) {
  const at = (v) => (v ? path.resolve(cwd, v) : undefined);
  return { platformDir: at(flags.platform ?? env.BIZCITY_PLATFORM_DIR), releaseDir: at(flags.release), coreDir: at(flags.core ?? env.OPENSILK_CORE_DIR) };
}
function planArg(cmd, pos, flags, cwd) {
  const plans = [].concat(flags.plan ?? []); // --plan lặp được (phase scoreboard); apply / rollback nhận đúng một
  if (pos.length || plans.length !== 1) throw usage(`${cmd} needs one --plan <file> and takes no other arguments`, `bizcity upgrade plan --release <folder> --core <open-silk> --out ../plan.json && bizcity ${cmd} --plan ../plan.json`);
  return readPlanFile(path.resolve(cwd, plans[0]));
}
function upgradeApplyCmd(pos, flags, env, cwd) {
  const plan = planArg('upgrade apply', pos, flags, cwd);
  const r = upgradeApply({ appDir: appDir(flags, cwd), plan, ...upgradeInputs(flags, env, cwd) });
  if (flags.receipt) r.receipt = writeReceipt(flags, cwd, applyReceipt({ plan, result: r })); // [2026-12-17 12:10 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b — Idempotency
  return r;
}
function upgradeRollbackCmd(pos, flags, env, cwd) {
  return upgradeRollback({ appDir: appDir(flags, cwd), plan: planArg('upgrade rollback', pos, flags, cwd) });
}

// ── tool — [2026-12-16 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-04a ──
const TOOL_CLI_FLAGS = ['app', 'platform', 'json', 'release', 'receipt'];
function toolRunCmd(pos, flags, env, cwd) {
  const [opId, ...rest] = pos;
  if (!opId) throw usage('tool run needs an operation', 'bizcity tool list');
  const own = Object.fromEntries(Object.entries(flags).filter(([k]) => !TOOL_CLI_FLAGS.includes(k)));
  const r = runOperation({ appDir: appDir(flags, cwd), opId, positional: rest, flags: own, env, platformDir: flags.platform ? path.resolve(cwd, flags.platform) : undefined, release: flags.release });
  if (['UNAVAILABLE', 'UNSUPPORTED', 'FAILED'].includes(r.status)) throw new CliError(`UIU_TOOL_${r.status}`, `${opId}: ${r.status} — ${r.note}`, { remedy: r.status === 'UNAVAILABLE' ? 'clone or fetch bizcity-platform next to the app, or pass --platform <dir>' : undefined, details: r });
  if (flags.receipt) r.receipt = writeReceipt(flags, cwd, toolReceipt({ appDir: appDir(flags, cwd), appName: pkgOf(appDir(flags, cwd)).name, result: r })); // [2026-12-16 11:53 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b — biên nhận cho phase scoreboard
  return r;
}
/** Ghi biên nhận NGOÀI thư mục app (trong app ⇒ lỗi dùng, thoát 2). */
function writeReceipt(flags, cwd, receipt) {
  const dir = appDir(flags, cwd); const out = path.resolve(cwd, flags.receipt);
  const rel = path.relative(dir, out);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw usage(`--receipt ${out} is inside the app folder; a receipt never writes into the app`, 'write it elsewhere, e.g. --receipt ../silk-check.json');
  writeFileSync(out, `${JSON.stringify(receipt, null, 2)}\n`);
  return out;
}
function toolListCmd(pos, flags, env, cwd) {
  if (pos.length) throw usage('tool list takes no arguments');
  return toolList({ appDir: appDir(flags, cwd), env, platformDir: flags.platform ? path.resolve(cwd, flags.platform) : undefined });
}

// ── release check — [2026-12-16 12:04 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07a ──
const appSpec = (cwd) => (spec) => { const { dir, ref } = parseApp(spec); return `${path.resolve(cwd, dir)}${ref ? `@${ref}` : ''}`; };
function releaseCheckCmd(pos, flags, env, cwd) {
  if (pos.length) throw usage('release check takes no arguments', 'bizcity release check --core <open-silk> --release <folder> [--apps ../open-ketoan@origin/dev] [--out ../release-report.json]');
  const coreDir = findCoreDir(flags, env, cwd);
  if (!coreDir) throw new CliError('CLI_CORE_NOT_FOUND', 'release check runs on an open-silk checkout', { remedy: 'pass --core <dir> or set OPENSILK_CORE_DIR', exit: EXIT.USAGE });
  const apps = String(flags.apps ?? '').split(',').filter(Boolean).map(appSpec(cwd));
  const report = releaseCheck({ coreDir, releaseDir: flags.release ? path.resolve(cwd, flags.release) : undefined, apps, env, toolVersion: CLI_VERSION });
  if (flags.out) writeFileSync(path.resolve(cwd, flags.out), `${JSON.stringify(report, null, 2)}\n`);
  const open = report.checks.filter((c) => c.status !== 'pass').length;
  if (open) throw new CliError('UIU_RELEASE_NOT_READY', `${open} of ${report.checks.length} release steps did not pass — not ready`, { remedy: 'fix or run the steps listed above; SKIP is never PASS', details: report });
  return report;
}

// ── migrate meta — [2026-12-17 09:22 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b ──
const META_USAGE = 'bizcity migrate meta [--dir <folder>,…] [--strict] [--from 0.9.3 --to 0.9.5] [--write [--since 0.9.5 | --from-tags]]';
function migrationDirs(flags, env, cwd) {
  if (typeof flags.dir === 'string') return flags.dir.split(',').filter(Boolean).map((d) => path.resolve(cwd, d));
  const coreDir = findCoreDir(flags, env, cwd);
  if (!coreDir) throw usage('no migration folder: pass --dir, or run in an open-silk checkout', META_USAGE);
  return CORE_MIGRATION_DIRS.map((d) => path.join(coreDir, d));
}
const releasedOf = (dir) => { const tags = stableTags(dir); return { tags, released: tags === null ? undefined : latestRelease(tags) }; };
const bareVersion = (v) => (typeof v === 'string' ? v.replace(/^v/, '') : v);
function metaWrite(dirs, flags) {
  const results = dirs.map((d) => { const r = releasedOf(d); return { kind: 'write', ...writeMigrationMeta(d, { since: bareVersion(flags.since), fromTags: flags['from-tags'] === true, released: r.released ?? null, tags: r.tags }) }; });
  if (results.some((r) => !r.written)) throw usage(renderMigrationMeta({ results }), META_USAGE);
  return results;
}
function metaRange(dirs, flags) {
  if (flags.from === undefined && flags.to === undefined) return [];
  if (typeof flags.from !== 'string' || typeof flags.to !== 'string') throw usage('--from and --to go together', META_USAGE);
  return dirs.map((d) => ({ kind: 'range', from: bareVersion(flags.from), to: bareVersion(flags.to), ...migrationRange(d, bareVersion(flags.from), bareVersion(flags.to)) }));
}
function migrateMetaCmd(pos, flags, env, cwd) {
  if (pos.length) throw usage('migrate meta takes no arguments', META_USAGE);
  const dirs = migrationDirs(flags, env, cwd);
  const written = flags.write === true ? metaWrite(dirs, flags) : [];
  const checks = dirs.map((d) => ({ kind: 'check', ...checkMigrationMeta(d, { released: releasedOf(d).released, strict: flags.strict === true }) }));
  const data = { results: [...written, ...checks, ...metaRange(dirs, flags)] };
  const bad = checks.reduce((n, r) => n + r.errors.length, 0);
  if (bad) throw new CliError('UIU_MIGRATION_META_INVALID', `${bad} migration metadata problem(s)\n${renderMigrationMeta(data)}`, { remedy: 'fix the files listed above; a released migration is never edited — add a new one', details: data });
  return data;
}

// ── phase close-check — [2026-12-16 01:24 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05b ──
const readJsonOrNull = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const parseOrNull = (text) => { try { return JSON.parse(text); } catch { return null; } };
const CLOSE_USAGE = 'bizcity phase close-check PHASE-009 --cohort <frozen cohort.json> --evidence <ledger folder with runs/> --release-report <release check report.json> [--core <open-silk>] [--platform <dir>] [--out <file>]';
/** Đầu vào chung của close-check và scoreboard: chạy intake.gate ghim trên cohort, đọc báo cáo release check, dựng kết quả đóng phase. */
function closureOf({ cmd, usageLine, pos }, flags, env, cwd) {
  if (pos.length !== 1 || typeof flags.cohort !== 'string' || typeof flags.evidence !== 'string') throw usage(`phase ${cmd} needs the phase, --cohort and --evidence`, usageLine);
  const coreDir = findCoreDir(flags, env, cwd);
  if (!coreDir) throw new CliError('CLI_CORE_NOT_FOUND', `phase ${cmd} runs on an open-silk checkout`, { remedy: 'pass --core <dir> or set OPENSILK_CORE_DIR', exit: EXIT.USAGE });
  const cohortFile = path.resolve(cwd, flags.cohort);
  const run = runOperation({ appDir: coreDir, opId: 'intake.gate', positional: [cohortFile, path.resolve(cwd, flags.evidence)], env, platformDir: flags.platform ? path.resolve(cwd, flags.platform) : undefined });
  const prov = provenanceOf(coreDir);
  const cohort = readJsonOrNull(cohortFile); const intake = parseOrNull(run.output);
  const closure = phaseClosure({
    phase: pos[0], cohort, intake,
    release: typeof flags['release-report'] === 'string' ? readJsonOrNull(path.resolve(cwd, flags['release-report'])) : null,
    coreCommit: prov.core_commit, profileDigest: prov.source_profile_digest,
  });
  return { closure, cohort, intake, intakeRun: { status: run.status, pin: run.pin, via: run.via } };
}
function phaseCloseCmd(pos, flags, env, cwd) {
  const { closure, intakeRun } = closureOf({ cmd: 'close-check', usageLine: CLOSE_USAGE, pos }, flags, env, cwd);
  const out = { ...closure, intake_run: intakeRun };
  if (flags.out) writeFileSync(path.resolve(cwd, flags.out), `${JSON.stringify(out, null, 2)}\n`);
  if (!out.eligible) throw new CliError('UIU_PHASE_NOT_CLOSABLE', `${out.phase} is not eligible for closure`, { remedy: 'every gate must be PASS; UNKNOWN, SKIP or a missing report never is', details: out });
  return out;
}

// [2026-12-16 02:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09a — bảng chỉ số máy sinh; báo cáo, thoát 0 (cổng đóng phase vẫn là close-check)
const SCOREBOARD_USAGE = 'bizcity phase scoreboard PHASE-009 --cohort <frozen cohort.json> --evidence <ledger folder with runs/> [--plan <upgrade plan.json>]… [--tool-receipt <silk.check receipt.json>]… [--app-ledger <app>/.bizcity/evidence]… [--apply-receipt <upgrade apply receipt.json>]… [--release-report <file>] [--core <open-silk>] [--platform <dir>] [--out <file>]';
// [2026-12-20 09:13 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 — --cohort là bảng chỉ số PHASE-009 (biên nhận); không có --cohort ⇒ bảng điểm chung của mọi phase (scoreboard.json + checklist + kết quả test)
async function phaseBoardCmd(pos, flags, cwd) {
  try { return await phaseBoard(pos, flags, cwd); } catch (e) {
    if (e instanceof BoardError) throw new CliError(e.code, e.message, { remedy: e.remedy, exit: e.usage ? EXIT.USAGE : EXIT.FAILED });
    throw e;
  }
}
function phaseScoreboardCmd(pos, flags, env, cwd) {
  if (flags.cohort === undefined) return phaseBoardCmd(pos, flags, cwd);
  // [2026-12-16 11:31 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b — --plan lặp được: một biên nhận `upgrade plan --out` cho mỗi app
  const plans = planReceipts([].concat(flags.plan ?? []).map((f) => ({ file: f, plan: readJsonOrNull(path.resolve(cwd, f)) })));
  const tools = toolReceipts([].concat(flags['tool-receipt'] ?? []).map((f) => ({ file: f, receipt: readJsonOrNull(path.resolve(cwd, f)) })));
  const base = closureOf({ cmd: 'scoreboard', usageLine: SCOREBOARD_USAGE, pos }, flags, env, cwd);
  // [2026-12-17 12:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-09b — --app-ledger lặp được: hồi quy theo ca, kiểm và so lại bằng bizcity-evidence của bản lõi
  const regressions = [].concat(flags['app-ledger'] ?? []).map((d) => ledgerRegression(findCoreDir(flags, env, cwd), path.resolve(cwd, d)));
  const applies = applyReceipts([].concat(flags['apply-receipt'] ?? []).map((f) => ({ file: f, receipt: readJsonOrNull(path.resolve(cwd, f)) })));
  const out = phaseScoreboard({ ...base, plans, tools, regressions, applies });
  if (flags.out) writeFileSync(path.resolve(cwd, flags.out), `${JSON.stringify(out, null, 2)}\n`);
  return out;
}

// ── lệnh của app (D3) ─────────────────────────────────────────────────────────────
async function appCommands(flags, cwd) {
  const dir = path.resolve(cwd, flags.app ?? '.');
  if (!existsSync(path.join(dir, 'package.json'))) return null;
  const rel = pkgOf(dir).bizcity?.cli;
  if (!rel) return null;
  const m = await import(pathToFileURL(path.resolve(dir, rel)).href);
  const cmds = m.commands ?? m.default?.commands ?? {};
  for (const name of Object.keys(cmds)) if (CORE_COMMANDS.includes(name) || CORE_COMMANDS.some((c) => c.startsWith(`${name} `))) throw usage(`app command "${name}" shadows a core command`, `rename it in ${rel}`);
  return { dir, cmds };
}

const match = (pos, names) => {
  for (let n = Math.min(3, pos.length); n >= 1; n -= 1) { const c = pos.slice(0, n).join(' '); if (names.includes(c)) return { cmd: c, rest: pos.slice(n) }; }
  return null;
};

// [2026-12-11 05:46 PM Johnny Chu - Chu Hoàng Anh] T09-NO — lệnh có đúng một cách in: tra bảng thay vì thêm `if` vào render() (độ phức tạp 47 > 44 của sổ nợ ở 0.8.0-beta.19)
const RENDER = {
  'version': (data) => `bizcity ${data.cli} · core ${data.core ?? '(no @bizcity/server installed here)'} · node ${data.node}`,
  'uif check': (data) => data.written ? `wrote bizcity.uif-no.json: ${data.written.total} violation(s) in the ledger` : [...data.lines, data.summary].join('\n'),
  'template list': (data) => data.templates.length ? data.templates.map((t) => `${t.ok ? '✓' : '✗'} ${String(t.id).padEnd(20)} ${String(t.version ?? '').padEnd(8)} core ${t.coreRange ?? '?'}  ${t.dir}`).join('\n') : 'no templates',
  'template check': (data) => `✓ ${data.id}@${data.version}: ${data.files} file(s), digest matches, core ${data.core} fits ${data.coreRange}`,
  'template digest': (data) => `${data.digest}${data.written ? '  (written to bizcity.template.json)' : data.digest === data.previous ? '  (matches the manifest)' : '  (differs from the manifest — --write to store it)'}`,
  'template create': (data) => [`${data.dryRun ? 'plan (dry run, nothing written)' : 'created'}: ${data.template}@${data.version} → ${data.to}`, ...data.files.map((f) => `  ${f.file}${f.render ? '   (params filled)' : ''}`), '  bizcity.template.lock.json   (where it came from)'].join('\n'),
  'upgrade plan': (data) => renderPlan(data),
  'upgrade apply': (data) => renderApply(data),
  'upgrade rollback': (data) => renderApply(data),
  'tool list': (data) => renderTool(data),
  'release check': (data) => renderRelease(data),
  'migrate meta': (data) => renderMigrationMeta(data),
  'phase close-check': (data) => renderClosure(data),
  'phase scoreboard': (data) => (data.schema ? renderScoreboard(data) : renderBoard(data)),
  'tool run': (data) => renderTool(data),
  'module new': (data) => [`created ${data.dir} (${data.id}, requires core ${data.requiresCore})`, ...data.files.map((f) => `  ${f}`), 'next:', ...data.next.map((n) => `  ${n}`)].join('\n'),
  'module check': (data) => [`module check ${data.module?.id ?? data.dir}: PASS`, ...data.warnings.map((w) => `  ⚠ ${w}`)].join('\n'),
  'repair list': (data) => data.recipes.length ? data.recipes.map((r) => `${r.risk} ${r.id}@${r.version}  fixes ${r.matchChecks.join(', ')}  changes ${r.mutates.join(', ')}  (${r.permission})`).join('\n') : 'no repair recipes',
  'repair apply': (data) => `${data.state} ${data.recipeId}: ${data.before.count} → ${data.after?.count ?? '?'} finding(s) (re-checked on ${data.instance})`,
  'module list': (data) => data.modules.map((m) => `${m.enabled ? '●' : '○'} ${m.key.padEnd(24)} ${m.version.padEnd(14)} installed ${m.installed ?? '—'}${m.requiredBy.length ? `  needed by ${m.requiredBy.join(', ')}` : ''}`).join('\n'),
  'status': (data) => `${data.state ?? 'ok'} — ${Object.entries(data.checks ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}`,
  'instance export': (data) => `exported ${Object.keys(data.rows).length} table(s), ${Object.values(data.rows).reduce((a, n) => a + n, 0)} row(s) → ${data.dump.file} (+ .manifest.json, sha256 ${data.dump.sha256.slice(0, 12)})`,
  ...BACKUP_RENDER,
  'instance restore': (data) => `restored ${data.restoredTables} table(s), ${data.restoredRows} row(s); schema and row counts match the export${data.artifactDiff.length ? `\n  other artifact: ${data.artifactDiff.join('; ')}` : ''}\nnext: bizcity migrate apply (with APP_RUNTIME_ROLE) to grant the runtime role`,
};

function render(cmd, data) {
  if (Object.hasOwn(RENDER, cmd)) return RENDER[cmd](data);
  if (cmd === 'doctor' && data.tool) return [`tim-loi "${data.query}" — open-silk${data.core_head ? ` @ ${data.core_head}` : ''}: ${data.total} result(s)`, ...data.items.map((it) => `  ${it.kind.padEnd(9)} ${it.name}${it.title ? ` — ${it.title}` : ''}   ${it.file}:${it.line}${it.import ? `\n            ${it.import}` : ''}`)].join('\n');
  if (cmd === 'doctor') return printDoctor(data);
  if (cmd === 'repair plan') return data.plan
    ? [`${data.state} ${data.plan.recipeId} (${data.plan.risk}) for ${data.recheck}: ${data.plan.before.count} finding(s) — ${data.plan.before.sample.join(', ')}`, `  will change: ${data.mutates.join(', ')}`, `  expires ${data.plan.expiresAt}`, `  ${data.applicable ? 'apply with: bizcity repair apply <plan file>' : 'cannot be applied here (risk or permission) — plan only'}`].join('\n')
    : `${data.state}${data.reason ? ` — ${data.reason}` : ''}`;
  if (cmd === 'dev link-core' && data.undo) return data.restored.length || data.reinstalled.length ? [...data.restored.map((r) => `restored ${r.name} ${r.version ?? ''}`), ...data.reinstalled.map((n) => `${n}: already reinstalled`)].join('\n') : data.note;
  if (cmd === 'dev link-core') return [`linked to ${data.core}`, ...data.linked.map((l) => `  ${l.name} ${l.from ?? '?'} → ${l.to} (local)`), ...data.already.map((n) => `  ${n} already linked`), data.note].join('\n');
  if (cmd === 'migrate plan' || data?.pending) return data.pending.length ? `${data.pending.length} migration(s) pending:\n  ${data.pending.join('\n  ')}` : 'no pending migrations';
  if (cmd === 'migrate apply') return `applied ${data.applied.length} migration(s)`;
  return JSON.stringify(data, null, 2);
}

// [2026-12-15 11:58 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-02a — lệnh tại chỗ có cùng chữ ký tra bảng (thêm lệnh không làm main() phức tạp thêm, bizcity_code_quality@1)
const LOCAL_HANDLERS = {
  'uif check': (rest, flags, env, cwd) => uifCheck(rest, flags, env, cwd),
  'module check': (rest, flags, env, cwd) => moduleCheckCmd(rest, flags, cwd),
  'dev link-core': (rest, flags, env, cwd) => devLinkCore(rest, flags, env, cwd),
  'upgrade plan': (rest, flags, env, cwd) => upgradePlanCmd(rest, flags, env, cwd),
  'upgrade apply': (rest, flags, env, cwd) => upgradeApplyCmd(rest, flags, env, cwd),
  'upgrade rollback': (rest, flags, env, cwd) => upgradeRollbackCmd(rest, flags, env, cwd),
  'tool list': (rest, flags, env, cwd) => toolListCmd(rest, flags, env, cwd),
  'release check': (rest, flags, env, cwd) => releaseCheckCmd(rest, flags, env, cwd),
  'migrate meta': (rest, flags, env, cwd) => migrateMetaCmd(rest, flags, env, cwd),
  'phase close-check': (rest, flags, env, cwd) => phaseCloseCmd(rest, flags, env, cwd),
  'phase scoreboard': (rest, flags, env, cwd) => phaseScoreboardCmd(rest, flags, env, cwd),
  'tool run': (rest, flags, env, cwd) => toolRunCmd(rest, flags, env, cwd),
};

/** Chạy một lệnh; trả mã thoát. `io.stdout / io.stderr` nhận chuỗi. */
// [2026-12-26 12:15 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR — `io.isTTY`: stdout là terminal của người (mặc định đọc process.stdout); io tự dựng không có ⇒ coi như không TTY.
export async function main(argv, io = { env: process.env, cwd: process.cwd(), stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s), isTTY: Boolean(process.stdout.isTTY) }) {
  const env = io.env ?? process.env; const cwd = io.cwd ?? process.cwd();
  const json = argv.includes('--json');
  let cmd = argv.filter((a) => !a.startsWith('--')).slice(0, 2).join(' ');
  try {
    const { flags, pos } = parseArgs(argv);
    // [2026-12-07 06:41 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — `bizcity --version` / `bizcity version`: trước đây in hướng dẫn và thoát 2 (app dùng CLI phải gọi `help` để biết CLI có cài)
    if (flags.version && !pos.length) pos.push('version');
    if (!pos.length || pos[0] === 'help' || flags.help) {
      io.stdout(`${USAGE}\n`);
      return pos[0] === 'help' || flags.help ? EXIT.OK : EXIT.USAGE;
    }
    let data;
    const core = match(pos, CORE_COMMANDS);
    if (core) {
      cmd = core.cmd;
      if (cmd === 'version') data = { cli: CLI_VERSION, core: corePkgOf(path.resolve(cwd, flags.app ?? '.'))?.version ?? null, node: process.version };
      else if (Object.hasOwn(LOCAL_HANDLERS, cmd)) data = await LOCAL_HANDLERS[cmd](core.rest, flags, env, cwd);
      else if (cmd === 'doctor') data = await doctor(core.rest, flags, env, cwd);
      else if (cmd === 'status') data = await status(flags, env);
      else if (cmd === 'module new') data = moduleNew({ appDir: appDir(flags, cwd), key: core.rest[0], label: flags.label, id: flags.id, owner: flags.owner, into: flags.into, coreVersion: corePkgOf(path.resolve(cwd, flags.app ?? '.'))?.version });
      else if (cmd.startsWith('template ')) {
        const coreDir = findCoreDir(flags, env, path.resolve(cwd, flags.app ?? '.'));
        if (!coreDir) throw new CliError('CLI_CORE_NOT_FOUND', 'no open-silk checkout with templates', { remedy: 'pass --core <dir> or set OPENSILK_CORE_DIR', exit: EXIT.USAGE });
        data = await template(cmd.slice('template '.length), core.rest, flags, { coreDir, cwd, by: flags.by ?? '' });
      }
      else if (REPAIR_ACTIONS[cmd]) data = await repairRemote(cmd, core.rest, flags, env, cwd);
      else if (REMOTE_ACTIONS[cmd]) data = await remoteAction(cmd, core.rest, flags, env);
      else data = await local(cmd, core.rest, flags, env, cwd);
    } else {
      const app = await appCommands(flags, cwd);
      const hit = app && match(pos, Object.keys(app.cmds));
      if (!hit) throw usage(`unknown command "${pos.join(' ')}"`, 'bizcity help');
      cmd = hit.cmd;
      data = await app.cmds[cmd].run({ args: hit.rest, flags, env, app: app.dir });
    }
    io.stdout(json ? `${JSON.stringify({ ok: true, command: cmd, data })}\n` : `${render(cmd, data)}\n`);
    // [2026-12-26 12:15 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR — sau báo cáo doctor đạt sạch: một lần dòng lời mời (không đổi báo cáo / mã thoát / --json)
    if (cmd === 'doctor' && !flags.tim) { const extra = supportText({ rep: data, json, isTTY: Boolean(io.isTTY), env }); if (extra) io.stdout(extra); }
    return EXIT.OK;
  } catch (e) {
    const err = e instanceof CliError ? e
      : e?.name === 'EnvError' ? new CliError('CLI_CONFIG_INVALID', e.message, { remedy: 'fix the environment variables named in the message' })
      : new CliError(typeof e?.code === 'string' ? e.code : 'CLI_ERROR', e?.message ?? String(e), { remedy: e?.remedy || undefined, details: (Array.isArray(e?.details) && e.details.length) || (e?.details && typeof e.details === 'object' && !Array.isArray(e.details)) ? e.details : undefined, exit: typeof e?.exit === 'number' ? e.exit : undefined }); // [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3: lỗi của link-core / module-new mang mã thoát riêng (2 = dùng sai)
    const error = { code: err.code, message: err.message, ...(err.remedy ? { remedy: err.remedy } : {}), ...(err.details === undefined ? {} : { details: err.details }) };
    if (json) io.stdout(`${JSON.stringify({ ok: false, command: cmd || null, error })}\n`);
    else {
      if (err.code === 'CLI_DOCTOR_FAILED') io.stdout(`${printDoctor(err.details)}\n`);
      else if (err.code === 'UIU_RELEASE_NOT_READY') io.stdout(`${renderRelease(err.details)}\n`); // đủ bảy bước, rồi dòng lỗi
      else if (err.code === 'UIU_PHASE_NOT_CLOSABLE') io.stdout(`${renderClosure(err.details)}\n`); // từng cổng + lý do, rồi dòng lỗi
      else if (err.code === 'CLI_UIF_FAILED') io.stdout(`${err.details.lines.join('\n')}\n`); // đủ từng cổng, rồi dòng lỗi // báo cáo đầy đủ, rồi dòng lỗi
      else if (err.code === 'CLI_OPERATION_FAILED' && err.details?.errors?.length > 1) io.stdout(`${[...err.details.errors.map((x) => `  ✘ ${x}`), ...(err.details.warnings ?? []).map((w) => `  ⚠ ${w}`)].join('\n')}\n`); // đủ mọi lỗi, không chỉ lỗi đầu
      io.stderr(`✘ ${err.code}: ${err.message}${err.remedy ? `\n  → ${err.remedy}` : ''}\n`);
    }
    return err.exit ?? EXIT.FAILED;
  } finally {
    for (const S of loadedServers) await S.closeDatabase?.().catch(() => {});
    loadedServers.clear();
  }
}
