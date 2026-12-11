// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 04:10 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 (docs/ui/DUAL-TRUST.md §4; mockup t02) — mô hình thuần cho ngăn bằng chứng: thẻ số có bằng chứng hay không, biên nhận một lượt kiểm.
/**
 * Hàm THUẦN. Thành phần (evidence.tsx) chỉ vẽ kết quả của các hàm này.
 *
 * Luật (DTUI-03, DTUI-04, DTUI-11):
 *   - thẻ số KHÔNG BAO GIỜ "Đã kiểm chứng" khi chưa có mã bằng chứng, dù người gọi truyền trạng thái gì (kpiStatus);
 *   - cái còn thiếu được LIỆT KÊ (missing), không ẩn: không mã bằng chứng, không cách tính, phạm vi kế toán chưa xác định;
 *   - mã bằng chứng chỉ dẫn tới biên nhận khi đúng khuôn \`trust-run:<id>\` (parseRunRef) — chuỗi lạ không bao giờ được gửi lên máy chủ.
 */
import { inventory, type AccountingApplicability, type TrustCheck, type TrustStatus } from './trust-model.js';

/** Khuôn mã bằng chứng của một lượt kiểm do \`core.trust.summary\` lưu. */
const RUN_REF = /^trust-run:([0-9]{10,30})$/;

/**
 * Tách mã lượt từ mã bằng chứng; không đúng khuôn ⇒ null.
 * @bizcity-role TRS
 */
export function parseRunRef(ref: string | undefined | null): string | null {
  const m = typeof ref === 'string' ? RUN_REF.exec(ref) : null;
  return m ? m[1]! : null;
}

/**
 * Trạng thái của thẻ số: \`verified\` chỉ khi có mã bằng chứng (D-DT-3). Thiếu trạng thái ⇒ chưa kiểm chứng.
 * @bizcity-role TRS GRD
 */
export function kpiStatus(ev: { evidenceRef?: string } | undefined, status?: TrustStatus): TrustStatus {
  if (status === 'verified' && !ev?.evidenceRef) return 'not_verified';
  return status ?? 'not_verified';
}

/**
 * Key of a missing evidence item: `'no_receipt'`, `'no_calc'` or `'accounting_undetermined'`.
 * @bizcity-role CTR TRS
 */
export type MissingKey = 'no_receipt' | 'no_calc' | 'accounting_undetermined';

/**
 * Evidence declared for a metric: meaning (`semantic`), `source`, calculation note (`calc`), optional `evidenceRef` and `href`.
 * @bizcity-role CTR TRS
 */
export interface MetricEvidenceInput {
  /** Nghĩa của số, phân biệt các loại giá trị (giá mua, giá trị hiện tại, số sổ…). */
  semantic?: string;
  source: string;
  /** Cách tính: gồm / loại trừ gì, tiền tệ, làm tròn. */
  calc?: string;
  evidenceRef?: string;
  href?: string;
}

/**
 * View model of a metric's evidence panel: trust status, source and calc details, parsed `runId`, accounting applicability and list of `missing` items.
 * @bizcity-role CTR TRS UIX
 */
export interface MetricEvidenceView {
  status: TrustStatus;
  semantic?: string;
  source: string;
  calc?: string;
  evidenceRef?: string;
  href?: string;
  /** Mã lượt nếu mã bằng chứng đúng khuôn \`trust-run:<id>\` (để mở biên nhận). */
  runId: string | null;
  accounting: AccountingApplicability;
  missing: MissingKey[];
}

/**
 * Dữ kiện cho ngăn bằng chứng của một thẻ số. Không bịa: thứ chưa có nằm trong \`missing\`.
 * @bizcity-role TRS UIX
 */
export function metricEvidenceView(i: { evidence: MetricEvidenceInput; status?: TrustStatus; accounting?: AccountingApplicability }): MetricEvidenceView {
  const ev = i.evidence;
  const accounting = i.accounting ?? 'undetermined';
  const missing: MissingKey[] = [];
  if (!ev.evidenceRef) missing.push('no_receipt');
  if (!ev.calc) missing.push('no_calc');
  if (accounting === 'undetermined') missing.push('accounting_undetermined');
  return {
    status: kpiStatus(ev, i.status),
    ...(ev.semantic ? { semantic: ev.semantic } : {}), source: ev.source,
    ...(ev.calc ? { calc: ev.calc } : {}), ...(ev.evidenceRef ? { evidenceRef: ev.evidenceRef } : {}), ...(ev.href ? { href: ev.href } : {}),
    runId: parseRunRef(ev.evidenceRef), accounting, missing,
  };
}

/**
 * Input of `runReceiptView`: the stored trust run (`id`, `at`, `hash`, `reused`) or `null`, the server time and the list of checks.
 * @bizcity-role CTR TRS
 */
export interface RunReceiptInput {
  run: { id: string; at: string; hash: string; reused: boolean } | null;
  serverTime: string;
  checks: readonly TrustCheck[];
}

/**
 * Receipt of a stored trust-check run: run id, time, hash, `reused` flag, total checks and counts per trust status evaluated at server time.
 * @bizcity-role CTR TRS UIX
 */
export interface RunReceiptView {
  runId: string;
  at: string;
  hash: string;
  reused: boolean;
  total: number;
  /** Số phép kiểm theo trạng thái TẠI GIỜ MÁY CHỦ (không theo đồng hồ máy khách — L-170). */
  counts: Record<TrustStatus, number>;
}

/**
 * Biên nhận một lượt kiểm đã lưu. Không có lượt (máy chủ không lưu được) ⇒ null: không có gì để đưa ra như bằng chứng.
 * @bizcity-role TRS UIX
 */
export function runReceiptView(r: RunReceiptInput, clientNow: number): RunReceiptView | null {
  if (!r.run) return null;
  const t = Date.parse(r.serverTime);
  return { runId: r.run.id, at: r.run.at, hash: r.run.hash, reused: r.run.reused, total: r.checks.length, counts: inventory(r.checks, Number.isFinite(t) ? t : clientNow) };
}
