// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P1 (ADR-0016 Q-EL-2) — @bizcity/testing/evidence: Sổ bằng chứng kiểm chứng (Evidence Ledger).
//   P1: khuôn bizcity_verification_run@1 (bản ghim từ bizcity-platform) + bộ kiểm. Bộ ghi lượt (P2) thêm sau. Chỉ node:* — không nạp lõi.
import { VR_SCHEMA, VR_SCHEMA_SHA256, VR_STANDARD, VR_VECTORS, VR_VECTORS_SHA256 } from './chuan-ghim.js';
import { checkRunWith, type RunError } from './validate.js';

export { VR_SCHEMA, VR_SCHEMA_SHA256, VR_STANDARD, VR_VECTORS, VR_VECTORS_SHA256 };
export { canonicalJson, canonicalSha, mergePatch, runStamp, runVectors, LEAKS, type RunError } from './validate.js';

/** Kiểm một manifest bizcity_verification_run@1. Rỗng = hợp lệ; mỗi lỗi nêu luật (`schema` hoặc R-VR-n). */
export function checkRun(run: unknown): RunError[] {
  return checkRunWith(VR_SCHEMA, run);
}
