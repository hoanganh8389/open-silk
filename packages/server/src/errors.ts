// @bizcity-layer S server
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 05:00 PM Johnny Chu - Chu Hoàng Anh] UAR-01 (docs/uar/20 §3) — lỗi có cấu trúc của Runner: mã UAR_*, chi tiết, cách sửa (tiếng Anh — chữ hiện cho dev / vận hành, Q-UAR-1).

/**
 * Error codes of the app runner (`UAR_*`): configuration, module plan, lock drift, schema, database role, state, release artifact and backup errors.
 * @bizcity-role TRS CTR
 */
export type UarCode =
  | 'UAR_CONFIG_MISSING' | 'UAR_CONFIG_DEV_IN_PROD'
  | 'UAR_MODULE_PLAN' | 'UAR_MODULE_NOT_INSTALLED' | 'UAR_LOCK_DRIFT' | 'UAR_LOOP_INVALID' | 'UAR_REGISTRY_COLLISION'
  // [2026-12-06 12:37 AM Johnny Chu - Chu Hoàng Anh] UAR-05B V1 — kiểm sẵn sàng của app khai sai (tên, trùng, thiếu run)
  | 'UAR_READINESS_INVALID'
  | 'UAR_SCHEMA_PENDING' | 'UAR_ROLE_PRIVILEGED'
  | 'UAR_STATE'
  // [2026-12-10 11:51 PM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32) — xuất / khôi phục giữa hai nơi chạy cùng bộ phát hành
  | 'UAR_ARTIFACT_MISMATCH' | 'UAR_BACKUP_INVALID' | 'UAR_RESTORE_TARGET_NOT_EMPTY';

/**
 * A structured runner error: a `UarCode`, details, and a remedy for the operator.
 * @bizcity-role TRS
 */
export class UarError extends Error {
  readonly code: UarCode;
  readonly details: readonly string[];
  readonly remedy: string;
  constructor(code: UarCode, message: string, details: readonly string[] = [], remedy = '') {
    super(`${code}: ${message}${details.length ? ` — ${details.join('; ')}` : ''}`);
    this.name = 'UarError';
    this.code = code; this.details = details; this.remedy = remedy;
  }
}
