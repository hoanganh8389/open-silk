// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-13 02:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-02 — chạy MỘT mẻ: CSDL riêng, env riêng cho tiến trình con, ghi lượt con bằng recordCommand, dọn đúng thứ của mình
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { recordCommand, sha256Of, type RecordOptions, type RecordResult } from '../evidence/index.js';
import type { BatchResult } from './aggregate.js';
import type { RunnerConfig } from './config.js';
import { batchDbName, batchToken, createBatchDb, dropOwned, urlFor } from './isolate.js';
import { sourceState, type Batch } from './plan.js';
import { caseCounts, parseNodeCrash, parseVitestFiles, type FileOutcome } from './report.js';

/** Everything a batch needs that is the same for the whole run. */
export interface BatchContext {
  config: RunnerConfig;
  appDir: string;
  root: string;
  runId: string;
  /** Admin URL of the test server, when the app declares a database. */
  admin: string | null;
  toolVersion: string;
  signal: AbortSignal;
  env: NodeJS.ProcessEnv;
  /* [2026-12-19 07:32 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a — vân tay đầu vào theo mẻ (--fingerprint); vắng ⇒ lượt con ghi như cũ */
  fingerprint?: { config: string; batches: Map<number, { test: string; source: string | null }> };
}

/**
 * Environment of one child process: a copy, never the parent's `DATABASE_URL`.
 * @bizcity-role TST SEC
 */
export function childEnv(ctx: Pick<BatchContext, 'config' | 'env'>, token: string, dbUrl: string | null): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...ctx.env };
  delete env.DATABASE_URL;
  Object.assign(env, ctx.config.env, { TEST_DB_SUFFIX: token });
  if (dbUrl && ctx.config.database) env[ctx.config.database.env] = dbUrl;
  return env;
}

// số luồng song song bên TRONG runner bị khoá về 1: bộ chạy là nơi duy nhất quyết độ song song
// [2026-12-20 12:14 AM Johnny Chu - Chu Hoàng Anh] L-160 — node:test: spec ra stdout như cũ, thêm TAP vào tệp tạm để biết mã thoát; app tự khai reporter thì giữ nguyên lệnh của app
const tapArgs = (config: RunnerConfig, tap: string): string[] => (config.command.some((a) => a.startsWith('--test-reporter')) ? []
  : ['--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=tap', `--test-reporter-destination=${tap}`]);

function argvOf(config: RunnerConfig, batch: Batch, report: string): string[] {
  if (config.runner === 'node-test') return [...config.command, '--test-concurrency=1', ...tapArgs(config, report), ...batch.files];
  return [...config.command, 'run', ...batch.files, '--no-file-parallelism', '--reporter=default', '--reporter=json', `--outputFile.json=${report}`];
}

function recordOptions(ctx: BatchContext, batch: Batch, report: string, env: NodeJS.ProcessEnv): RecordOptions {
  const reader = { runner: 'vitest', parse: (text: string) => { const files = parseVitestFiles(text, ctx.appDir); return files ? caseCounts(files) : null; } };
  return {
    argv: argvOf(ctx.config, batch, report), root: ctx.root, cwd: ctx.appDir, repo: ctx.config.repo, kind: 'test',
    scope: { mode: 'partial', name: `batch-${batch.id}` }, parentRunId: ctx.runId, toolVersion: ctx.toolVersion, ...digestsOf(ctx, batch),
    timeoutMs: ctx.config.timeoutMs, signal: ctx.signal, echo: false, env,
    ...(ctx.config.runner === 'vitest' ? { reportFile: report, readReport: reader } : {}),
  };
}

function digestsOf(ctx: BatchContext, batch: Batch): Pick<RecordOptions, 'digests'> {
  const fp = ctx.fingerprint?.batches.get(batch.id);
  return fp ? { digests: { config: ctx.fingerprint!.config, test: fp.test, source: fp.source } } : {};
}

// node:test: mỗi mẻ một tệp ⇒ danh tính và số ca của tệp lấy từ chính lượt con
function filesOfNodeRun(batch: Batch, result: RecordResult, tap: string | null): FileOutcome[] | null {
  const c = result.counts;
  if (!c || batch.files.length !== 1) return null;
  const crash = result.status === 'FAIL' && tap ? parseNodeCrash(tap) : null;
  return [{ file: batch.files[0]!, failed: result.status === 'FAIL' || c.failed + c.cancelled > 0, passed: c.passed, failures: c.failed + c.cancelled, skipped: c.skipped, todo: c.todo, notRun: 0, ...(crash ? { crash } : {}) }];
}

function filesOf(ctx: BatchContext, batch: Batch, result: RecordResult, report: string): FileOutcome[] | null {
  const text = existsSync(report) ? readFileSync(report, 'utf8') : null;
  if (ctx.config.runner === 'node-test') return filesOfNodeRun(batch, result, text);
  return text === null ? null : parseVitestFiles(text, ctx.appDir);
}

async function cleanup(admin: string | null, token: string): Promise<string | undefined> {
  if (!admin) return undefined;
  try {
    const { left } = await dropOwned(admin, token);
    return left.length ? `databases left behind: ${left.join(', ')}` : undefined;
  } catch (e) { return `cleanup failed: ${(e as Error).message}`; }
}

async function record(ctx: BatchContext, batch: Batch, token: string): Promise<BatchResult> {
  const db = ctx.config.database;
  let dbUrl: string | null = null;
  if (ctx.admin && db) {
    const name = batchDbName(db.prefix, token);
    await createBatchDb(ctx.admin, name, token);
    dbUrl = urlFor(ctx.admin, name);
  }
  const tmp = mkdtempSync(path.join(tmpdir(), 'bizcity-test-'));
  const report = path.join(tmp, ctx.config.runner === 'vitest' ? 'report.json' : 'report.tap');
  try {
    const result = await recordCommand(recordOptions(ctx, batch, report, childEnv(ctx, token, dbUrl)));
    return {
      batch: batch.id, run_id: result.manifestPath ? result.run_id : null, status: result.status, source: sourceState(ctx.appDir),
      ...(result.manifestPath ? { manifest_sha256: sha256Of(readFileSync(result.manifestPath, 'utf8')) } : {}),
      files: filesOf(ctx, batch, result, report), duration_ms: 0, ...(result.evidenceError ? { evidenceError: result.evidenceError } : {}),
    };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/**
 * Run one batch in its own database and record it as a child run. Never throws: a broken batch is an ERROR result.
 * @bizcity-role TST
 */
export async function runBatch(ctx: BatchContext, batch: Batch): Promise<BatchResult> {
  const token = batchToken(ctx.runId, batch.id);
  const started = performance.now();
  let result: BatchResult;
  let owns = true;
  try { result = await record(ctx, batch, token); } catch (e) {
    const message = (e as Error).message;
    owns = !message.includes('already exists'); // thứ có sẵn không phải của mình ⇒ không dọn
    result = { batch: batch.id, run_id: null, status: 'ERROR', source: sourceState(ctx.appDir), files: null, duration_ms: 0, evidenceError: message };
  }
  const cleanupError = owns ? await cleanup(ctx.admin, token) : undefined;
  return { ...result, duration_ms: Math.round(performance.now() - started), ...(cleanupError ? { cleanupError } : {}) };
}
