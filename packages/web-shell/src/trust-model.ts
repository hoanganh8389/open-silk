// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 06:40 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 — mô hình trạng thái tin cậy (D-DT-2…4, docs/ui/DUAL-TRUST.md): bảy trạng thái, xanh chỉ khi có bằng chứng còn hạn, gộp không dùng phần trăm.
/**
 * Hàm THUẦN cho Dual Trust UI. Thành phần React (trust.tsx) không tự suy trạng thái — chỉ gọi các hàm ở đây.
 *
 *   import { checkStatus, layerStatus, overallStatus } from '@bizcity/web-shell/trust-model';
 *   const s = checkStatus({ id: 'db', layer: 'technical', label: 'CSDL', outcome: 'pass', observedAt, evidenceRef }, Date.now());
 *
 * Luật (DTUI-03, DTUI-11, DTUI-12):
 *   - `verified` CHỈ khi outcome = pass VÀ có `evidenceRef` VÀ có `observedAt` VÀ chưa quá `expiresAt`. Thiếu một ⇒ không xanh.
 *   - một lần "đạt" quan sát được mà không có biên nhận lưu lại ⇒ `not_verified` (kèm ghi chú quan sát), không phải `verified`.
 *   - gộp một lớp: thất bại thắng mọi thứ; thiếu phép kiểm ⇒ chưa kiểm chứng; không có phần trăm, không trung bình.
 *   - phạm vi kế toán chưa xác định không bao giờ được coi là "không áp dụng".
 * @bizcity-role CTR TRS
 */

export type TrustStatus = 'verified' | 'failed' | 'not_verified' | 'stale' | 'not_applicable' | 'unavailable' | 'not_authorized';
/**
 * Trust layer of a check: `technical` or `business`.
 * @bizcity-role CTR TRS
 */
export type TrustLayer = 'technical' | 'business';
/**
 * Kết quả thô từ nguồn (máy chủ / phép kiểm). `unknown` = nguồn không nói gì.
 * @bizcity-role CTR TRS
 */
export type TrustOutcome = 'pass' | 'fail' | 'unknown' | 'forbidden' | 'unavailable';
/**
 * Whether accounting checks apply to an app: `required`, `conditional`, `not_applicable` or `undetermined`.
 * @bizcity-role CTR TRS
 */
export type AccountingApplicability = 'required' | 'conditional' | 'not_applicable' | 'undetermined';

/**
 * All trust statuses in display order: verified, failed, not verified, stale, not applicable, unavailable and not authorized.
 * @bizcity-role CTR TRS
 */
export const TRUST_STATUSES: readonly TrustStatus[] = ['verified', 'failed', 'not_verified', 'stale', 'not_applicable', 'unavailable', 'not_authorized'];

/**
 * One trust check: id, technical or business layer, label, required / applicable flags, raw outcome, observation and expiry times, plus source and reason.
 * @bizcity-role CTR TRS
 */
export interface TrustCheck {
  id: string;
  layer: TrustLayer;
  /** Tên phép kiểm, người đọc hiểu được. */
  label: string;
  /** Cổng bắt buộc: thất bại / thiếu thì cả lớp không đạt. Mặc định true. */
  required?: boolean;
  /** false ⇒ không áp dụng cho app này (phải có `reason`). Mặc định true. */
  applicable?: boolean;
  outcome?: TrustOutcome;
  /** ISO thời điểm quan sát. */
  observedAt?: string;
  /** ISO thời điểm hết hạn của kết quả. */
  expiresAt?: string;
  /** Mã / liên kết bằng chứng lưu lại được (biên nhận, báo cáo test…). Không có ⇒ không bao giờ xanh. */
  evidenceRef?: string;
  /** Nguồn dữ liệu của phép kiểm (vd `/health/ready`, `core.module.list`). */
  source?: string;
  /** Lý do / chi tiết ngắn, không chứa dữ liệu nhạy cảm. */
  reason?: string;
  /** Việc nên làm tiếp. */
  nextAction?: string;
}

const time = (iso: string | undefined): number | undefined => {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : undefined;
};

/**
 * Trạng thái của MỘT phép kiểm tại thời điểm `now` (ms).
 * @bizcity-role TRS
 */
export function checkStatus(c: TrustCheck, now: number): TrustStatus {
  if (c.applicable === false) return 'not_applicable';
  switch (c.outcome) {
    case 'forbidden': return 'not_authorized';
    case 'unavailable': return 'unavailable';
    case 'fail': return 'failed';
    case 'pass': {
      const seen = time(c.observedAt);
      if (!c.evidenceRef || seen === undefined) return 'not_verified';
      const exp = time(c.expiresAt);
      if (exp !== undefined && now >= exp) return 'stale';
      if (seen > now) return 'not_verified'; // thời điểm quan sát ở tương lai: không tin
      return 'verified';
    }
    default: return 'not_verified';
  }
}

/** Thứ tự "xấu hơn thắng" khi gộp. `verified` chỉ còn lại khi mọi phép kiểm áp dụng đều xanh. */
const RANK: Record<TrustStatus, number> = { failed: 6, not_authorized: 5, unavailable: 4, stale: 3, not_verified: 2, verified: 1, not_applicable: 0 };

/**
 * Gộp một lớp. Không phép kiểm nào ⇒ chưa kiểm chứng (không có gì để tin). Phép kiểm không bắt buộc chỉ kéo xuống khi thất bại.
 * @bizcity-role TRS
 */
export function layerStatus(checks: readonly TrustCheck[], now: number): TrustStatus {
  const applicable = checks.filter((c) => c.applicable !== false);
  if (checks.length > 0 && applicable.length === 0) return 'not_applicable';
  const required = applicable.filter((c) => c.required !== false);
  if (applicable.some((c) => checkStatus(c, now) === 'failed')) return 'failed';
  if (required.length === 0) return 'not_verified';
  let worst: TrustStatus = 'verified';
  for (const c of required) { const s = checkStatus(c, now); if (RANK[s] > RANK[worst]) worst = s; }
  return worst;
}

/**
 * Trạng thái chung cho nút Tin cậy: lớp xấu hơn thắng; lớp nghiệp vụ "không áp dụng" không kéo xuống.
 * @bizcity-role TRS
 */
export function overallStatus(technical: TrustStatus, business: TrustStatus): TrustStatus {
  if (business === 'not_applicable') return technical;
  return RANK[business] > RANK[technical] ? business : technical;
}

/**
 * Màu chỉ là phụ; mọi chỗ hiện trạng thái đều có chữ. Xanh (`ok`) CHỈ cho `verified`.
 * @bizcity-role CTR UIX
 */
export type TrustTone = 'ok' | 'bad' | 'warn' | 'neutral' | 'muted';
/**
 * Map from each `TrustStatus` to its display tone (`ok`, `bad`, `warn`, `neutral` or `muted`).
 * @bizcity-role UIX TRS
 */
export const TRUST_TONE: Record<TrustStatus, TrustTone> = {
  verified: 'ok', failed: 'bad', stale: 'warn', unavailable: 'warn', not_verified: 'neutral', not_applicable: 'muted', not_authorized: 'muted',
};

/**
 * Phạm vi kế toán → trạng thái lớp nghiệp vụ khi chưa có phép kiểm nghiệp vụ nào. `undetermined` / `required` / `conditional` không bao giờ thành "không áp dụng".
 * @bizcity-role TRS
 */
export function applicabilityStatus(a: AccountingApplicability | undefined): TrustStatus {
  return a === 'not_applicable' ? 'not_applicable' : 'not_verified';
}

/**
 * Đếm số phép kiểm theo trạng thái (để hiện "kiểm kê", không phải để tính điểm).
 * @bizcity-role TRS
 */
export function inventory(checks: readonly TrustCheck[], now: number): Record<TrustStatus, number> {
  const out = Object.fromEntries(TRUST_STATUSES.map((s) => [s, 0])) as Record<TrustStatus, number>;
  for (const c of checks) out[checkStatus(c, now)] += 1;
  return out;
}

/**
 * Bộ chuyển từ phản hồi `/api/v1/system/health/ready` (`{ ok, checks: {tên: 'pass' | 'fail: …'}, modules: {key: 'loaded' | 'skipped: …' | 'unhealthy: …'} }`)
 * sang phép kiểm. Phản hồi này là QUAN SÁT tức thời, không có biên nhận lưu lại ⇒ "đạt" vẫn là `not_verified` (có ghi chú), "hỏng" là `failed`.
 * `labels` đặt tên người đọc cho từng khoá; khoá lạ giữ nguyên tên.
 * @bizcity-role TRS INT
 */
export function checksFromReadiness(ready: unknown, observedAt: string, labels: Record<string, string> = {}): TrustCheck[] {
  const r = (ready ?? {}) as { checks?: Record<string, unknown>; modules?: Record<string, unknown> };
  const out: TrustCheck[] = [];
  for (const [k, v] of Object.entries(r.checks ?? {})) {
    const s = String(v);
    out.push({ id: `ready.${k}`, layer: 'technical', label: labels[k] ?? k, source: '/health/ready', observedAt,
      outcome: s === 'pass' ? 'pass' : s.startsWith('fail') ? 'fail' : 'unknown', ...(s !== 'pass' ? { reason: s.replace(/^fail:\s*/, '') } : {}) });
  }
  for (const [k, v] of Object.entries(r.modules ?? {})) {
    const s = String(v);
    out.push({ id: `module.${k}`, layer: 'technical', label: labels[`module.${k}`] ?? k, source: '/health/ready · modules', observedAt,
      outcome: s === 'loaded' ? 'pass' : s.startsWith('unhealthy') ? 'fail' : 'unknown', ...(s !== 'loaded' ? { reason: s } : {}) });
  }
  return out;
}

/**
 * Nguồn không trả lời (mất mạng, 5xx không có thân): một phép kiểm `unavailable` thay vì giữ kết quả cũ.
 * @bizcity-role TRS
 */
export function unavailableCheck(id: string, label: string, source: string, reason?: string): TrustCheck {
  return { id, layer: 'technical', label, source, outcome: 'unavailable', ...(reason ? { reason } : {}) };
}
