// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-13 02:22 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-03 — một điểm vào `bizcity-test`: plan (không chạm CSDL) · run · inspect · chạy lại mẻ (luôn là lượt một phần)
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { runDir, sha256Of, verifyRun, type Problem } from '../evidence/index.js';
import type { BatchResult } from './aggregate.js';
import { loadConfig, type RunnerConfig } from './config.js';
import { adminUrl, dropRun } from './isolate.js';
import { buildPlan, confirmDiscovery, selectBatches, testDigest, type TestPlan } from './plan.js';
import { prioritizePlan, readTrustSilks } from './priority.js';
import type { PlanShadow } from './plan-memory.js';
import { changedFiles, shadowPlan, shadowSelect, type ShadowChange } from './shadow.js';
import { areaDigest, diskScan, fileHasher, impactOf, impactRoots, reachOf, readBlobIds, readWorkspace } from './impact.js';
import { shadowReport, type SelectRun, type ShadowReport } from './shadow-report.js';
import { selectPlan } from './select.js';
import { runPlan, type RunOptions, type RunOutcome } from './run.js';
import { findReuse, isHit, keyOf, reuseBlockedBy, reuseStats } from './reuse.js';

const HELP = `bizcity-test — run an app's tests with a bounded pool, one database per batch and recorded evidence

  bizcity-test plan    [--config bizcity.test.json] [--prioritize] [--shadow-since REF [--impact]] [--json]
  bizcity-test run     [--config …] [--workers N] [--prioritize] [--shadow-since REF [--impact [--select]]] [--fingerprint] [--reuse | --reuse-check] [--profile NAME] [--fail-fast] [--batch N … --retry-of RUN_ID]
  bizcity-test inspect --run-id RUN_ID [--require-full] [--config …]
  bizcity-test shadow  [--json] [--config …]   what the recorded shadow runs say about the selection
  bizcity-test clean   --run-id RUN_ID [--config …]   drop databases a killed run left behind

Database apps need TEST_DATABASE_URL (a test server). DATABASE_URL is never used.
--prioritize runs files named by the repo's Trust Silks (docs/silk, kind trust) first; every file still runs.
--shadow-since REF records which files the Trust Silks would pick for the change since REF; every file still runs,
  and the run reports the failing files the proposal would have deferred (shadow_missed).
--impact (with --shadow-since) adds the impact area derived from the code (imports, path literals, @bizcity-impact tags);
  a lockfile / package.json / tsconfig / SQL / runner change proposes the full scope.
--select (with --shadow-since --impact) runs only the proposed files. The others are UNKNOWN, so the run is never a PASS
  (exit 3 when every selected file passed). A proposal that is not confident, or a global change, runs the full scope.
shadow counts a run only when it ran every file, the proposal used --impact, was confident and did not fall back to full;
  with no failing file the missed rate is UNKNOWN, not 0. Each --select run is paired with a full run of the same clean commit.
--fingerprint records per batch the digest of its test files and of every repo file they reach (source_digest);
  a batch whose area is not fully known gets no source digest and can never be reused.
--reuse (implies --fingerprint) does not run a batch whose fingerprint matches a verified passing child run on a clean
  tree, when no run with that fingerprint ever failed; such files are REUSED_VERIFIED and the run is never a full PASS.
--reuse-check runs every batch, then compares the ones --reuse would have skipped with their earlier result; a different
  result is a false hit, and --reuse stays off in this ledger until a later --reuse-check finds none.
Exit code: 0 PASS · 1 not PASS · 2 the command could not run · 3 selected files passed, the rest unknown. A release gate uses inspect --require-full.`;

const OPTIONS = {
  config: { type: 'string', default: 'bizcity.test.json' }, workers: { type: 'string', default: '1' }, profile: { type: 'string' },
  'fail-fast': { type: 'boolean' }, batch: { type: 'string', multiple: true }, 'retry-of': { type: 'string' }, 'run-id': { type: 'string' },
  root: { type: 'string' }, prioritize: { type: 'boolean' }, 'shadow-since': { type: 'string' }, impact: { type: 'boolean' }, select: { type: 'boolean' }, fingerprint: { type: 'boolean' }, reuse: { type: 'boolean' }, 'reuse-check': { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean' }, 'require-full': { type: 'boolean' },
} as const;

type Values = ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>['values'];
interface App { config: RunnerConfig; appDir: string; root: string }

function appOf(values: Values): App {
  const file = path.resolve(values.config);
  const config = loadConfig(file);
  const appDir = path.resolve(path.dirname(file), config.dir);
  const git = spawnSync('git', ['-C', appDir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true });
  const root = values.root ?? process.env.BIZCITY_EVIDENCE_DIR ?? path.join(git.status === 0 ? git.stdout.trim() : appDir, '.bizcity', 'evidence');
  return { config, appDir, root: path.resolve(root) };
}

// [2026-12-17 09:19 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — --prioritize: Trust Silk của chính repo xếp thứ tự; kiểm phạm vi trên kế hoạch gốc trước khi xếp
function repoOf(appDir: string): { repoRoot: string; prefix: string } {
  const git = spawnSync('git', ['-C', appDir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true });
  const repoRoot = git.status === 0 ? path.resolve(git.stdout.trim()) : appDir;
  return { repoRoot, prefix: path.relative(repoRoot, appDir).split(path.sep).join('/') };
}

function planOf(app: App, prioritize?: boolean, shadowSince?: string, impact?: boolean): TestPlan {
  const plan = buildPlan(app.appDir, app.config);
  confirmDiscovery(app.appDir, app.config, plan);
  if (!prioritize && !shadowSince) return plan;
  const { repoRoot, prefix } = repoOf(app.appDir);
  const silks = readTrustSilks(repoRoot);
  const ordered = prioritize ? prioritizePlan(plan, app.config, silks, prefix) : plan;
  // [2026-12-18 01:29 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 — chọn bóng: chỉ ghi đề xuất, không đổi tệp / mẻ
  if (!shadowSince) return ordered;
  const change: ShadowChange = { since: shadowSince, ...changedFiles(repoRoot, shadowSince), ignore: app.config.shadowIgnore };
  // [2026-12-19 06:07 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — --impact: vùng ảnh hưởng suy từ mã (chỉ đề xuất; lượt vẫn chạy đủ)
  // [2026-12-19 07:10 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b — gốc = tệp test + verifier mà Trust Silk nêu
  if (impact) {
    // [2026-12-19 07:22 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-5a — đo thời gian phân tích (gồm đọc cây git) để ghi vào plan.json
    const t0 = performance.now();
    const roots = impactRoots(plan.files.map((f) => (prefix ? `${prefix}/${f}` : f)), silks.flatMap((s) => s.refs), repoRoot);
    change.impact = impactOf(reachOf(repoRoot, roots, diskScan(repoRoot)), change.files);
    change.analysisMs = performance.now() - t0;
  }
  return shadowPlan(ordered, shadowSelect(plan.files, silks, prefix, change));
}

function printPriority({ priority: p }: TestPlan): void {
  if (!p) return;
  console.log(`priority: ${p.ranked.length} file(s) moved forward by ${p.silks.length} Trust Silk(s); ${p.refs_outside_plan} Silk ref(s) are not test files of this plan`);
  for (const r of p.ranked.slice(0, 10)) console.log(`  ${r.score} ${r.file} ← ${r.reasons.join(', ')}`);
}

// [2026-12-18 01:29 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 — in đề xuất chọn bóng; không tự tin khi có tệp đổi không Silk nào nêu
function printShadow({ shadow: s }: TestPlan): void {
  if (!s) return;
  console.log(`shadow since ${s.since} (${s.since_commit.slice(0, 12)}): ${s.changed.length} changed file(s) · would run ${s.impacted.length} · would defer ${s.deferred}${shadowDoubt(s)}`);
  // [2026-12-19 06:09 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — tối đa 3 lý do mỗi tệp (--json có đủ)
  for (const i of s.impacted.slice(0, 10)) console.log(`  run ${i.file} ← ${i.reasons.slice(0, 3).join(', ')}${moreOf(i.reasons.length, 3)}`);
  for (const u of s.unmapped.slice(0, 5)) console.log(`  unmapped ${u}`);
  if (s.analysis_ms !== undefined) console.log(`  impact analysis ${s.analysis_ms} ms (${s.analyzer}) · ${s.broad} test file(s) always run (broad)`);
  if (s.ignored.length || s.pin_only.length) console.log(`  ${s.ignored.length} changed file(s) ignored by shadowIgnore · ${s.pin_only.length} Silk(s) only re-pinned`);
}

const moreOf = (n: number, shown: number): string => (n > shown ? ` (+${n - shown})` : '');

function shadowDoubt(s: PlanShadow): string {
  if (s.fallback === 'full') return ` · FULL: ${s.global?.[0]?.file} (${s.global?.[0]?.why})`;
  if (s.confident) return '';
  return ` · NOT confident: ${s.unmapped.length} changed file(s) no Silk${s.analyzer ? ' or import' : ''} reaches`;
}

function printPlan(plan: TestPlan, json: boolean | undefined): number {
  if (json) { console.log(JSON.stringify(plan, null, 2)); return 0; }
  console.log(`${plan.repo}: ${plan.files.length} files in ${plan.batches.length} batches (${plan.batches.filter((b) => b.exclusive).length} run alone), ${plan.excluded.length} excluded`);
  for (const e of plan.excluded) console.log(`  excluded ${e.file}: ${e.reason}`);
  printPriority(plan);
  printShadow(plan);
  console.log(`commit ${plan.source.commit ?? 'UNKNOWN'}${plan.source.dirty ? ' (dirty: cannot give a full PASS)' : ''}\nplan ${plan.plan_digest}`);
  return 0;
}

// [2026-12-20 10:56 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7b — đề xuất bóng không đổi số mẻ nên không chặn chạy lại; lượt chạy lại mang đúng đề xuất của lượt gốc (không tính lại: ref như origin/main có thể đã tiến)
function withShadowOf(before: TestPlan, plan: TestPlan): TestPlan {
  const { shadow: _own, ...bare } = plan;
  return before.shadow ? { ...bare, shadow: before.shadow } : bare;
}

// chạy lại mẻ: chỉ khi cùng commit và cùng nội dung test với lượt gốc — không ghép kết quả khác nguồn
function retryPlan(app: App, plan: TestPlan, values: Values): TestPlan {
  if (!values.batch?.length) return plan;
  const retryOf = values['retry-of'];
  if (!retryOf) throw new Error('--batch needs --retry-of <run_id>');
  const before = JSON.parse(readFileSync(path.join(runDir(app.root, retryOf), 'artifacts', 'plan.json'), 'utf8')) as TestPlan;
  // [2026-12-17 09:19 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — số mẻ chỉ khớp khi cùng thứ tự: lượt gốc xếp ưu tiên khác ⇒ từ chối
  if (before.priority?.digest !== plan.priority?.digest) throw new Error(`run ${retryOf} was planned with a different test order (--prioritize or Trust Silks changed); start a full run instead`);
  if (before.source.commit !== plan.source.commit || before.test_digest !== plan.test_digest || before.config_digest !== plan.config_digest) {
    throw new Error(`run ${retryOf} was made from another commit, test files or config; start a full run instead`);
  }
  return selectBatches(withShadowOf(before, plan), values.batch.map(Number), app.appDir);
}

function printShadowOutcome(s: RunOutcome['shadow'], plan: TestPlan): void {
  if (!s || !plan.shadow) return;
  const missed = s.missed.length ? ` (${s.missed.slice(0, 5).join(', ')})` : '';
  console.log(`shadow: would run ${s.impacted}, defer ${s.deferred} · ${s.failed} failing file(s): caught ${s.caught.length}, missed ${s.missed.length}${missed}${plan.shadow.confident ? '' : ' · proposal NOT confident'}`);
}

// [2026-12-19 07:32 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a — vân tay theo mẻ: tệp test của mẻ + mọi tệp repo chúng tới được; không biết hết vùng ⇒ source null
function fingerprintsOf(appDir: string, plan: TestPlan): NonNullable<RunOptions['fingerprint']> {
  const t0 = performance.now();
  const { repoRoot, prefix } = repoOf(appDir);
  const rel = (f: string): string => (prefix ? `${prefix}/${f}` : f);
  const ws = readWorkspace(repoRoot);
  const reach = reachOf(repoRoot, plan.files.map(rel), diskScan(repoRoot), ws);
  const hashOf = fileHasher(repoRoot, readBlobIds(repoRoot));
  const batches = new Map(plan.batches.map((b) => [b.id, { test: testDigest(appDir, b.files), source: areaDigest(b.files.map((f) => reach.get(rel(f))!), ws.tree ?? null, hashOf).digest }]));
  const known = [...batches.values()].filter((b) => b.source).length;
  console.log(`fingerprint: ${known}/${batches.size} batch(es) have a source digest · ${Math.round(performance.now() - t0)} ms`);
  return { config: plan.config_digest, batches };
}

// [2026-12-19 07:59 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — --reuse: vân tay của mẻ + nền tảng ⇒ khoá; tra sổ bằng chứng hiện có
function fingerprintOpt(values: Values, app: App, plan: TestPlan, version: string): Pick<RunOptions, 'fingerprint' | 'reuse' | 'reuseStats'> {
  const check = !!values['reuse-check'];
  const lookup = check || !!values.reuse;
  if (!values.fingerprint && !lookup) return {};
  if (lookup) refuseMixed(values);
  const t0 = performance.now();
  const fingerprint = fingerprintsOf(app.appDir, plan);
  return lookup ? { fingerprint, ...lookupOf(app, plan, fingerprint, { version, check, t0 }) } : { fingerprint };
}

// [2026-12-19 09:01 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — khoá từng mẻ ⇒ tra sổ ⇒ mẻ trúng + số đo
function lookupOf(app: App, plan: TestPlan, fingerprint: NonNullable<RunOptions['fingerprint']>, o: { version: string; check: boolean; t0: number }): Pick<RunOptions, 'reuse' | 'reuseStats'> {
  const { check, t0 } = o;
  const env = { ...process.env, ...app.config.env };
  const base = { repo: app.config.repo, config: fingerprint.config, lock: plan.source.lock_digest, os: process.platform, arch: process.arch, runtime: `node ${process.version}`, db: /^postgres/.test(env.TEST_DATABASE_URL ?? '') ? 'postgres' : null, tool: o.version };
  const wanted = new Map([...fingerprint.batches].map(([id, b]) => [id, b.source ? keyOf({ ...base, test: b.test, source: b.source }) : null]));
  const found = findReuse(app.root, wanted);
  // [2026-12-19 08:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — lượt kiểm chéo gần nhất thấy trúng sai ⇒ tắt dùng lại (kiểm chéo vẫn chạy được để gỡ)
  const blocked = check ? null : reuseBlockedBy(app.root, app.config.repo);
  const hits = new Map(blocked ? [] : [...found.values()].filter(isHit).map((h) => [h.batch, h]));
  const stats = { ...reuseStats(found, check, performance.now() - t0), hits: hits.size, ...(blocked ? { blocked_by: blocked } : {}) };
  printLookup(stats);
  return { reuse: hits, reuseStats: stats };
}

function printLookup({ blocked_by: blocked, hits, batches, check, misses, lookup_ms }: NonNullable<RunOptions['reuseStats']>): void {
  if (blocked) console.log(`reuse: OFF — cross-check ${blocked} found a false hit; fix it, then run --reuse-check`);
  console.log(`reuse: ${hits}/${batches} batch(es) answered by verified passing runs; ${check ? 'all run anyway to compare' : 'the rest run'}`);
  const why = Object.entries(misses).map(([code, n]) => `${code} ${n}`).join(' · ');
  console.log(`  lookup ${lookup_ms} ms${why ? ` · misses: ${why}` : ''}`);
}

function refuseMixed(values: Values): void {
  if (values.batch?.length || values['retry-of']) throw new Error('--reuse / --reuse-check cannot be combined with --batch / --retry-of');
  if (values.reuse && values['reuse-check']) throw new Error('choose --reuse or --reuse-check, not both');
}

function printReuse(r: RunOutcome['reuse']): void {
  if (!r) return;
  if (!r.false_hits) { console.log(`reuse: avoided ${Math.round(r.avoided_worker_ms / 1000)} s of worker time (as measured by the source runs)`); return; }
  console.log(`reuse-check: ${r.checked} of ${r.hits} hit(s) compared · ${r.false_hits.length} false hit(s)`);
  for (const f of r.false_hits.slice(0, 10)) console.log(`  FALSE HIT batch ${f.batch} ${f.files.join(', ')}: ${f.from} vs ${f.run_id}`);
}

function printSelect(s: SelectRun): void {
  const files = s.missed.length ? ` (${s.missed.join(', ')})` : '';
  console.log(`${s.run_id} select ran ${s.ran}, deferred ${s.deferred} · ${s.control ? `checked by ${s.control}: missed ${s.missed.length}${files}` : 'NOT checked by a full run'}`);
}

// [2026-12-19 10:19 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7a — mỗi lượt một dòng, rồi tổng; tỉ lệ không có mẫu số ⇒ UNKNOWN
function printShadowReport(r: ShadowReport, json: boolean | undefined): number {
  if (json) { console.log(JSON.stringify(r, null, 2)); return 0; }
  const pct = (n: number | null): string => (n === null ? 'UNKNOWN' : `${(n * 100).toFixed(1)} %`);
  for (const x of r.runs) {
    console.log(`${x.run_id} ${x.since_commit.slice(0, 8)}..${x.commit?.slice(0, 8) ?? '?'}${x.dirty ? ' dirty' : ''} ${x.use} · changed ${x.changed} · would run ${x.proposed}/${x.planned} · failing ${x.failed.length} · missed ${x.missed.length}`);
    for (const m of x.missed) console.log(`  missed ${m.file} (retry: ${m.retry ?? 'none'})`);
  }
  r.selects.forEach(printSelect);
  console.log(`shadow: ${r.counted}/${r.runs.length} run(s) counted${r.unreadable ? `, ${r.unreadable} unreadable` : ''} over ${r.changes} clean change(s) · would run ${pct(r.proposed_share)} of the files · failing ${r.failing} · missed ${r.missed} (${r.missed_passed_on_retry} passed on retry) · missed rate ${pct(r.missed_rate)}`);
  return 0;
}

// [2026-12-19 11:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c — thu hẹp kế hoạch: --batch (chạy lại) hoặc --select (chọn); không trộn với nhau hay với dùng lại
function narrow(app: App, plan: TestPlan, values: Values): TestPlan {
  if (!values.select) return retryPlan(app, plan, values);
  if (values.batch?.length || values['retry-of'] || values.reuse || values['reuse-check']) throw new Error('--select cannot be combined with --batch / --retry-of / --reuse / --reuse-check');
  const s = selectPlan(plan, app.appDir);
  console.log(s.full ? `select: full scope, ${s.full}` : `select: ${s.plan.files.length} file(s) run, ${s.plan.deferred!.length} deferred (UNKNOWN)`);
  return s.plan;
}

// 3 = mọi tệp được chọn xanh, phần hoãn chưa biết: vẫn khác 0 để cổng không coi là đạt
function exitOf(out: RunOutcome): number {
  if (out.status === 'PASS') return 0;
  return out.problems.every((p) => p.code === 'FILES_DEFERRED') ? 3 : 1;
}

function printVerdict(out: RunOutcome): void {
  for (const p of out.problems.slice(0, 20)) console.log(`  ${p.code}${p.file ? ` ${p.file}` : p.batch ? ` batch ${p.batch}` : ''}: ${p.message}`);
  console.log(`${out.status}${out.full ? ' (full)' : ' (not a full PASS)'} · files ${out.filesTerminal}/${out.filesExpected}${out.filesReused ? ` (${out.filesReused} REUSED_VERIFIED, not run)` : ''} · ${out.counts.passed} passed, ${out.counts.failed} failed, ${out.counts.skipped} skipped, ${out.counts.todo} todo · ${out.workers} worker(s) · ${Math.round(out.duration_ms / 1000)} s`);
}

async function run(values: Values): Promise<number> {
  const app = appOf(values);
  const plan = narrow(app, planOf(app, values.prioritize, values['shadow-since'], values.impact), values);
  const stop = new AbortController();
  process.once('SIGINT', () => stop.abort());
  process.once('SIGTERM', () => stop.abort());
  const version = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }).version;
  const out = await runPlan({
    plan, ...app, workers: Number(values.workers), toolVersion: version, signal: stop.signal, log: console.log,
    ...(values.profile ? { profile: values.profile } : {}), ...(values['fail-fast'] ? { failFast: true } : {}),
    ...(values['retry-of'] ? { retryOf: values['retry-of'] } : {}), ...fingerprintOpt(values, app, plan, version),
  });
  printVerdict(out);
  printShadowOutcome(out.shadow, plan);
  printReuse(out.reuse);
  console.log(`run_id ${out.run_id}`);
  return exitOf(out);
}

// lượt con phải còn nguyên như lúc lượt cha chốt: kiểm từng lượt và so băm manifest ghi trong aggregate.json
function childProblems(root: string, batches: BatchResult[]): Problem[] {
  return batches.flatMap((b): Problem[] => {
    if (!b.run_id) return [{ code: 'CHILD_MISSING', level: 'error', message: `batch ${b.batch} has no child run` }];
    const own = verifyRun(root, b.run_id).problems.filter((p) => p.level !== 'warn');
    if (own.length) return own;
    const now = sha256Of(readFileSync(path.join(runDir(root, b.run_id), 'manifest.json'), 'utf8'));
    return now === b.manifest_sha256 ? [] : [{ code: 'CHILD_CHANGED', level: 'error', message: `batch ${b.batch}: child manifest ${b.run_id} changed after the run` }];
  });
}

interface Recorded { status: string; scope: { mode: string }; reason?: { code: string; message?: string } }

/** Đọc lượt cha + mọi lượt con, kiểm toàn vẹn; `full` chỉ khi bằng chứng nguyên vẹn và lượt đã được phán Full PASS. */
function auditRun(root: string, id: string): { manifest: Recorded; problems: Problem[]; intact: boolean; full: boolean } {
  const read = <T>(...rel: string[]): T => JSON.parse(readFileSync(path.join(runDir(root, id), ...rel), 'utf8')) as T;
  const manifest = read<Recorded>('manifest.json');
  const aggregate = read<{ full: boolean; batches: BatchResult[] }>('artifacts', 'aggregate.json');
  const problems = [...verifyRun(root, id).problems, ...childProblems(root, aggregate.batches)];
  const intact = !problems.some((p) => p.level !== 'warn');
  return { manifest, problems, intact, full: intact && manifest.status === 'PASS' && aggregate.full };
}

function inspect(values: Values): number {
  const id = values['run-id'];
  if (!id) throw new Error('inspect needs --run-id');
  const { manifest, problems, intact, full } = auditRun(appOf(values).root, id);
  const why = manifest.reason ? ` · ${manifest.reason.code} ${manifest.reason.message ?? ''}` : '';
  console.log(`${id}: ${manifest.status} (${manifest.scope.mode}, ${full ? 'full' : 'not a full PASS'})${why}`);
  for (const p of problems) console.log(`  ${p.level} ${p.code}: ${p.message}`);
  const accepted = values['require-full'] ? full : intact && manifest.status === 'PASS';
  return accepted ? 0 : 1;
}

// dọn theo đúng mã lượt, không có chế độ "dọn tất cả": CSDL của lượt khác đang chạy phải còn nguyên
async function clean(values: Values): Promise<number> {
  const id = values['run-id'];
  if (!id) throw new Error('clean needs --run-id');
  const { config } = appOf(values);
  if (!config.database) throw new Error('clean: this app declares no database');
  const { dropped, busy } = await dropRun(adminUrl(process.env, config.database.allowHosts), id);
  console.log(`dropped ${dropped.length} database(s)${dropped.length ? `: ${dropped.join(', ')}` : ''}`);
  if (busy.length) console.log(`kept (still in use): ${busy.join(', ')}`);
  return busy.length ? 1 : 0;
}

/**
 * Entry point of the `bizcity-test` command; returns the exit code.
 * @bizcity-role TST
 */
export async function main(argv: string[]): Promise<number> {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
    const [command] = positionals;
    if (values.help || !command) { console.log(HELP); return command ? 0 : 2; }
    if (command === 'plan') return printPlan(planOf(appOf(values), values.prioritize, values['shadow-since'], values.impact), values.json);
    if (command === 'run') return await run(values);
    if (command === 'inspect') return inspect(values);
    if (command === 'shadow') return printShadowReport(shadowReport(appOf(values).root), values.json);
    if (command === 'clean') return await clean(values);
    console.error(`unknown command "${command}"`);
    return 2;
  } catch (e) {
    console.error(`bizcity-test: ${(e as Error).message}`);
    return 2;
  }
}
