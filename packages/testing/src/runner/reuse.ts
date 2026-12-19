// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 07:59 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — dùng lại kết quả một mẻ từ CHÍNH sổ bằng chứng (không sổ thứ hai):
//   chỉ khi lượt con nguồn PASS, cây sạch, sổ nguyên vẹn, lượt cha có kết quả từng tệp, và CHƯA TỪNG có lượt nào cùng
//   vân tay mà không PASS (flaky / FAIL / SKIP / dừng ⇒ không bao giờ dùng lại). Mẻ dùng lại là REUSED_VERIFIED, không phải PASS chạy.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { canonicalJson, listRuns, runDir, sha256Of, verifyRun, type Manifest } from '../evidence/index.js';
import type { BatchResult, Problem } from './aggregate.js';
import type { FileOutcome } from './report.js';

/** Everything a batch result depends on, as recorded in a child manifest; null ⇒ the run can never be reused. */
export interface ReuseKeyParts {
  repo: string; config: string; test: string; source: string; lock: string | null;
  os: string; arch: string; runtime: string; db: string | null; tool: string;
}

/** A batch the ledger can answer without running it. */
export interface ReuseHit {
  batch: number; from: string; manifest_sha256: string; files: FileOutcome[];
  /** Duration of the source batch: the worker time a reuse avoids. */
  source_ms: number;
}
// [2026-12-19 08:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — mã lý do trượt, đếm được (không đọc từ câu chữ)
/** Countable reason of a miss. */
export type MissCode = 'no_source_digest' | 'no_earlier_run' | 'not_pass' | 'dirty' | 'evidence' | 'outcome';
/** Why a batch must run. */
export interface ReuseMiss { batch: number; code: MissCode; why: string }

/**
 * What a run did with the evidence cache, measured (aggregate.json › reuse). `check`: the hits were run again and compared.
 * @bizcity-role TST CTR
 */
export interface ReuseStats {
  check: boolean; batches: number; eligible: number; hits: number;
  misses: Partial<Record<MissCode, number>>;
  /** Cost of using the cache: fingerprint + ledger lookup + evidence verification. */
  lookup_ms: number;
  /** Cross-check run that turned reuse off. */
  blocked_by?: string;
}

/** A hit whose batch, run again on the same inputs, gave another result. */
export interface FalseHit { batch: number; from: string; run_id: string | null; files: string[] }

/**
 * Reuse key of a recorded child run: the fields `--fingerprint` writes plus lockfile, platform, Node, database engine
 * and runner version. No source digest (area not fully known) ⇒ null.
 * @bizcity-role TST
 */
export function keyOfManifest(m: Manifest): string | null {
  const d = digestsOf(m);
  return d && m.kind === 'test' ? keyOf({ repo: m.repo, ...d, ...platformOf(m) }) : null;
}

// [2026-12-19 08:36 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — tách phần digest của khoá (độ phức tạp ≤ 10)
function digestsOf(m: Manifest): Pick<ReuseKeyParts, 'config' | 'test' | 'source' | 'lock'> | null {
  const r = m.recipe ?? {}; const s = m.source ?? {};
  if (!s.source_digest || !r.test_digest || !r.config_digest) return null;
  return { config: r.config_digest, test: r.test_digest, source: s.source_digest, lock: s.lock_digest ?? null };
}

// [2026-12-19 08:34 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — tách phần môi trường của khoá (giữ độ phức tạp dưới ngưỡng lean)
function platformOf(m: Manifest): Pick<ReuseKeyParts, 'os' | 'arch' | 'runtime' | 'db' | 'tool'> {
  const e = m.environment ?? {};
  return { os: e.os, arch: e.arch, runtime: e.runtime, db: e.db_engine ?? null, tool: m.provenance?.tool_version };
}

/**
 * Canonical reuse key from its parts.
 * @bizcity-role TST
 */
export const keyOf = (p: ReuseKeyParts): string => sha256Of(canonicalJson(p));

interface Seen { run_id: string; status: string; dirty: unknown; finished: string; parent?: string }

function indexLedger(root: string): Map<string, Seen[]> {
  const index = new Map<string, Seen[]>();
  for (const r of listRuns(root)) {
    const key = r.manifest ? keyOfManifest(r.manifest) : null;
    if (!key || !r.manifest?.relations?.parent_run_id) continue;
    const list = index.get(key) ?? [];
    list.push({ run_id: r.run_id, status: r.status, dirty: r.manifest.source?.dirty, finished: r.manifest.finished_at ?? '', parent: r.manifest.relations.parent_run_id });
    index.set(key, list);
  }
  return index;
}

/** Kết quả từng tệp của lượt con, đọc từ aggregate.json của lượt cha; băm manifest con phải khớp lúc cha chốt. */
function outcomeOf(root: string, c: Seen): { files: FileOutcome[]; sha: string; ms: number } | null {
  try {
    // [2026-12-19 08:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — lượt cha thấy vấn đề ở mẻ này (lệch commit, dọn lỗi…) hoặc nguồn đổi giữa chừng ⇒ vân tay chụp lúc đầu lượt không còn đúng ⇒ không dùng
    const agg = JSON.parse(readFileSync(path.join(runDir(root, c.parent!), 'artifacts', 'aggregate.json'), 'utf8')) as { problems: Problem[]; batches: BatchResult[] };
    const b = agg.batches.find((x) => x.run_id === c.run_id);
    if (!b || agg.problems.some((p) => p.code === 'SOURCE_CHANGED' || p.batch === b.batch)) return null;
    const sha = sha256Of(readFileSync(path.join(runDir(root, c.run_id), 'manifest.json'), 'utf8'));
    // [2026-12-19 08:05 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — không dùng lại từ SKIP: tệp có ca skip / todo / chưa chạy / hỏng ⇒ không
    if (!b.files?.length || b.manifest_sha256 !== sha || b.files.some((f) => f.failed || f.notRun || f.skipped || f.todo)) return null;
    return { files: b.files, sha, ms: b.duration_ms };
  } catch { return null; }
}

const MISS_WHY = {
  dirty: 'earlier passing runs saw a dirty tree',
  evidence: 'the earlier passing run has missing, edited or unindexed evidence',
  outcome: 'the earlier run has no clean per-file result (skipped case, parent problem or source changed during the run)',
};

function pick(root: string, batch: number, list: Seen[] | undefined): ReuseHit | ReuseMiss {
  if (!list?.length) return { batch, code: 'no_earlier_run', why: 'no earlier run with this fingerprint' };
  const bad = list.find((x) => x.status !== 'PASS');
  if (bad) return { batch, code: 'not_pass', why: `run ${bad.run_id} with this fingerprint was ${bad.status}: never reused (failed or flaky)` };
  let code: keyof typeof MISS_WHY = 'dirty';
  for (const c of [...list].sort((a, b) => (a.finished < b.finished ? 1 : -1))) {
    // [2026-12-19 08:03 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — bằng chứng nguồn phải sạch hoàn toàn: artifact mất (complete=false) hay chưa vào chỉ mục (không chứng minh được chưa bị sửa) ⇒ không dùng
    if (c.dirty !== false) continue;
    if (verifyRun(root, c.run_id).problems.length) { code = 'evidence'; continue; }
    const out = outcomeOf(root, c);
    if (out) return { batch, from: c.run_id, manifest_sha256: out.sha, files: out.files, source_ms: out.ms };
    code = 'outcome';
  }
  return { batch, code, why: MISS_WHY[code] };
}

/**
 * For each batch (id ⇒ reuse key), the newest verified passing child run with the same key, or why there is none.
 * @bizcity-role TST
 * @bizcity-use Khi cần bỏ chạy lại một nhóm test mà kết quả cũ còn dùng được (test evidence reuse) mà vẫn có bằng chứng kiểm được.
 */
export function findReuse(root: string, wanted: Map<number, string | null>): Map<number, ReuseHit | ReuseMiss> {
  const index = indexLedger(root);
  const out = new Map<number, ReuseHit | ReuseMiss>();
  for (const [batch, key] of wanted) out.set(batch, key ? pick(root, batch, index.get(key)) : { batch, code: 'no_source_digest', why: 'no source digest: the area of this batch is not fully known' });
  return out;
}

/**
 * True for a hit.
 * @bizcity-role TST
 */
export const isHit = (r: ReuseHit | ReuseMiss): r is ReuseHit => 'from' in r;

/**
 * Count hits and misses of one lookup.
 * @bizcity-role TST
 */
export function reuseStats(found: Map<number, ReuseHit | ReuseMiss>, check: boolean, lookup_ms: number): ReuseStats {
  const all = [...found.values()];
  const misses: ReuseStats['misses'] = {};
  for (const r of all) if (!isHit(r)) misses[r.code] = (misses[r.code] ?? 0) + 1;
  return { check, batches: all.length, eligible: all.length - (misses.no_source_digest ?? 0), hits: all.filter(isHit).length, misses, lookup_ms: Math.round(lookup_ms) };
}

const changedFilesOf = (a: FileOutcome[], b: FileOutcome[]): string[] => {
  const before = new Map(a.map((f) => [f.file, canonicalJson(f)]));
  return b.filter((f) => before.get(f.file) !== canonicalJson(f)).map((f) => f.file);
};

/**
 * Compare hits with what the same batches gave when run again: `checked` = batches that ended PASS or FAIL,
 * `falseHits` = those with another result. An aborted or broken rerun proves nothing and is not counted.
 * @bizcity-role TST
 * @bizcity-use Khi cần biết kết quả test dùng lại có sai không (cross-check, false cache hit) bằng cách chạy lại và so.
 */
export function crossCheck(hits: Map<number, ReuseHit>, results: BatchResult[]): { checked: number; falseHits: FalseHit[] } {
  const done = results.filter((r) => hits.has(r.batch) && (r.status === 'FAIL' || (r.status === 'PASS' && r.files)));
  const falseHits = done.flatMap((r): FalseHit[] => {
    const hit = hits.get(r.batch)!;
    const files = r.files ? changedFilesOf(hit.files, r.files) : hit.files.map((f) => f.file);
    return files.length || r.status === 'FAIL' ? [{ batch: r.batch, from: hit.from, run_id: r.run_id, files }] : [];
  });
  return { checked: done.length, falseHits };
}

/**
 * The run whose cross-check found a false hit, when no later cross-check came back clean: reuse stays off until then.
 * @bizcity-role TST
 */
export function reuseBlockedBy(root: string, repo: string): string | null {
  const value = (m: Manifest, key: string): number => Number(m.metrics?.find((x: { key: string }) => x.key === key)?.value ?? 0);
  const checks = listRuns(root).filter((r) => r.manifest?.repo === repo && value(r.manifest, 'reuse_checked') > 0);
  const last = checks.sort((a, b) => ((a.manifest!.finished_at ?? '') < (b.manifest!.finished_at ?? '') ? 1 : -1))[0];
  return last && value(last.manifest!, 'reuse_false_hits') > 0 ? last.run_id : null;
}
