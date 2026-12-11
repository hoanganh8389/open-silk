// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 (ADR-0016 Q-EL-2) — @bizcity/testing/evidence: Sổ bằng chứng kiểm chứng (Evidence Ledger).
//   P1: khuôn bizcity_verification_run@1 (bản ghim từ bizcity-platform) + bộ kiểm. Bộ ghi lượt (P2) thêm sau. Chỉ node:* — không nạp lõi.
import { VR_SCHEMA, VR_SCHEMA_SHA256, VR_STANDARD, VR_VECTORS, VR_VECTORS_SHA256 } from './chuan-ghim.js';
import { checkRunWith, type RunError } from './validate.js';

export { VR_SCHEMA, VR_SCHEMA_SHA256, VR_STANDARD, VR_VECTORS, VR_VECTORS_SHA256 };
export { canonicalJson, canonicalSha, mergePatch, runStamp, runVectors, LEAKS, type RunError } from './validate.js';

/**
 * Kiểm một manifest bizcity_verification_run@1. Rỗng = hợp lệ; mỗi lỗi nêu luật (`schema` hoặc R-VR-n).
 * @bizcity-role TST
 */
export function checkRun(run: unknown): RunError[] {
  return checkRunWith(VR_SCHEMA, run);
}
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 (ADR-0016 D3, D5, D8) — bộ ghi lượt + sổ cục bộ + lọc riêng tư + đọc JUnit của node:test.
export { parseNodeJunit, parseRunnerSummaries, type CaseCounts } from './junit.js';
export { redactText, redactCommand, type RedactOptions } from './redact.js';
export {
  EvidenceError, RUN_ID_RE, newRunId, runDir, beginRun, addArtifact, commitRun, appendHistory, readHistory, rebuildHistory, listRuns, latestRun,
  verifyRun, verifyRunDir, importRun, pinRun, isPinned, gc, writeOnce, withLock, sha256Of, hostTag,
  type Artifact, type CommitResult, type HistoryEntry, type Manifest, type Problem, type RunInfo,
} from './store.js';
export { recordCommand, SAYS_FAIL, TOOL, type RecordOptions, type RecordResult } from './record.js';
