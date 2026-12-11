// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-03 02:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-024 — ADR-0020: căn cứ trong phát hiện (R-GATE-11); bỏ cờ "nháp chờ kế toán trưởng" (Core không mã hoá quy trình theo chức danh); ITEM-HINT-002 nhắc mặt hàng tự thêm (R-GATE-9 / 10)
// [2026-11-03 11:40 AM Johnny Chu - Chu Hoàng Anh] PHASE-024 — HT09: duyệt luật nhắc theo đơn vị (D023-4 / D023-8) — ví dụ minh hoạ từng luật, áp bản duyệt (sửa câu chữ, hạ warn → info)
// [2026-11-03 12:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-024 — S024-28: luật nhắc mặt hàng ITEM-* (thiếu ĐVT, thiếu nhóm hạch toán) — còn ✘ thì mặt hàng lưu NHÁP (ADR-0019)
// [2026-11-02 11:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-024 — S024-27: thêm `fix` (cách sửa) cho mức warn / block — khuôn chung bizcity_findings@1
// [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-023 — S023-13 / 14: bizcity_catalog_hint@1 — danh mục luật nhắc · hướng dẫn · cảnh báo mềm · chặn cho form danh mục (D023-6..8)
import { basisOf } from './legal-basis.js';

/**
 * Khung "Vì sao" của form danh mục (PHASE-023 · 20-VALIDATOR-MEM): mỗi luật có mã, mức, câu "vì sao" nói bằng hậu quả nghiệp vụ,
 * cách sửa, mã luật gốc và thẻ "học thêm". Nguồn duy nhất cho máy chủ (`/api/v1/<danh mục>/validate`, `meta.findings` khi lưu)
 * và giao diện (khung Vì sao, hộp ghi lý do).
 *
 * Mức:
 *   info  — nhắc: ô vừa chọn có hệ quả không hiển nhiên; không phải làm gì
 *   guide — hướng dẫn: giải thích bản chất, có link học thêm
 *   warn  — cảnh báo mềm: hợp lệ về kỹ thuật nhưng thường sai về kế toán; lưu được nhưng PHẢI ghi lý do (≥ 5 ký tự, D023-6);
 *           người lưu tự chịu trách nhiệm vì đã được cảnh báo (D023-7)
 *   block — chặn: chỉ toàn vẹn dữ liệu / bất biến; không lưu được
 * Cảnh báo mềm không bao giờ thành chặn bằng cấu hình; chặn không hạ thành mềm. Hạ warn → info cho một đơn vị chỉ qua duyệt
 * tại đơn vị có bằng chứng (D023-8): màn HT09 "Quy định dữ liệu danh mục", bảng catalog_rule_reviews, áp bằng applyRuleReview.
 *
 * Luật chạy ngay theo nội dung ở đây (ADR-0020: Core không mã hoá quy trình "chờ kế toán trưởng" — ai làm gì là việc của phân quyền).
 * Người có quyền của từng đơn vị chỉnh ở HT09: sửa câu chữ (chỉ dùng biến của luật gốc), hạ mức (chỉ warn → info). Mỗi luật có căn
 * cứ (FINDING_BASIS, R-GATE-11); phát hiện mang tên văn bản căn cứ.
 * @bizcity-role CTR GRD
 */

export type CatalogHintLevel = 'info' | 'guide' | 'warn' | 'block';
// [2026-11-19 Nguyễn Văn Thủy] thêm unit (ĐVT), bank (TK ngân hàng), branch (chi nhánh); quy tắc từng danh mục ở src/quy-tac/*.ts (đóng góp)
/**
 * Catalog that a catalog hint applies to: account, partner, item, unit, bank, branch or group.
 * @bizcity-role CTR GRD
 */
export type CatalogEntity = 'account' | 'partner' | 'item' | 'unit' | 'bank' | 'branch' | 'group';

/**
 * Definition of a catalog hint: id, catalog, level, a one-line title and the reason with its fix (both may contain `{variables}`).
 * @bizcity-role CTR GRD
 */
export interface CatalogHintDef {
  id: string;
  entity: CatalogEntity;
  level: CatalogHintLevel;
  /** Câu ngắn hiện ngay (≤ 1 câu). Có thể chứa {biến}. */
  title: string;
  /** Vì sao — hậu quả nghiệp vụ trước, cách sửa sau; ≤ 3 câu. Có thể chứa {biến}. */
  why: string;
  /** Cách sửa (≤ 2 câu). Bắt buộc với mức warn / block (SC-FIND-1, R-GATE-2). */
  fix?: string;
  /** Mã luật gốc (R-*, ADR-*) — SC-CON-5 kiểm mã R-* có thật. */
  rule?: string;
  /** Thẻ học thêm: số tài khoản (thẻ tài khoản, PHASE-023) hoặc mã màn. */
  learn?: string;
  status: 'draft' | 'approved';
  /** [2026-11-19 Nguyễn Văn Thủy] Câu khi ĐÃ QUA (danh sách ✓ / ✗ ở form, cột Tình trạng), vd "Có tên mặt hàng" (đóng góp) */
  okText?: string;
  /** Ô trên form (Field truong=…) để tô đỏ. */
  field?: string;
}

/**
 * Một phát hiện cho một bản khai báo cụ thể (đã thay biến).
 * @bizcity-role CTR GRD
 */
export interface CatalogFinding {
  code: string;
  level: CatalogHintLevel;
  title: string;
  why: string;
  rule?: string;
  learn?: string;
  /** Cách sửa bằng lời (bizcity_findings@1 `fix`) — có với mức warn / block. */
  howTo?: string;
  /** Sửa một chạm: các trường và giá trị đề xuất (giao diện điền vào form). */
  fix?: { label: string; set: Record<string, unknown> };
  /** Ô liên quan — giao diện đặt khung Vì sao cạnh nhóm ô này. */
  field?: string;
  draft?: boolean;
  /** Biến đã thay vào câu chữ — để áp câu chữ đơn vị sửa lại (applyRuleReview). */
  vars?: Record<string, string | number>;
  /** Cảnh báo mềm đã được đơn vị hạ xuống nhắc (D023-8, người có quyền ở HT09). */
  lowered?: boolean;
  /** Căn cứ (tên văn bản) — R-GATE-11. */
  basis?: string[];
}

/**
 * Ghi nhận khi lưu bản khai báo còn cảnh báo mềm (D023-6): bắt buộc lý do.
 * @bizcity-role CTR GRD
 */
export interface CatalogWarnAck {
  reason: string;
  /** Mã các cảnh báo người dùng đã thấy khi bấm Ghi. */
  codes: string[];
}
/**
 * Minimum length of the reason a person must give to accept a catalog warning.
 * @bizcity-role CTR GRD
 */
export const WARN_ACK_MIN_REASON = 5;


// [2026-11-29 02:00 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 (B-12, R-CORE-8, Q-P4-8) — nội dung luật nhắc (tài khoản, đối tượng, mặt hàng, ĐVT, ngân hàng, nhóm hàng — luật nghiệp vụ VN) ở @bizcity/accounting-contracts;
//   lõi giữ CƠ CHẾ. CATALOG_HINTS / CATALOG_HINT_EXAMPLES là CÙNG MỘT đối tượng suốt đời tiến trình: gói nội dung đăng ký thêm vào (registerFindingsData ở findings.ts),
//   nên mọi chỗ đã giữ tham chiếu (lõi core/quy-tac.ts, app) thấy đủ luật khi gói nội dung đã được nạp.
/**
 * Mọi quy tắc nhắc đã đăng ký (gói nội dung, vd @bizcity/accounting-contracts: chung + mỗi danh mục một tệp quy-tac/*).
 * @bizcity-role CTR GRD
 */
export const CATALOG_HINTS: Record<string, CatalogHintDef> = {};
/**
 * Thêm luật nhắc (gọi qua registerFindingsData). Trùng mã ⇒ bản sau thay bản trước.
 * @bizcity-role GRD
 */
export function addCatalogHints(map: Record<string, CatalogHintDef>): void { Object.assign(CATALOG_HINTS, map); }

/**
 * Phát hiện từ một luật, thay biến {x} trong title / why / learn.
 * @bizcity-role GRD
 */
export function catalogFinding(code: string, vars: Record<string, string | number> = {}, extra: Partial<CatalogFinding> = {}): CatalogFinding {
  const def = CATALOG_HINTS[code];
  if (!def) throw new Error(`Luật nhắc ${code} chưa khai trong CATALOG_HINTS`);
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => (vars[k] === undefined ? `{${k}}` : String(vars[k])));
  return {
    code, level: def.level, title: fill(def.title), why: fill(def.why),
    ...(def.fix ? { howTo: fill(def.fix) } : {}), ...(def.rule ? { rule: def.rule } : {}), ...(def.learn ? { learn: fill(def.learn) } : {}),
    basis: basisOf(code).map((b) => b.title), ...(Object.keys(vars).length ? { vars } : {}), ...extra,
  };
}

/**
 * Giá trị minh hoạ cho từng luật — màn duyệt hiện luật đúng như người dùng sẽ thấy trong form. Gói nội dung đăng ký ([2026-11-29 02:00 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8).
 * @bizcity-role CTR GRD
 */
export const CATALOG_HINT_EXAMPLES: Record<string, Record<string, string>> = {};
/**
 * Register example values for catalog hints, keyed by hint id (merged into `CATALOG_HINT_EXAMPLES`).
 * @bizcity-role GRD
 */
export function addCatalogHintExamples(map: Record<string, Record<string, string>>): void { Object.assign(CATALOG_HINT_EXAMPLES, map); }

/**
 * Mã các cảnh báo mềm trong danh sách phát hiện (cần ghi lý do khi lưu).
 * @bizcity-role GRD
 */
export function warnCodes(findings: readonly CatalogFinding[]): string[] {
  return findings.filter((f) => f.level === 'warn').map((f) => f.code);
}


/**
 * Biến {x} một luật dùng (title / why / fix / learn) — câu chữ đơn vị sửa lại chỉ được dùng các biến này.
 * @bizcity-role GRD
 */
export function hintVars(code: string): string[] {
  const d = CATALOG_HINTS[code];
  if (!d) return [];
  return [...new Set([d.title, d.why, d.fix ?? '', d.learn ?? ''].flatMap((t) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!)))];
}

/**
 * Dấu của một luật (mức + câu chữ mặc định) — bản duyệt của đơn vị gắn dấu này; luật đổi ở bản phát hành sau → dấu khác → bản duyệt
 * hết hiệu lực, luật về "chưa duyệt" (S023-17). Băm chuỗi đơn giản (chạy cả trên trình duyệt), không dùng cho bảo mật.
 * @bizcity-role GRD
 */
export function hintHash(code: string): string {
  const d = CATALOG_HINTS[code];
  if (!d) return '';
  const text = JSON.stringify([d.level, d.title, d.why, d.fix ?? '']);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `h1:${(h >>> 0).toString(16)}`;
}

/**
 * Bản duyệt của đơn vị cho một luật (catalog_rule_reviews). Có bản duyệt = đã duyệt (bỏ nhãn nháp).
 * @bizcity-role CTR GRD
 */
export interface CatalogRuleReview {
  code: string;
  title?: string | null;
  why?: string | null;
  fix?: string | null;
  lowered?: boolean;
}

/**
 * Áp bản duyệt của đơn vị lên một phát hiện: câu chữ sửa lại (thay lại biến), hạ warn → info (D023-8), bỏ nhãn nháp.
 * Mức chặn không bao giờ hạ; mức khác warn không đổi.
 * @bizcity-role GRD
 */
export function applyRuleReview(f: CatalogFinding, r: CatalogRuleReview | undefined): CatalogFinding {
  if (!r) return f;
  const vars = f.vars ?? {};
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (_, k: string) => (vars[k] === undefined ? `{${k}}` : String(vars[k])));
  const { draft: _d, ...rest } = f;
  const lower = Boolean(r.lowered) && f.level === 'warn';
  return {
    ...rest,
    ...(r.title ? { title: fill(r.title) } : {}),
    ...(r.why ? { why: fill(r.why) } : {}),
    ...(r.fix ? { howTo: fill(r.fix) } : {}),
    ...(lower ? { level: 'info' as const, lowered: true } : {}),
  };
}
