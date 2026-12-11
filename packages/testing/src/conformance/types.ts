// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — khung chạy check dùng chung (open-ketoan PHASE-046 đợt 3a, Q046-3): kiểu dữ liệu
/**
 * Hợp đồng `bizcity_check@1` (lấy nguyên từ bộ kiểm chuẩn của open-ketoan `tests/conformance`):
 * một tệp `*.check.mjs` (lane selfcheck) hoặc `*.diag.mjs` (lane diagnostics) xuất `default` (một check) hoặc `checks` (mảng).
 */

/** error = phát hiện mới làm đỏ; info = chỉ cảnh báo; planned = chưa bắt buộc (vẫn chạy để đo độ sẵn sàng). */
export type Enforce = 'error' | 'info' | 'planned';
export type Lane = 'selfcheck' | 'diagnostics';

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

export interface CheckRunResult {
  /** Số đối tượng đã xét (0 ở lane diagnostics ⇒ "đạt rỗng, chưa chứng minh gì"). */
  examined?: number;
  findings?: Finding[];
  notes?: string[];
  metrics?: unknown;
  [extra: string]: unknown;
}

export interface CheckContextBase {
  root: string;
  mode: string;
  args: Record<string, unknown>;
  db?: unknown;
  finding(file: string | null, line: number | null, message: string, key?: string | null): Finding;
}

export interface CheckDef<Ctx = CheckContextBase> {
  id: string;
  title: string;
  enforce?: Enforce;
  lane?: Lane;
  run(ctx: Ctx): CheckRunResult | Promise<CheckRunResult>;
  [meta: string]: unknown;
}

/** Check đã tìm thấy: kèm tệp nguồn + lane. */
export interface DiscoveredCheck extends CheckDef<any> {
  lane: Lane;
  file: string;
}

export type Status = 'pass' | 'debt' | 'warn' | 'fail' | 'error' | 'planned' | 'skip';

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

export interface BaselineDebt { fp: string; file: string | null; message: string; why?: string; ref?: string }
export interface Baseline {
  contract: 'bizcity_check_baseline@1';
  note?: string;
  updatedAt?: string;
  checks: Record<string, { title?: string; ref?: string; debts: BaselineDebt[] }>;
}
