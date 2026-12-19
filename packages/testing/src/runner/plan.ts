// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-13 02:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-01 — kế hoạch đóng băng: phạm vi đúng tập tệp, mỗi tệp một lần, mẻ nhỏ trong hàng đợi, băm phạm vi + nội dung
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { canonicalJson, lockDigest, sha256Of } from '../evidence/index.js';
import type { Excluded, RunnerConfig } from './config.js';
import type { PlanPriority, PlanShadow } from './plan-memory.js';

/** One batch of the plan: its number, files and whether it must run alone. */
export interface Batch { id: number; files: string[]; exclusive: boolean }
/** Source state the plan was made from. */
export interface SourceState { commit: string | null; dirty: boolean | null; lock_digest: string | null }

/**
 * The frozen test plan: expected files, batches and digests of everything the result depends on.
 * @bizcity-role TST CTR
 */
export interface TestPlan {
  repo: string;
  runner: string;
  scope: 'full' | 'partial';
  files: string[];
  excluded: Excluded[];
  batches: Batch[];
  source: SourceState;
  config_digest: string;
  test_digest: string;
  plan_digest: string;
  /* [2026-12-17 09:19 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — thứ tự do Trust Silk xếp, kèm nguồn; vắng = thứ tự tên tệp */
  priority?: PlanPriority;
  /* [2026-12-18 01:29 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 — đề xuất chọn bóng (chỉ ghi lại, lượt vẫn chạy đủ); vắng = không đề xuất */
  shadow?: PlanShadow;
  /* [2026-12-19 11:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c — tệp --select không chạy: kết quả của chúng là UNKNOWN; vắng = không chọn */
  deferred?: string[];
}

// tên tệp đi vào dòng lệnh: chỉ nhận ký tự an toàn, không đoán cách thoát của từng shell
const SAFE_FILE = /^[A-Za-z0-9_][A-Za-z0-9_./@-]*$/;
const MAX_ARGS = 6000; // cmd.exe cắt dòng lệnh ở 8191 ký tự

function walk(root: string, dir: string, out: string[]): void {
  for (const name of readdirSync(path.join(root, dir))) {
    const rel = `${dir}/${name}`;
    const st = lstatSync(path.join(root, rel));
    if (st.isSymbolicLink()) throw new Error(`plan: ${rel} is a symlink; test files must live inside the app`);
    if (st.isDirectory()) { if (name !== 'node_modules') walk(root, rel, out); } else out.push(rel);
  }
}

/**
 * Test files under the configured roots, as sorted forward-slash paths relative to the app folder.
 * @bizcity-role TST
 * @bizcity-use Khi cần liệt kê đúng tập tệp test (test discovery) theo roots và suffix khai trong cấu hình.
 */
export function discoverFiles(appDir: string, config: RunnerConfig): string[] {
  const found: string[] = [];
  for (const root of config.roots) {
    const clean = root.replace(/\\/g, '/').replace(/\/+$/, '');
    if (!existsSync(path.join(appDir, clean))) throw new Error(`plan: root "${root}" does not exist`);
    walk(appDir, clean, found);
  }
  const tests = found.filter((f) => config.suffix.some((s) => f.endsWith(s))).sort();
  if (new Set(tests).size !== tests.length) throw new Error('plan: roots overlap, a file would run twice');
  const unsafe = tests.find((f) => !SAFE_FILE.test(f));
  if (unsafe) throw new Error(`plan: unsupported characters in test file name "${unsafe}"`);
  return tests;
}

function chunk(files: string[], size: number): string[][] {
  const out: string[][] = [];
  let cur: string[] = []; let length = 0;
  for (const f of files) {
    if (cur.length && (cur.length >= size || length + f.length + 3 > MAX_ARGS)) { out.push(cur); cur = []; length = 0; }
    cur.push(f); length += f.length + 3;
  }
  if (cur.length) out.push(cur);
  return out;
}

/**
 * Split files into batches: parallel ones first, then the serial ones marked exclusive.
 * @bizcity-role TST
 * @bizcity-use Khi cần chia tệp test thành mẻ (shard / batch) chạy song song và mẻ phải chạy một mình.
 */
export function makeBatches(files: string[], config: Pick<RunnerConfig, 'batchSize' | 'serial'>): Batch[] {
  const alone = (f: string): boolean => config.serial.some((prefix) => f.startsWith(prefix));
  const parts = [
    ...chunk(files.filter((f) => !alone(f)), config.batchSize).map((list) => ({ files: list, exclusive: false })),
    ...chunk(files.filter(alone), config.batchSize).map((list) => ({ files: list, exclusive: true })),
  ];
  return parts.map((p, i) => ({ id: i + 1, ...p }));
}

const git = (cwd: string, args: string[]): string | null => {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? r.stdout.trim() : null;
};

/**
 * Commit, dirty flag and lock digest of the repository that holds `appDir`.
 * @bizcity-role TST
 */
export function sourceState(appDir: string): SourceState {
  const root = git(appDir, ['rev-parse', '--show-toplevel']);
  if (!root) return { commit: null, dirty: null, lock_digest: null };
  return { commit: git(appDir, ['rev-parse', 'HEAD']), dirty: (git(appDir, ['status', '--porcelain']) ?? '') !== '', lock_digest: lockDigest(root) };
}

/**
 * Digest of the test files' names and contents, to prove the tests did not change while they ran.
 * @bizcity-role TST
 */
export function testDigest(appDir: string, files: string[]): string {
  return sha256Of(files.map((f) => `${f}\n${sha256Of(readFileSync(path.join(appDir, f)))}`).join('\n'));
}

// [2026-12-13 02:35 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-AT-01 — đối chiếu phạm vi với chính runner: tệp Vitest nhận mà roots bỏ sót từng cho Full PASS giả
/** Files Vitest itself would run, relative to the app folder. */
function vitestFiles(appDir: string, config: RunnerConfig, env: NodeJS.ProcessEnv): string[] {
  const clean: NodeJS.ProcessEnv = { ...env, ...config.env };
  if (config.database) delete clean.DATABASE_URL;
  const command = [...config.command, 'list', '--filesOnly', '--json'].map((a) => (/^[A-Za-z0-9_@%+=:,./\\-]+$/.test(a) ? a : `"${a}"`)).join(' ');
  const r = spawnSync(command, { cwd: appDir, env: clean, shell: true, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 });
  const start = r.stdout?.search(/^\[/m) ?? -1;
  if (r.status !== 0 || start < 0) throw new Error(`plan: "vitest list --filesOnly" failed (exit ${r.status}); the scope cannot be confirmed`);
  return (JSON.parse(r.stdout.slice(start)) as { file: string }[]).map((x) => path.relative(appDir, x.file).split(path.sep).join('/'));
}

/**
 * Ask Vitest which files it would run and refuse a plan whose scope differs. node:test needs no check: it runs exactly the files given.
 * @bizcity-role TST
 * @bizcity-use Khi cần chắc roots và suffix không bỏ sót tệp test nào mà runner (vitest list) sẽ chạy.
 */
export function confirmDiscovery(appDir: string, config: RunnerConfig, plan: TestPlan, env: NodeJS.ProcessEnv = process.env): void {
  if (config.runner !== 'vitest') return;
  const listed = vitestFiles(appDir, config, env);
  const mine = new Set([...plan.files, ...plan.excluded.map((e) => e.file)]);
  const missed = listed.filter((x) => !mine.has(x));
  const extra = [...mine].filter((x) => !listed.includes(x));
  if (missed.length || extra.length) {
    throw new Error(`plan: scope differs from the runner. Vitest runs but roots miss: ${missed.slice(0, 5).join(', ') || 'none'}. In roots but Vitest skips: ${extra.slice(0, 5).join(', ') || 'none'}`);
  }
}

/**
 * Freeze the plan for one run. Excluded files are kept with their reason; a stale exclusion is an error.
 * @bizcity-role TST
 * @bizcity-use Khi cần lập kế hoạch chạy test (dry-run, test plan) mà không chạm cơ sở dữ liệu.
 */
export function buildPlan(appDir: string, config: RunnerConfig): TestPlan {
  const all = discoverFiles(appDir, config);
  const stale = config.exclude.find((e) => !all.includes(e.file));
  if (stale) throw new Error(`plan: excluded file "${stale.file}" does not exist`);
  const files = all.filter((f) => !config.exclude.some((e) => e.file === f));
  if (!files.length) throw new Error('plan: no test files found');
  const base = {
    repo: config.repo, runner: config.runner, scope: 'full' as const, files, excluded: config.exclude,
    batches: makeBatches(files, config), source: sourceState(appDir),
    config_digest: sha256Of(canonicalJson(config)), test_digest: testDigest(appDir, files),
  };
  return { ...base, plan_digest: sha256Of(canonicalJson(base)) };
}

/**
 * Narrow a plan to some batches (re-running failures). The result is partial and can never give a full PASS.
 * @bizcity-role TST
 */
export function selectBatches(plan: TestPlan, ids: number[], appDir: string): TestPlan {
  const unknown = ids.filter((id) => !plan.batches.some((b) => b.id === id));
  if (unknown.length) throw new Error(`plan: no batch ${unknown.join(', ')}`);
  const batches = plan.batches.filter((b) => ids.includes(b.id));
  const files = batches.flatMap((b) => b.files).sort();
  // băm nội dung theo đúng tập đã chọn: cuối lượt so lại tập đó, không phải toàn phạm vi
  const { plan_digest: _old, ...rest } = plan;
  const base = { ...rest, scope: 'partial' as const, batches, files, test_digest: testDigest(appDir, files) };
  return { ...base, plan_digest: sha256Of(canonicalJson(base)) };
}
