// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 · EL-AT-02/03/05/07 (ADR-0016 D4, D5) — bọc mỏng một lệnh kiểm chứng có sẵn: chạy nguyên lệnh, giữ mã thoát,
//   đọc báo cáo của reporter có sẵn của node:test (khối tổng kết trên stdout; JUnit nếu lệnh tự ghi ra --report-file), rồi ghi MỘT lượt bizcity_verification_run@1.
//   KHÔNG tiêm gì vào NODE_OPTIONS: reporter tiêm vào sẽ lan sang công cụ con tự gọi `node --test --test-reporter=tap` và làm chúng sập (đã thử thật).
//   Luật trạng thái: thoát 0 KHÔNG đủ để PASS — còn phải có báo cáo đọc được (khi kind test), không ca hỏng / bị huỷ, công cụ không tự báo KHÔNG ĐẠT (L-165),
//   có commit. Quá giờ ⇒ TIMEOUT, bị ngắt ⇒ ABORTED, lệnh không chạy được ⇒ ERROR. Mọi kết quả đều được ghi (R-VR-1).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { junitRunner, parseJunit, parseRunnerSummaries, type CaseCounts } from './junit.js';
import { redactCommand, redactText, type RedactOptions } from './redact.js';
import { addArtifact, beginRun, commitRun, EvidenceError, newRunId, sha256Of, type Artifact, type Manifest } from './store.js';

/**
 * Tool name written into evidence manifests by `recordCommand`.
 * @bizcity-role TST CTR
 */
export const TOOL = '@bizcity/testing/evidence';
/**
 * Cùng mẫu với trust-scoreboard (L-165): công cụ tự báo không đạt dù thoát 0.
 * @bizcity-role TST CTR
 */
export const SAYS_FAIL = /KẾT LUẬN:\s*KHÔNG ĐẠT|—\s*KHÔNG ĐẠT\s*$/;
/** Dòng kết quả / tổng kết của reporter node:test (spec, tap): tên test có thể chứa chữ "KHÔNG ĐẠT" — không phải công cụ tự báo. */
const RUNNER_LINE = /^\s*(?:[✔✖﹣▶ℹ]|(?:not )?ok \d|# (?:Subtest|tests|suites|pass|fail|cancelled|skipped|todo|duration_ms)\b)/;
const NOT_FOUND = /is not recognized as an internal or external command|command not found|: not found$/;
const LOG_CAP = 2 * 1024 * 1024;

// [2026-12-19 07:32 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a — digest đã biết vào recipe / source; còn lại liệt kê trong missing (không bao giờ đoán)
function digestParts(d: RecordOptions['digests'] = {}): { recipe: Record<string, unknown>; source: Record<string, string> } {
  const known: [string, string | null | undefined][] = [['config_digest', d.config], ['test_digest', d.test], ['fixture_digest', undefined], ['source_digest', d.source]];
  const recipe: Record<string, unknown> = Object.fromEntries(known.filter(([k, v]) => v && k !== 'source_digest'));
  recipe.missing = known.filter(([, v]) => !v).map(([k]) => k);
  return { recipe, source: d.source ? { source_digest: d.source } : {} };
}

/**
 * Options for `recordCommand`: the command, evidence root, repo, kind, scope and how to read its test report.
 * @bizcity-role TST CTR
 */
export interface RecordOptions {
  /** Lệnh gốc, như gõ sau `--`. */
  argv: string[];
  /** Thư mục sổ (…/.bizcity/evidence). */
  root: string;
  cwd?: string;
  repo: string;
  kind: 'test' | 'checker' | 'trust' | 'benchmark' | 'conformance' | 'smoke' | 'acceptance' | 'recovery';
  scope?: { mode: 'full' | 'partial'; name?: string; filter?: string; checks?: string[] };
  /** auto: có báo cáo thì đọc; require: phải có báo cáo đọc được, không thì UNKNOWN; off: không đọc. Mặc định: require nếu kind test. */
  report?: 'auto' | 'require' | 'off';
  /** JUnit mà lệnh tự ghi ra (vd --test-reporter=junit --test-reporter-destination=<tệp>). Tệp cũ bị gỡ trước khi chạy. */
  reportFile?: string;
  /** Reader for a report that is not node:test JUnit (e.g. Vitest JSON). Needs `reportFile`; counts then come from that file only. */
  readReport?: { runner: string; version?: string; parse: (text: string) => CaseCounts | null };
  timeoutMs?: number;
  retryOf?: string;
  parentRunId?: string;
  /** PHASE-009 UIU-06a — lượt nền để so (relations.comparison_run_id); phải là lượt đã chốt trong cùng sổ. */
  comparisonRunId?: string;
  failureRefs?: string[];
  toolVersion: string;
  /* [2026-12-19 07:32 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a — vân tay đầu vào của lượt (trường có sẵn của chuẩn): cái nào vắng / null thì nằm trong recipe.missing */
  digests?: { config?: string; test?: string; source?: string | null };
  coreVersion?: string;
  appVersion?: string;
  /** In đầu ra của lệnh ra màn hình (mặc định có). */
  echo?: boolean;
  env?: NodeJS.ProcessEnv;
  /** Tín hiệu huỷ từ bên ngoài (Ctrl+C của bọc) ⇒ ABORTED. */
  signal?: AbortSignal;
}

/**
 * Result of `recordCommand`: run id, status, reason, the command's exit code, case counts and any evidence error.
 * @bizcity-role TST CTR
 */
export interface RecordResult {
  run_id: string;
  status: string;
  reason?: { code: string; message?: string };
  /** Mã thoát của lệnh gốc (null nếu bị bọc dừng / không chạy được). */
  exitCode: number | null;
  counts?: CaseCounts;
  manifestPath?: string;
  /** Lỗi ghi bằng chứng (lệnh vẫn đã chạy). Có ⇒ bọc phải thoát khác 0. */
  evidenceError?: string;
  historyWarning?: string;
}

const quote = (a: string): string => (/^[A-Za-z0-9_@%+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`);
const git = (cwd: string, args: string[]): string | null => {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? r.stdout.trim() : null;
};

function killTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  else { try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch { /* đã thoát */ } } }
}

const same = (a: CaseCounts, b: CaseCounts): boolean => a.total === b.total && a.passed === b.passed && a.failed === b.failed && a.skipped === b.skipped && a.todo === b.todo && a.cancelled === b.cancelled;

// [2026-12-13 02:16 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-03 — repo dùng npm / yarn cũng có lock_digest (trước chỉ đọc pnpm-lock.yaml ⇒ app npm thiếu băm lock)
/**
 * sha256 of the repository's lock file (pnpm, npm or yarn), or null when there is none.
 * @bizcity-role TST
 * @bizcity-use Khi cần băm tệp khoá phụ thuộc (lock digest) để so hai lượt kiểm có dùng cùng bộ gói hay không.
 */
export function lockDigest(gitRoot: string | null): string | null {
  if (!gitRoot) return null;
  const found = ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock'].map((n) => path.join(gitRoot, n)).find((p) => existsSync(p));
  return found ? sha256Of(readFileSync(found)) : null;
}

// khác biệt giữa báo cáo node:test và báo cáo do app đọc (readReport) nằm ở đây, không rải điều kiện trong recordCommand
function reportFormat(reader: RecordOptions['readReport']) {
  if (!reader) {
    return {
      // [2026-12-16 12:27 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-06b — JUnit chuẩn (vitest) cũng đọc được; runner ghi đúng tên công cụ đã viết báo cáo
      parse: parseJunit, summary: parseRunnerSummaries, file: 'junit.xml', media: 'application/xml',
      runner: (counts: CaseCounts | null, junit: string | null): string => (junit ? junitRunner(junit) : counts ? 'node:test' : 'command'), version: process.version,
    };
  }
  return {
    parse: reader.parse, summary: () => ({ found: 0, counts: null }), file: 'report.txt', media: 'text/plain',
    runner: (_counts: CaseCounts | null, _junit: string | null): string => reader.runner, version: reader.version ?? process.version,
  };
}

/**
 * Chạy lệnh và ghi một lượt. Không ném lỗi vì sổ hỏng — trả evidenceError để bọc báo riêng (D5).
 * @bizcity-role TST
 */
export async function recordCommand(o: RecordOptions): Promise<RecordResult> {
  const cwd = path.resolve(o.cwd ?? process.cwd());
  const gitRoot = git(cwd, ['rev-parse', '--show-toplevel']);
  const redactOpt: RedactOptions = { roots: [cwd, ...(gitRoot ? [gitRoot] : []), o.root] };
  const scope = o.scope ?? { mode: 'full' };
  const reportMode = o.report ?? (o.kind === 'test' ? 'require' : 'auto'), format = reportFormat(o.readReport);
  const reportFile = o.reportFile ? path.resolve(cwd, o.reportFile) : null;
  const { run_id, started_at } = newRunId();
  let evidenceError: string | undefined;
  let opened = false;
  try { beginRun(o.root, { run_id, started_at, kind: o.kind, scope: { mode: scope.mode, ...(scope.name ? { name: scope.name } : {}) } }); opened = true; } catch (e) { evidenceError = (e as Error).message; }
  if (reportFile && existsSync(reportFile)) { try { unlinkSync(reportFile); } catch { /* sẽ bị coi là cũ nhờ mtime */ } }
  const t0wall = Date.now();

  // bọc chạy bên trong một node --test khác (test của chính nó, CI lồng): bỏ NODE_TEST_CONTEXT, không thì node --test lớp trong
  // tưởng mình là tiến trình con của runner và xuất v8-serializer thay vì báo cáo
  const env: NodeJS.ProcessEnv = { ...(o.env ?? process.env) };
  delete env.NODE_TEST_CONTEXT;

  const t0 = performance.now();
  let says = false; let notFound = false; let timedOut = false; let aborted = false;
  const chunks: Buffer[] = []; let logBytes = 0; let truncated = false;
  const carry = { out: '', err: '' };
  const scan = (l: string): void => { if (!RUNNER_LINE.test(l) && SAYS_FAIL.test(l)) says = true; if (NOT_FOUND.test(l)) notFound = true; };
  const onData = (to: NodeJS.WriteStream, key: 'out' | 'err') => (b: Buffer): void => {
    if (o.echo !== false) to.write(b);
    if (logBytes + b.length <= LOG_CAP) { chunks.push(b); logBytes += b.length; } else truncated = true;
    const lines = (carry[key] + b.toString('utf8')).split(/\r?\n/);
    carry[key] = lines.pop() ?? '';
    lines.forEach(scan);
  };

  const cmd = o.argv.map(quote).join(' ');
  const exit = await new Promise<{ code: number | null; spawnError?: string }>((resolve) => {
    let child;
    try {
      child = spawn(cmd, { cwd, env, shell: true, stdio: ['inherit', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
    } catch (e) { resolve({ code: null, spawnError: (e as Error).message }); return; }
    child.stdout?.on('data', onData(process.stdout, 'out'));
    child.stderr?.on('data', onData(process.stderr, 'err'));
    const timer = o.timeoutMs ? setTimeout(() => { timedOut = true; killTree(child.pid); }, o.timeoutMs) : undefined;
    const onAbort = (): void => { aborted = true; killTree(child.pid); };
    o.signal?.addEventListener('abort', onAbort, { once: true });
    if (o.signal?.aborted) onAbort();
    child.on('error', (e) => { if (timer) clearTimeout(timer); resolve({ code: null, spawnError: e.message }); });
    child.on('close', (code) => { if (timer) clearTimeout(timer); o.signal?.removeEventListener('abort', onAbort); resolve({ code }); });
  });
  scan(carry.out); scan(carry.err);
  const duration_ms = Math.max(0, Math.round(performance.now() - t0));
  const finished_at = new Date(Math.max(Date.parse(started_at), Date.now())).toISOString();
  // bọc tự dừng lệnh (quá giờ / bị ngắt): mã thoát là của taskkill / tín hiệu, không phải của lệnh ⇒ chưa biết (null, R-VR-2)
  if (timedOut || aborted) exit.code = null;

  // báo cáo: khối tổng kết trên đầu ra; JUnit nếu lệnh tự ghi (phải mới hơn lúc bắt đầu, khớp khối tổng kết nếu có cả hai)
  const rawLog = Buffer.concat(chunks).toString('utf8');
  // [2026-12-13 02:16 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-03 — bộ đọc báo cáo của app (Vitest JSON…): có nó thì KHÔNG đọc khối tổng kết node:test trong log (log của test có thể in chữ giống)
  const summary = reportMode === 'off' ? { found: 0, counts: null } : format.summary(rawLog);
  let junitXml: string | null = null; let junitCounts: CaseCounts | null = null; let junitBad = false;
  if (reportMode !== 'off' && reportFile && existsSync(reportFile) && statSync(reportFile).mtimeMs >= t0wall - 1000) {
    const raw = readFileSync(reportFile, 'utf8');
    junitCounts = format.parse(raw);
    junitBad = !junitCounts;
    junitXml = redactText(raw, redactOpt).replace(/hostname="[^"]*"/g, 'hostname="<host>"');
  }
  const mismatch = !!(junitCounts && summary.counts && !same(junitCounts, summary.counts));
  const counts: CaseCounts | null = junitCounts ?? summary.counts;
  const unreadable = junitBad || (summary.found > 0 && !summary.counts && !junitCounts) || mismatch;
  const log = redactText(rawLog, redactOpt) + (truncated ? '\n[… cắt ở 2 MiB]\n' : '');

  // trạng thái (D4)
  const commit = gitRoot ? git(cwd, ['rev-parse', 'HEAD']) : null;
  let status: string; let reason: { code: string; message?: string } | undefined;
  if (aborted) { status = 'ABORTED'; reason = { code: 'INTERRUPTED', message: 'lệnh bị ngắt trước khi xong' }; }
  else if (timedOut) { status = 'TIMEOUT'; reason = { code: 'TIMEOUT', message: `quá ${o.timeoutMs} ms, đã dừng cây tiến trình` }; }
  else if (exit.spawnError || exit.code === 127 || (exit.code !== 0 && notFound)) { status = 'ERROR'; reason = { code: 'TOOL_ERROR', message: `không chạy được lệnh${exit.spawnError ? `: ${exit.spawnError}` : ''}` }; }
  else if (exit.code !== 0) { status = 'FAIL'; reason = { code: counts && counts.failed + counts.cancelled > 0 ? 'TESTS_FAILED' : 'COMMAND_FAILED', message: `mã thoát ${exit.code}${counts ? ` · hỏng ${counts.failed} · huỷ ${counts.cancelled}` : ''}` }; }
  else if (says) { status = 'FAIL'; reason = { code: 'TOOL_SAYS_FAIL', message: 'mã thoát 0 nhưng công cụ tự báo KHÔNG ĐẠT (L-165)' }; }
  else if (unreadable) { status = 'UNKNOWN'; reason = { code: 'REPORT_UNREADABLE', message: mismatch ? 'JUnit và khối tổng kết của runner lệch nhau' : 'báo cáo cụt hoặc tổng không khớp' }; }
  else if (reportMode === 'require' && !counts) { status = 'UNKNOWN'; reason = { code: 'NO_REPORT', message: 'thoát 0 nhưng không có báo cáo của runner — không biết đã chạy ca nào' }; }
  else if (counts && counts.failed + counts.cancelled > 0) { status = 'FAIL'; reason = { code: 'TESTS_FAILED', message: `mã thoát 0 nhưng hỏng ${counts.failed} · huỷ ${counts.cancelled}` }; }
  else if (counts && counts.total === 0) { status = 'SKIPPED'; reason = { code: 'NO_TESTS', message: 'không có ca nào chạy' }; }
  else if (!commit) { status = 'UNKNOWN'; reason = { code: 'NO_COMMIT', message: 'không xác định được commit — không thể PASS (R-VR-3)' }; }
  else status = 'PASS';

  const result: RecordResult = { run_id, status, ...(reason ? { reason } : {}), exitCode: exit.code, ...(counts ? { counts } : {}), ...(evidenceError ? { evidenceError } : {}) };
  if (!opened) return result;

  try {
    const artifacts: Artifact[] = [];
    if (junitXml !== null) artifacts.push(addArtifact(o.root, run_id, format.file, junitXml, { media_type: format.media }));
    artifacts.push(addArtifact(o.root, run_id, 'output.log', log, { media_type: 'text/plain' }));
    const lock = lockDigest(gitRoot);
    const dirty = gitRoot ? (git(cwd, ['status', '--porcelain']) ?? '') !== '' : null;
    const reasonOut = reason ? { code: reason.code, ...(reason.message ? { message: redactText(reason.message, redactOpt).slice(0, 400) } : {}) } : undefined;
    const manifest: Manifest = {
      schema: 'bizcity_verification_run@1', run_id, repo: o.repo,
      scope: { mode: scope.mode, ...(scope.name ? { name: redactText(scope.name, redactOpt).slice(0, 400) } : {}), ...(scope.filter ? { filter: redactText(scope.filter, redactOpt).slice(0, 400) } : {}), ...(scope.checks?.length ? { checks: scope.checks } : {}) },
      kind: o.kind, runner: format.runner(counts, junitCounts ? junitXml : null), runner_version: format.version,
      source: { ...(commit ? { commit } : {}), dirty, ...digestParts(o.digests).source, ...(lock ? { lock_digest: lock } : {}), ...(o.coreVersion ? { core_version: o.coreVersion } : {}), ...(o.appVersion ? { app_version: o.appVersion } : {}) },
      recipe: { command: redactCommand(o.argv, redactOpt), ...digestParts(o.digests).recipe },
      environment: { type: env.CI ? 'ci' : 'local', os: process.platform, arch: process.arch, runtime: `node ${process.version}`, ...(/^postgres/.test(env.TEST_DATABASE_URL ?? '') ? { db_engine: 'postgres' } : {}) },
      started_at, finished_at, duration_ms, status, exit_code: exit.code,
      ...(reasonOut ? { reason: reasonOut } : {}),
      ...(counts ? { counts } : {}),
      metrics: [], artifacts,
      relations: { ...(o.retryOf ? { retry_of: o.retryOf } : {}), ...(o.parentRunId ? { parent_run_id: o.parentRunId } : {}), ...(o.comparisonRunId ? { comparison_run_id: o.comparisonRunId } : {}), ...(o.failureRefs?.length ? { failure_refs: o.failureRefs } : {}) },
      provenance: { type: 'machine', tool: TOOL, tool_version: o.toolVersion, ...(env.GITHUB_RUN_ID ? { ci_run_ref: `github:${env.GITHUB_REPOSITORY ?? '?'}/actions/runs/${env.GITHUB_RUN_ID}` } : {}) },
    };
    const c = commitRun(o.root, manifest);
    result.manifestPath = c.manifestPath;
    if (c.history !== 'ok') result.historyWarning = c.history;
  } catch (e) {
    result.evidenceError = e instanceof EvidenceError ? e.message : `WRITE_FAILED: ${(e as Error).message}`;
  }
  return result;
}
