// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-13 02:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-02 / ATR-03 — điều phối: trần worker, mẻ khởi động, song song có giới hạn, mẻ độc quyền, lượt cha + artifact kế hoạch và tổng hợp
import { availableParallelism, freemem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { addArtifact, beginRun, canonicalJson, commitRun, newRunId, redactText, type Manifest } from '../evidence/index.js';
import { batchOk, judgeRun, type BatchResult, type Verdict } from './aggregate.js';
import { runBatch, type BatchContext } from './batch.js';
import type { RunnerConfig } from './config.js';
import { adminUrl, freeConnections, withServerLock } from './isolate.js';
import { sourceState, testDigest, type Batch, type TestPlan } from './plan.js';
import { shadowOutcome, type ShadowOutcome } from './shadow.js';
import { crossCheck, type ReuseHit, type ReuseStats } from './reuse.js';

const HARD_CAP = 8;

/**
 * How many workers may run: the request, capped by CPUs, free memory and free database connections.
 * @bizcity-role TST
 * @bizcity-use Khi cần quyết số worker chạy song song an toàn theo CPU, RAM và số kết nối PostgreSQL còn trống.
 */
export function decideWorkers(requested: number, limits: { cpus: number; freeMb: number; mbPerWorker: number; connections: number | null; perWorker: number }): { workers: number; reason?: string } {
  const caps: [string, number][] = [['hard cap', HARD_CAP], ['CPUs', limits.cpus], ['free memory', Math.floor(limits.freeMb / limits.mbPerWorker)]];
  if (limits.connections !== null) caps.push(['free database connections', Math.floor(limits.connections / limits.perWorker)]);
  const [name, cap] = caps.reduce((a, b) => (b[1] < a[1] ? b : a));
  const asked = Number.isInteger(requested) && requested > 0 ? requested : 1;
  const workers = Math.max(1, Math.min(asked, cap));
  return workers < asked ? { workers, reason: `${asked} requested, ${workers} allowed by ${name}` } : { workers };
}

/**
 * Options of one run.
 * @bizcity-role TST CTR
 */
export interface RunOptions {
  plan: TestPlan;
  config: RunnerConfig;
  appDir: string;
  /** Evidence ledger folder. */
  root: string;
  workers: number;
  toolVersion: string;
  profile?: string;
  failFast?: boolean;
  retryOf?: string;
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
  /* [2026-12-19 07:32 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a */
  fingerprint?: BatchContext['fingerprint'];
  /* [2026-12-19 07:59 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — mẻ trúng: không chạy, lấy kết quả lượt con nguồn */
  reuse?: Map<number, ReuseHit>;
  /* [2026-12-19 08:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — số đo tra đệm; check ⇒ mẻ trúng vẫn chạy thật rồi so */
  reuseStats?: ReuseStats;
}

/** Result of one run: the parent run id and its judged verdict. */
export interface RunOutcome extends Verdict {
  run_id: string; workers: number; duration_ms: number;
  /* [2026-12-18 01:29 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 — đối chiếu đề xuất chọn bóng với lượt đủ; vắng khi không có đề xuất */
  shadow?: ShadowOutcome;
  /* [2026-12-19 08:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — vắng khi không dùng --reuse / --reuse-check */
  reuse?: ReturnType<typeof reuseReport>;
}

interface Progress { done: number; active: number; passed: number; failed: number; skipped: number }

function report(o: RunOptions, p: Progress, r: BatchResult, started: number): void {
  const files = r.files ?? [];
  p.done += files.length;
  p.passed += files.reduce((a, f) => a + f.passed, 0);
  p.failed += files.reduce((a, f) => a + f.failures, 0);
  p.skipped += files.reduce((a, f) => a + f.skipped + f.todo, 0);
  o.log?.(`batch ${r.batch}/${o.plan.batches.length} ${r.status} · files ${p.done}/${o.plan.files.length} · passed ${p.passed} · failed ${p.failed} · skipped ${p.skipped} · active ${p.active} · ${Math.round((performance.now() - started) / 1000)} s`);
}

/** Chạy hàng đợi mẻ trên `size` làn; dừng nhận mẻ mới khi bị huỷ hoặc fail-fast. */
async function lanes(queue: Batch[], size: number, stop: () => boolean, one: (b: Batch) => Promise<void>): Promise<void> {
  let next = 0;
  const lane = async (): Promise<void> => { while (!stop() && next < queue.length) await one(queue[next++]!); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(size, queue.length)) }, lane));
}

// [2026-12-19 07:59 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — kết quả mẻ dùng lại: trỏ lượt con nguồn (inspect kiểm băm manifest của nó), trạng thái riêng, không phải PASS chạy
function reusedResult(hit: ReuseHit, plan: TestPlan): BatchResult {
  return { batch: hit.batch, run_id: hit.from, manifest_sha256: hit.manifest_sha256, status: 'REUSED_VERIFIED', source: plan.source, files: hit.files, duration_ms: 0, reused_from: hit.from };
}

async function schedule(o: RunOptions, ctx: BatchContext, workers: number, started: number): Promise<BatchResult[]> {
  const results: BatchResult[] = [];
  const progress: Progress = { done: 0, active: 0, passed: 0, failed: 0, skipped: 0 };
  const stop = (): boolean => ctx.signal.aborted || (!!o.failFast && results.some((r) => !batchOk(r)));
  const one = async (batch: Batch): Promise<void> => {
    progress.active += 1;
    const hit = o.reuseStats?.check ? undefined : o.reuse?.get(batch.id);
    const r = hit ? reusedResult(hit, o.plan) : await runBatch(ctx, batch);
    progress.active -= 1;
    // [2026-12-17 09:19 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — ghi thời điểm xong để đo thời gian tới lỗi đầu tiên (so lượt có / không xếp ưu tiên)
    r.ended_ms = Math.round(performance.now() - started);
    results.push(r);
    report(o, progress, r, started);
  };
  const parallel = o.plan.batches.filter((b) => !b.exclusive);
  const warm = o.config.warmup && workers > 1 ? parallel.splice(0, 1) : [];
  await lanes(warm, 1, stop, one);
  await lanes(parallel, workers, stop, one);
  const alone = o.plan.batches.filter((b) => b.exclusive);
  const serial = (): Promise<void> => lanes(alone, 1, stop, one);
  if (alone.length) await (ctx.admin ? withServerLock(ctx.admin, serial) : serial());
  return results.sort((a, b) => a.batch - b.batch);
}

async function prepare(o: RunOptions, env: NodeJS.ProcessEnv): Promise<{ admin: string | null; workers: number; reason?: string }> {
  const db = o.config.database;
  const admin = db ? adminUrl(env, db.allowHosts) : null;
  const decided = decideWorkers(o.workers, {
    cpus: availableParallelism(), freeMb: freemem() / 1048576, mbPerWorker: o.config.memoryMbPerWorker,
    connections: admin ? await freeConnections(admin) : null, perWorker: db?.connectionsPerWorker ?? 1,
  });
  return { admin, ...decided };
}

const metric = (key: string, value: number, unit: string, direction: string) => ({ key, value, unit, direction });

// [2026-12-18 01:29 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 — đề xuất chọn bóng đối chiếu với lượt đủ: tệp hỏng mà đề xuất sẽ hoãn = sót
function shadowOf(plan: TestPlan, results: BatchResult[]): ShadowOutcome | undefined {
  return plan.shadow && plan.scope === 'full' ? shadowOutcome(plan.shadow, results.flatMap((r) => r.files ?? [])) : undefined;
}

// [2026-12-19 08:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — tỉ lệ suy từ các số này: hit rate = reuse_hits / reuse_eligible; verified reuse = reused_files / files_expected
function reuseReport(o: RunOptions, results: BatchResult[]): (ReuseStats & { avoided_worker_ms: number; checked?: number; false_hits?: ReturnType<typeof crossCheck>['falseHits'] }) | undefined {
  if (!o.reuseStats || !o.reuse) return undefined;
  const avoided = results.filter((r) => r.reused_from).reduce((n, r) => n + (o.reuse!.get(r.batch)?.source_ms ?? 0), 0);
  if (!o.reuseStats.check) return { ...o.reuseStats, avoided_worker_ms: avoided };
  const { checked, falseHits } = crossCheck(o.reuse, results);
  return { ...o.reuseStats, avoided_worker_ms: 0, checked, false_hits: falseHits };
}

function reuseMetrics(r: ReturnType<typeof reuseReport>): Manifest['metrics'] {
  if (!r) return [];
  const m = metric;
  const out = [m('reuse_eligible', r.eligible, 'batches', 'bounded'), m('reuse_hits', r.hits, 'batches', 'higher'), m('reuse_lookup_ms', r.lookup_ms, 'ms', 'lower')];
  if (r.false_hits) return [...out, m('reuse_checked', r.checked!, 'batches', 'higher'), m('reuse_false_hits', r.false_hits.length, 'batches', 'lower')];
  return [...out, m('avoided_worker_ms', r.avoided_worker_ms, 'ms', 'higher')];
}

function metrics(v: Verdict, workers: number, results: BatchResult[], plan: TestPlan): Manifest['metrics'] {
  const m = metric;
  const out = [m('files_expected', v.filesExpected, 'files', 'bounded'), m('files_terminal', v.filesTerminal, 'files', 'higher'), m('workers', workers, 'workers', 'bounded'), m('batches', plan.batches.length, 'batches', 'bounded')];
  // [2026-12-17 09:19 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — thời gian tới mẻ hỏng đầu tiên; vắng khi không mẻ nào hỏng
  const failed = results.filter((r) => !batchOk(r) && typeof r.ended_ms === 'number').map((r) => r.ended_ms!);
  if (failed.length) out.push(m('first_failure_ms', Math.min(...failed), 'ms', 'lower'));
  // ${st} — Actual Test Execution Avoided (đo): số mẻ / tệp lấy từ lượt cũ
  const reused = results.filter((r) => r.reused_from);
  if (reused.length) out.push(m('reused_batches', reused.length, 'batches', 'bounded'), m('reused_files', v.filesReused, 'files', 'bounded'));
  if (plan.deferred) out.push(m('select_deferred', plan.deferred.length, 'files', 'bounded'));
  const s = shadowOf(plan, results);
  if (s) out.push(m('shadow_impacted', s.impacted, 'files', 'bounded'), m('shadow_deferred', s.deferred, 'files', 'bounded'), m('shadow_missed', s.missed.length, 'files', 'lower'));
  return out;
}

// commit / lock chưa biết thì vắng, không ghi null (R-VR-2)
function manifestSource({ commit, dirty, lock_digest }: TestPlan['source']): Record<string, unknown> {
  return { ...(commit ? { commit } : {}), dirty, ...(lock_digest ? { lock_digest } : {}) };
}

function recipeCommand(plan: TestPlan, workers: number, reuse: string[]): string[] {
  const order = plan.priority ? ['--prioritize'] : [];
  // [2026-12-19 10:19 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7a — lệnh ghi đủ --impact để lượt chạy lại được y hệt
  const shadow = plan.shadow ? ['--shadow-since', plan.shadow.since_commit, ...(plan.shadow.analyzer ? ['--impact'] : []), ...(plan.deferred ? ['--select'] : [])] : [];
  return ['bizcity-test', 'run', '--workers', String(workers), ...order, ...shadow, ...reuse];
}

function reuseFlag(o: RunOptions): string[] {
  if (o.reuseStats?.check) return ['--reuse-check'];
  return o.reuse?.size ? ['--reuse'] : [];
}

function manifestOf(o: RunOptions, head: { run_id: string; started_at: string }, v: Verdict, extra: { duration_ms: number; workers: number; artifacts: unknown[]; results: BatchResult[] }): Manifest {
  const env = o.env ?? process.env;
  const first = v.problems[0];
  return {
    schema: 'bizcity_verification_run@1', ...head, repo: o.plan.repo,
    scope: { mode: o.plan.scope, name: o.profile ?? 'default' }, kind: 'test', runner: 'bizcity-test', runner_version: o.toolVersion,
    source: manifestSource(o.plan.source),
    recipe: { command: recipeCommand(o.plan, extra.workers, reuseFlag(o)), config_digest: o.plan.config_digest, test_digest: o.plan.test_digest, missing: ['fixture_digest', 'source_digest'] },
    environment: { type: env.CI ? 'ci' : 'local', os: process.platform, arch: process.arch, runtime: `node ${process.version}`, ...(o.config.database ? { db_engine: 'postgres' } : {}) },
    finished_at: new Date(Math.max(Date.parse(head.started_at), Date.now())).toISOString(), duration_ms: extra.duration_ms,
    status: v.status, exit_code: v.status === 'PASS' ? 0 : 1,
    ...(first ? { reason: { code: first.code, message: redactText(`${first.file ? `${first.file}: ` : ''}${first.message} (${v.problems.length} problem(s))`, { roots: [o.appDir] }).slice(0, 400) } } : {}),
    counts: v.counts, metrics: [...metrics(v, extra.workers, extra.results, o.plan)!, ...reuseMetrics(reuseReport(o, extra.results))!], artifacts: extra.artifacts,
    relations: o.retryOf ? { retry_of: o.retryOf } : {},
    provenance: { type: 'machine', tool: '@bizcity/testing/runner', tool_version: o.toolVersion },
  } as Manifest;
}

function save(o: RunOptions, head: { run_id: string; started_at: string }, v: Verdict, extra: { results: BatchResult[]; duration_ms: number; workers: number }): void {
  const json = (name: string, data: unknown) => addArtifact(o.root, head.run_id, name, redactText(`${canonicalJson(data)}\n`, { roots: [o.appDir, o.root] }), { media_type: 'application/json' });
  const reuse = reuseReport(o, extra.results);
  const artifacts = [json('plan.json', o.plan), json('aggregate.json', { full: v.full, problems: v.problems, batches: extra.results, ...(reuse ? { reuse } : {}) })];
  commitRun(o.root, manifestOf(o, head, v, { ...extra, artifacts }));
}

/**
 * Run a plan with a bounded pool and record the parent run with its child runs.
 * @bizcity-role TST
 * @bizcity-use Khi cần chạy bộ test nhanh bằng nhiều worker song song (parallel test runner) mà vẫn có bằng chứng.
 */
export async function runPlan(o: RunOptions): Promise<RunOutcome> {
  const env = o.env ?? process.env;
  const { admin, workers, reason } = await prepare(o, env);
  if (reason) o.log?.(`workers: ${reason}`);
  const head = newRunId();
  beginRun(o.root, { ...head, kind: 'test', scope: { mode: o.plan.scope, name: o.profile ?? 'default' } });
  const total = AbortSignal.timeout(o.config.totalTimeoutMs);
  const signal = o.signal ? AbortSignal.any([o.signal, total]) : total;
  const ctx: BatchContext = { config: o.config, appDir: o.appDir, root: o.root, runId: head.run_id, admin, toolVersion: o.toolVersion, signal, env, ...(o.fingerprint ? { fingerprint: o.fingerprint } : {}) };
  const started = performance.now();
  const results = await schedule(o, ctx, workers, started);
  const duration_ms = Math.round(performance.now() - started);
  const facts = { timedOut: total.aborted, aborted: !!o.signal?.aborted, sourceAfter: sourceState(o.appDir), testDigestAfter: digestOrEmpty(o) };
  const verdict = judgeRun(o.plan, results, facts, o.config.allowSkips);
  save(o, head, verdict, { results, duration_ms, workers });
  const shadow = shadowOf(o.plan, results);
  const reuse = reuseReport(o, results);
  return { ...verdict, run_id: head.run_id, workers, duration_ms, ...(shadow ? { shadow } : {}), ...(reuse ? { reuse } : {}) };
}

// tệp test bị xoá giữa chừng ⇒ không băm được ⇒ coi như đã đổi (không ném)
function digestOrEmpty(o: RunOptions): string {
  try { return testDigest(o.appDir, o.plan.files); } catch { return ''; }
}
