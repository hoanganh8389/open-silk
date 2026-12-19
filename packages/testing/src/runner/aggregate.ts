// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-13 02:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-03 — phán kết quả lượt cha (hàm thuần): thiếu / trùng / thừa / lệch nguồn / bỏ qua không khai / dọn lỗi ⇒ không bao giờ Full PASS
import type { CaseCounts } from '../evidence/index.js';
import type { AllowedSkip } from './config.js';
import type { SourceState, TestPlan } from './plan.js';
import { caseCounts, type FileOutcome } from './report.js';

/** What one batch produced: its child run, the source it saw and the outcome of each file (null = no readable report). */
export interface BatchResult {
  batch: number;
  run_id: string | null;
  /** sha256 of the child manifest when the batch ended; lets a later reader detect an edited child. */
  manifest_sha256?: string;
  status: string;
  source: SourceState;
  files: FileOutcome[] | null;
  duration_ms: number;
  // [2026-12-17 09:19 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-1 — lúc mẻ xong, tính từ đầu lượt: đo thời gian tới lỗi đầu tiên */
  ended_ms?: number;
  evidenceError?: string;
  cleanupError?: string;
  /* [2026-12-19 07:59 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — mẻ không chạy, kết quả lấy từ lượt con này (status REUSED_VERIFIED) */
  reused_from?: string;
}

/**
 * A batch result that counts as passing: run and passed, or reused from a verified passing run.
 * @bizcity-role TST
 */
export const batchOk = (r: Pick<BatchResult, 'status'>): boolean => r.status === 'PASS' || r.status === 'REUSED_VERIFIED';

/** One reason a run is not a PASS. */
export interface Problem { code: string; batch?: number; file?: string; message: string }

/**
 * Judged result of a whole run.
 * @bizcity-role TST CTR
 */
export interface Verdict {
  status: 'PASS' | 'FAIL' | 'BLOCKED' | 'UNKNOWN' | 'TIMEOUT' | 'ABORTED' | 'ERROR';
  /** PASS over the whole frozen scope on a clean tree: the only thing a release gate may accept. */
  full: boolean;
  problems: Problem[];
  counts: CaseCounts;
  filesExpected: number;
  filesTerminal: number;
  /* [2026-12-19 07:59 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — số tệp lấy từ lượt cũ: > 0 ⇒ không bao giờ full */
  filesReused: number;
}

/** What happened to the run as a whole, besides the batches. */
export interface RunFacts { timedOut: boolean; aborted: boolean; sourceAfter: SourceState; testDigestAfter: string }

const BATCH_CODE: Record<string, string> = { FAIL: 'BATCH_FAILED', TIMEOUT: 'BATCH_TIMEOUT', ABORTED: 'BATCH_ABORTED', ERROR: 'BATCH_ERROR' };
const sameSource = (a: SourceState, b: SourceState): boolean => a.commit === b.commit && a.lock_digest === b.lock_digest;

function batchProblems(plan: TestPlan, r: BatchResult): Problem[] {
  const rules: [boolean, string, string][] = [
    [!batchOk(r), BATCH_CODE[r.status] ?? 'BATCH_NOT_PASS', `batch ${r.batch} is ${r.status}`],
    [!r.run_id || !!r.evidenceError, 'EVIDENCE_ERROR', r.evidenceError ?? 'no child run was recorded'],
    // [2026-12-19 08:10 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — mẻ dùng lại đến từ commit khác theo thiết kế; lockfile đã nằm trong khoá dùng lại
    [!r.reused_from && !sameSource(plan.source, r.source), 'SOURCE_MISMATCH', 'commit or lock file differs from the plan'],
    [!!r.cleanupError, 'CLEANUP_FAILED', r.cleanupError ?? ''],
    [!r.files, 'REPORT_MISSING', 'no readable report'],
  ];
  return rules.filter(([broken]) => broken).map(([, code, message]) => ({ code, batch: r.batch, message }));
}

/** Ghép tệp được báo vào đúng mẻ của nó: tệp ngoài mẻ hoặc báo hai lần là vấn đề. */
function collect(batch: TestPlan['batches'][number], files: FileOutcome[], seen: Map<string, FileOutcome>): Problem[] {
  const problems: Problem[] = [];
  for (const f of files) {
    if (!batch.files.includes(f.file)) problems.push({ code: 'FILE_UNEXPECTED', batch: batch.id, file: f.file, message: 'ran outside its batch' });
    else if (seen.has(f.file)) problems.push({ code: 'FILE_DUPLICATE', batch: batch.id, file: f.file, message: 'reported twice' });
    else seen.set(f.file, f);
  }
  return problems;
}

function scopeProblems(plan: TestPlan, results: BatchResult[]): { problems: Problem[]; seen: Map<string, FileOutcome> } {
  const problems: Problem[] = [];
  const seen = new Map<string, FileOutcome>();
  for (const batch of plan.batches) {
    const hits = results.filter((r) => r.batch === batch.id);
    if (!hits.length) problems.push({ code: 'BATCH_MISSING', batch: batch.id, message: `batch ${batch.id} never ran` });
    if (hits.length > 1) problems.push({ code: 'BATCH_DUPLICATE', batch: batch.id, message: `batch ${batch.id} reported twice` });
    problems.push(...collect(batch, hits[0]?.files ?? [], seen));
  }
  for (const file of plan.files) if (!seen.has(file)) problems.push({ code: 'FILE_MISSING', file, message: 'no outcome for this file' });
  return { problems, seen };
}

function fileProblems(files: Iterable<FileOutcome>, allow: AllowedSkip[]): Problem[] {
  const out: Problem[] = [];
  for (const f of files) {
    const skipped = f.skipped + f.todo;
    // [2026-12-20 12:14 AM Johnny Chu - Chu Hoàng Anh] L-160 — sập native có mã riêng; vẫn là FAIL, không tự chạy lại
    if (f.crash) out.push({ code: 'FILE_CRASHED', file: f.file, message: `the test process died (${f.crash}); no result for its remaining cases` });
    else if (f.failed) out.push({ code: 'FILE_FAILED', file: f.file, message: `${f.failures} failed case(s)` });
    if (skipped > (allow.find((a) => a.file === f.file)?.max ?? 0)) out.push({ code: 'SKIP_NOT_ALLOWED', file: f.file, message: `${skipped} skipped or todo case(s) not declared in allowSkips` });
    if (f.notRun) out.push({ code: 'FILE_NOT_RUN', file: f.file, message: `${f.notRun} case(s) never ran (the worker stopped before they finished)` });
    if (!f.failed && f.passed + skipped + f.notRun === 0) out.push({ code: 'FILE_EMPTY', file: f.file, message: 'no test case ran' });
  }
  return out;
}

// [2026-12-19 11:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c — còn tệp hoãn ⇒ lượt là UNKNOWN (không bao giờ PASS) dù mọi tệp đã chạy đều xanh
const deferredProblem = ({ deferred: d }: TestPlan): Problem[] => (d ? [{ code: 'FILES_DEFERRED', message: `${d.length} file(s) not selected; their result is unknown` }] : []);

function runProblems(plan: TestPlan, facts: RunFacts): Problem[] {
  const changed = !sameSource(plan.source, facts.sourceAfter) || facts.testDigestAfter !== plan.test_digest;
  const rules: [boolean, string, string][] = [
    [facts.aborted, 'RUN_ABORTED', 'the run was interrupted'],
    [facts.timedOut, 'RUN_TIMEOUT', 'the run exceeded its total time limit'],
    [changed, 'SOURCE_CHANGED', 'commit, lock file or test files changed during the run'],
    [!plan.source.commit, 'NO_COMMIT', 'not a git commit'],
  ];
  return rules.filter(([broken]) => broken).map(([, code, message]) => ({ code, message }));
}

// thứ tự = mức nặng: lỗi thật trước, rồi dừng giữa chừng, rồi thiếu bằng chứng, cuối là thiếu điều kiện
const STATUS_BY_CODE: [Verdict['status'], string[]][] = [
  ['FAIL', ['FILE_FAILED', 'FILE_CRASHED', 'BATCH_FAILED']],
  ['ABORTED', ['RUN_ABORTED', 'BATCH_ABORTED']],
  ['TIMEOUT', ['RUN_TIMEOUT', 'BATCH_TIMEOUT']],
  ['ERROR', ['FILE_NOT_RUN', 'BATCH_ERROR', 'EVIDENCE_ERROR', 'CLEANUP_FAILED', 'SOURCE_CHANGED', 'SOURCE_MISMATCH']],
  ['BLOCKED', ['SKIP_NOT_ALLOWED']],
];

/**
 * Judge a run from its frozen plan and batch results. Anything missing or doubtful is never a PASS.
 * @bizcity-role TST
 * @bizcity-use Khi cần gộp kết quả nhiều mẻ test (parent / child) và quyết có được coi là Full PASS để phát hành không.
 */
export function judgeRun(plan: TestPlan, results: BatchResult[], facts: RunFacts, allow: AllowedSkip[]): Verdict {
  const scope = scopeProblems(plan, results);
  const problems = [...results.flatMap((r) => batchProblems(plan, r)), ...scope.problems, ...fileProblems(scope.seen.values(), allow), ...runProblems(plan, facts), ...deferredProblem(plan)];
  const found = STATUS_BY_CODE.find(([, codes]) => problems.some((p) => codes.includes(p.code)))?.[0];
  const status = found ?? (problems.length ? 'UNKNOWN' : 'PASS');
  return {
    status, full: status === 'PASS' && plan.scope === 'full' && plan.source.dirty === false && !results.some((r) => r.reused_from), problems,
    counts: caseCounts([...scope.seen.values()]), filesExpected: plan.files.length, filesTerminal: scope.seen.size,
    filesReused: results.filter((r) => r.reused_from).reduce((n, r) => n + (r.files?.length ?? 0), 0),
  };
}
