// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-10-30 10:29 AM Johnny Chu - Chu Hoàng Anh] PHASE-003 — tự chẩn đoán L1 / L3, diagnostic_runs, khoá kỳ chặn khi sổ lỗi (PHASES 2.10).
// [2026-10-30 11:10 AM Johnny Chu - Chu Hoàng Anh] PHASE-003 — runtime action defineAction, idempotency, dry-run (PHASES 2.5).
// [2026-11-01 09:28 PM Johnny Chu - Chu Hoàng Anh] PHASE-019 — W1: ApiFailure khai requestId, traceId (máy chủ đã trả từ PHASE-018).
/**
 * Khuôn phản hồi chung của API.
 *
 * Thành công:  { "ok": true,  "data": ..., "meta": {...} }
 * Thất bại:    { "ok": false, "error": { "code": "...", "message": "...", "details": ... } }
 *
 * Mọi endpoint trả đúng một trong hai dạng này, để phía gọi chỉ cần một cách xử lý.
 * @bizcity-role CTR
 */

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  meta?: PageMeta | Record<string, unknown>;
}

/**
 * Failed API response: `ok: false` with an error code, a user-facing message, the request id and optional details and remedy.
 * @bizcity-role CTR
 */
export interface ApiFailure {
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
    /** Mã yêu cầu — mọi phản hồi lỗi đều có (R-ERR-5), trùng header X-Request-Id. */
    requestId?: string;
    /** Mã trace W3C — có khi truy vết bật (ADR-0010). Web hiện cả hai ở khay Mã tra cứu (PHASE-019 W1). */
    traceId?: string;
    details?: unknown;
  };
}

/**
 * Envelope of every API response: `ApiSuccess<T>` or `ApiFailure`.
 * @bizcity-role CTR
 */
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

/**
 * Paging metadata of a list response: page number, page size and total row count.
 * @bizcity-role CTR
 */
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

/**
 * Mã lỗi ổn định, phía gọi dựa vào mã này để xử lý (không dựa vào câu chữ).
 * @bizcity-role CTR
 */
export const ERROR_CODES = {
  VALIDATION: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  PERIOD_LOCKED: 'PERIOD_LOCKED',
  POSTING_FAILED: 'POSTING_FAILED',
  UNBALANCED: 'UNBALANCED_ENTRY',
  INTERNAL: 'INTERNAL_ERROR',
  /** Bản cài chưa sẵn sàng phục vụ (L1: còn migration chưa áp, mất trigger bảo vệ sổ, CSDL chỉ đọc) — GET /system/health/ready. */
  NOT_READY: 'NOT_READY',
  // [2026-11-22 11:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B2 (S038-6): mã của cổng vào khi api không trả lời
  /** Cổng vào (nginx, container web) không gọi được api: api dừng / đang khởi động lại / quá giờ. Chính nginx trả, không phải api. */
  GATEWAY_UNAVAILABLE: 'GATEWAY_UNAVAILABLE',
  /** bizcity_action@1 §7–8: cùng Idempotency-Key, khác nội dung. */
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  /** Module cần năng lực Core chưa có (bizcity-standard.json: planned). */
  CAPABILITY_MISSING: 'CAPABILITY_MISSING',
  /** Module chưa bật cho đơn vị. */
  MODULE_DISABLED: 'MODULE_DISABLED',
  /** Quá hạn mức gọi (khoá API, AI). */
  RATE_LIMITED: 'RATE_LIMITED',
} as const;
/**
 * One of the stable error codes in `ERROR_CODES`.
 * @bizcity-role CTR
 */
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

/**
 * Mục menu. Dùng cho menu lõi lẫn menu do add-in khai báo.
 * @bizcity-role CTR
 */
export interface MenuItem {
  key: string;
  label: string;
  /** Đường dẫn trên giao diện; mục cha có thể để trống. */
  path?: string;
  /** Mã chức năng hiển thị cạnh tên, ví dụ "ACC10". */
  code?: string;
  /** Chỉ hiện với người có quyền này (ví dụ "users:write"). Để trống = ai cũng thấy. */
  permission?: string;
  children?: MenuItem[];
}
