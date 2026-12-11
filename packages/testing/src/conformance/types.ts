// @bizcity-layer P testing
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — khung chạy check dùng chung (open-ketoan PHASE-046 đợt 3a, Q046-3): kiểu dữ liệu
/**
 * Hợp đồng `bizcity_check@1` (lấy nguyên từ bộ kiểm chuẩn của open-ketoan `tests/conformance`):
 * một tệp `*.check.mjs` (lane selfcheck) hoặc `*.diag.mjs` (lane diagnostics) xuất `default` (một check) hoặc `checks` (mảng).
 */

/**
 * error = phát hiện mới làm đỏ; info = chỉ cảnh báo; planned = chưa bắt buộc (vẫn chạy để đo độ sẵn sàng).
 * @bizcity-role TST CTR
 */
export type Enforce = 'error' | 'info' | 'planned';
/**
 * Lane a check runs in: `selfcheck` (static) or `diagnostics` (against a database).
 * @bizcity-role TST CTR
 */
export type Lane = 'selfcheck' | 'diagnostics';

/**
 * One finding reported by a check: file, line, message and a stable key for baseline matching.
 * @bizcity-role TST CTR
 */
export interface Finding {
  file: string | null;
  line?: number | null;
  message: string;
  /** Dấu vân tay ổn định (không chứa số dòng); bỏ trống ⇒ dựng từ message. */
  key?: string | null;
  /** Gắn bởi khung: dấu vân tay dùng để so baseline. */
  fp?: string;
  /** Gắn bởi khung: có trong baseline (nợ đã biết). */
  known?: boolean;
  [extra: string]: unknown;
}

/**
 * What a check's `run` returns: objects examined, findings, notes and optional metrics.
 * @bizcity-role TST CTR
 */
export interface CheckRunResult {
  /** Số đối tượng đã xét (0 ở lane diagnostics ⇒ "đạt rỗng, chưa chứng minh gì"). */
  examined?: number;
  findings?: Finding[];
  notes?: string[];
  metrics?: unknown;
  [extra: string]: unknown;
}

/**
 * Context every check receives: root, mode, arguments, optional database and a `finding()` builder.
 * @bizcity-role TST CTR
 */
export interface CheckContextBase {
  root: string;
  mode: string;
  args: Record<string, unknown>;
  db?: unknown;
  finding(file: string | null, line: number | null, message: string, key?: string | null): Finding;
}

/**
 * A check definition (`bizcity_check@1`): id, title, enforcement, lane and the `run` function.
 * @bizcity-role TST CTR
 */
export interface CheckDef<Ctx = CheckContextBase> {
  id: string;
  title: string;
  enforce?: Enforce;
  lane?: Lane;
  run(ctx: Ctx): CheckRunResult | Promise<CheckRunResult>;
  [meta: string]: unknown;
}

/**
 * Check đã tìm thấy: kèm tệp nguồn + lane.
 * @bizcity-role TST CTR
 */
export interface DiscoveredCheck extends CheckDef<any> {
  lane: Lane;
  file: string;
}

/**
 * Status of a judged check: pass, debt, warn, fail, error, planned or skip.
 * @bizcity-role TST CTR
 */
export type Status = 'pass' | 'debt' | 'warn' | 'fail' | 'error' | 'planned' | 'skip';

/**
 * A check after judging against the baseline: its status, timing, objects examined and findings.
 * @bizcity-role TST CTR
 */
export interface JudgedCheck {
  id: string;
  title: string;
  lane: Lane;
  enforce: Enforce;
  /** Đường dẫn tương đối (dấu /) tới tệp check. */
  file: string;
  status: Status;
  ms: number;
  examined: number;
  findings: Finding[];
  notes: string[];
  /** Mục baseline không còn thấy (nợ đã sửa — chạy cập nhật baseline để bánh cóc chặt lại). */
  fixed: string[];
  error?: string;
  skip?: string;
  metrics?: unknown;
}

/**
 * One known debt in a baseline: its fingerprint, file, message and the optional reason and reference.
 * @bizcity-role TST CTR
 */
export interface BaselineDebt { fp: string; file: string | null; message: string; why?: string; ref?: string }
/**
 * A check baseline (`bizcity_check_baseline@1`): known debts per check, which may only shrink.
 * @bizcity-role TST CTR
 */
export interface Baseline {
  contract: 'bizcity_check_baseline@1';
  note?: string;
  updatedAt?: string;
  checks: Record<string, { title?: string; ref?: string; debts: BaselineDebt[] }>;
}
