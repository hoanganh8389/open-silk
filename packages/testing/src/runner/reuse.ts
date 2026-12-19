// @bizcity-layer T testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 07:59 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — dùng lại kết quả một mẻ từ CHÍNH sổ bằng chứng (không sổ thứ hai):
//   chỉ khi lượt con nguồn PASS, cây sạch, sổ nguyên vẹn, lượt cha có kết quả từng tệp, và CHƯA TỪNG có lượt nào cùng
//   vân tay mà không PASS (flaky / FAIL / SKIP / dừng ⇒ không bao giờ dùng lại). Mẻ dùng lại là REUSED_VERIFIED, không phải PASS chạy.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { canonicalJson, listRuns, runDir, sha256Of, verifyRun, type Manifest } from '../evidence/index.js';
import type { FileOutcome } from './report.js';

/** Everything a batch result depends on, as recorded in a child manifest; null ⇒ the run can never be reused. */
export interface ReuseKeyParts {
  repo: string; config: string; test: string; source: string; lock: string | null;
  os: string; arch: string; runtime: string; db: string | null; tool: string;
}

/** A batch the ledger can answer without running it. */
export interface ReuseHit { batch: number; from: string; manifest_sha256: string; files: FileOutcome[] }
/** Why a batch must run. */
export interface ReuseMiss { batch: number; why: string }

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
function outcomeOf(root: string, c: Seen): { files: FileOutcome[]; sha: string } | null {
  try {
    const agg = JSON.parse(readFileSync(path.join(runDir(root, c.parent!), 'artifacts', 'aggregate.json'), 'utf8')) as { batches: { run_id: string | null; manifest_sha256?: string; files: FileOutcome[] | null }[] };
    const b = agg.batches.find((x) => x.run_id === c.run_id);
    const sha = sha256Of(readFileSync(path.join(runDir(root, c.run_id), 'manifest.json'), 'utf8'));
    // [2026-12-19 08:05 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — không dùng lại từ SKIP: tệp có ca skip / todo / chưa chạy / hỏng ⇒ không
    if (!b?.files?.length || b.manifest_sha256 !== sha || b.files.some((f) => f.failed || f.notRun || f.skipped || f.todo)) return null;
    return { files: b.files, sha };
  } catch { return null; }
}

function pick(root: string, batch: number, list: Seen[] | undefined): ReuseHit | ReuseMiss {
  if (!list?.length) return { batch, why: 'no earlier run with this fingerprint' };
  const bad = list.find((x) => x.status !== 'PASS');
  if (bad) return { batch, why: `run ${bad.run_id} with this fingerprint was ${bad.status}: never reused (failed or flaky)` };
  for (const c of [...list].sort((a, b) => (a.finished < b.finished ? 1 : -1))) {
    // [2026-12-19 08:03 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — bằng chứng nguồn phải sạch hoàn toàn: artifact mất (complete=false) hay chưa vào chỉ mục (không chứng minh được chưa bị sửa) ⇒ không dùng
    if (c.dirty !== false || verifyRun(root, c.run_id).problems.length) continue;
    const out = outcomeOf(root, c);
    if (out) return { batch, from: c.run_id, manifest_sha256: out.sha, files: out.files };
  }
  return { batch, why: 'earlier passing runs are on a dirty tree, have missing / unindexed evidence, or lack per-file results' };
}

/**
 * For each batch (id ⇒ reuse key), the newest verified passing child run with the same key, or why there is none.
 * @bizcity-role TST
 * @bizcity-use Khi cần bỏ chạy lại một nhóm test mà kết quả cũ còn dùng được (test evidence reuse) mà vẫn có bằng chứng kiểm được.
 */
export function findReuse(root: string, wanted: Map<number, string | null>): Map<number, ReuseHit | ReuseMiss> {
  const index = indexLedger(root);
  const out = new Map<number, ReuseHit | ReuseMiss>();
  for (const [batch, key] of wanted) out.set(batch, key ? pick(root, batch, index.get(key)) : { batch, why: 'no source digest: the area of this batch is not fully known' });
  return out;
}

/**
 * True for a hit.
 * @bizcity-role TST
 */
export const isHit = (r: ReuseHit | ReuseMiss): r is ReuseHit => 'from' in r;
