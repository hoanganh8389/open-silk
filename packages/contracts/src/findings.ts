// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-02 11:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-024 — S024-27 (ADR-0019, R-GATE-5): bizcity_findings@1 — một thư viện phát hiện cho hai cổng kiểm chuẩn
// [2026-11-07 10:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-45 (ADR-0032 D-LIB-5): 1.2.0 — cổng L (thư viện dùng chung), nguồn bizcity_library (bảy mã LIB-*); mã luật riêng của thư viện gom ở Platform (bizcity_library:<id>)
/**
 * THƯ VIỆN PHÁT HIỆN (bizcity_findings@1). Một khuôn cho mọi mã của hai cổng kiểm chuẩn (ADR-0019, RULE-GATE):
 *   Gate A — danh mục (khung Vì sao: ACC-*, PART-*, sau này ITEM-*) — nguồn `catalog-hint.ts`
 *   Gate B — nghiệp vụ trước khi ghi sổ (trạm tiền kiểm: IN-*) — nguồn `intake-findings.ts`
 *   Cổng L — thư viện dùng chung bizcity_library@1 (LIB-*) — nguồn `library-findings.ts`; mã luật riêng của từng thư viện
 *            (`libraries/<id>/library.json`) do `@bizcity/platform/core/libraries` gom thêm lúc chạy (`source: 'bizcity_library:<id>'`)
 * Danh mục gốc giữ nguyên chỗ cũ (mã ổn định, R-INTAKE-11); tệp này CHỈ gom về một khuôn để người, dev và AI tra một chỗ:
 * `GET /api/v1/findings`, `core.findings.explain(code)` (MCP), trang `docs/huong-dan/ma-loi/README.md` (sinh bằng
 * `node scripts/sinh-ma-loi.mjs`). SC-FIND-1 kiểm: mã không trùng giữa các danh mục; đủ tiêu đề / vì sao; mức warn / block
 * có cách sửa; mỗi mã có căn cứ (R-GATE-11, legal-basis.ts); trang tra mã có đủ mã. Mọi lời Core nói ra bắt đầu từ thư viện này
 * (R-GATE-10, ADR-0020).
 *
 * Mức chung (R-GATE-4 — mức nào, hậu quả đó):
 *   block — giữ lại: Gate A → bản nháp, Gate B → bể chờ; hết khi dữ liệu đúng, không ai "chấp nhận" thay
 *   warn  — qua cổng khi có lý do (D023-6 / R-INTAKE-6), có bằng chứng
 *   info  — nhắc / học (IN-* `hint` và catalog `info` / `guide` gom về đây)
 */
import { CATALOG_HINTS, addCatalogHints, addCatalogHintExamples, type CatalogHintDef } from './catalog-hint.js';
import { LIBRARY_FINDINGS, type LibraryFindingCode } from './library-findings.js';
import { basisOf, addLegalBases, type LegalBasis } from './legal-basis.js';

/**
 * Gate that reports a finding: `A` (catalogs), `B` (document intake) or `L` (standards and libraries).
 * @bizcity-role CTR TRS
 */
export type FindingGate = 'A' | 'B' | 'L';
/**
 * Severity of a finding: `block` holds the data back, `warn` passes with a reason, `info` only informs.
 * @bizcity-role CTR TRS
 */
export type FindingLevel = 'block' | 'warn' | 'info';

/**
 * One finding in the shared findings library: code, gate, level, step, title, reason, fix and legal basis.
 * @bizcity-role CTR TRS
 */
export interface FindingEntry {
  code: string;
  gate: FindingGate;
  level: FindingLevel;
  /** Bước của cổng: Gate B = L1…L5; Gate A = danh mục (account, partner…); cổng L = kiểm chuẩn (code, status…) hoặc id thư viện. */
  step: string;
  title: string;
  why: string;
  /** Cách sửa — bắt buộc với block / warn (R-GATE-2). */
  fix: string;
  /** Luật / hợp đồng gốc. */
  rule: string;
  /** Trang học thêm (đường dẫn trong repo), hoặc thẻ tài khoản. */
  learn: string | null;
  /** Trạng thái nội dung trong danh mục gốc (giữ để tương thích; không còn là cổng chờ duyệt — ADR-0020). */
  status: 'draft' | 'approved';
  /** Căn cứ (R-GATE-11): văn bản trong docs/can-cu hoặc NOI-BO = quy ước phần mềm. */
  basis: { key: string; title: string; page: string }[];
  /** Danh mục gốc. */
  source: 'bizcity_intake_findings' | 'bizcity_catalog_hint' | 'bizcity_library' | `bizcity_library:${string}`;
}

// [2026-11-29 02:00 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 (B-12, Q-P4-8) — mã đầu vào (Gate B, bizcity_intake_findings@1) + luật nhắc danh mục + căn cứ là nội dung của gói kế toán; lõi giữ thư viện (cổng L).
//   FINDINGS_LIBRARY là CÙNG MỘT mảng: dựng lại (giữ thứ tự Gate A → Gate B → cổng L như trước) mỗi lần gói nội dung đăng ký bằng registerFindingsData.
/**
 * Một mã đầu vào (Gate B) — khuôn tối thiểu lõi cần để dựng FindingEntry.
 * @bizcity-role CTR TRS
 */
export interface IntakeFindingDef { severity: 'block' | 'warn' | 'hint'; layer: string; title: string; why: string; fix: string; ref: string }
const INTAKE: Record<string, IntakeFindingDef> = {};

function build(): FindingEntry[] {
  return [
    ...Object.values(CATALOG_HINTS).map((d): FindingEntry => ({
      code: d.id, gate: 'A', level: d.level === 'guide' ? 'info' : d.level, step: d.entity, title: d.title, why: d.why,
      fix: d.fix ?? '', rule: d.rule ?? 'R-GATE-2', learn: d.learn && !d.learn.includes('{') ? d.learn : null, status: d.status, basis: basisOf(d.id), source: 'bizcity_catalog_hint',
    })),
    ...Object.entries(INTAKE).map(([code, s]): FindingEntry => ({
      code, gate: 'B', level: s.severity === 'hint' ? 'info' : s.severity, step: s.layer, title: s.title, why: s.why, fix: s.fix,
      rule: s.ref, learn: `docs/huong-dan/loi-dau-vao/${code}.md`, status: 'approved', basis: basisOf(code), source: 'bizcity_intake_findings',
    })),
    ...(Object.keys(LIBRARY_FINDINGS) as LibraryFindingCode[]).map((code): FindingEntry => {
      const d = LIBRARY_FINDINGS[code];
      return {
        code, gate: 'L', level: d.level, step: d.step, title: d.title, why: d.why, fix: d.fix, rule: 'ADR-0032',
        learn: 'docs/contracts/BIZCITY-LIBRARY-v1.md', status: 'approved', basis: basisOf(code), source: 'bizcity_library',
      };
    }),
  ];
}

/**
 * Mọi mã tĩnh của các cổng, một khuôn. Thứ tự: Gate A, Gate B, cổng L; mỗi cổng theo thứ tự khai / đăng ký.
 * @bizcity-role CTR TRS
 */
export const FINDINGS_LIBRARY: readonly FindingEntry[] = build();
const BY_CODE = new Map<string, FindingEntry>();
function refresh(): void {
  const all = build();
  (FINDINGS_LIBRARY as FindingEntry[]).splice(0, FINDINGS_LIBRARY.length, ...all);
  BY_CODE.clear(); for (const f of all) BY_CODE.set(f.code, f);
}
refresh();

/**
 * Gói nội dung (vd @bizcity/accounting-contracts) đăng ký dữ liệu phát hiện vào lõi — một lần lúc nạp gói. Thứ tự gọi = thứ tự trong FINDINGS_LIBRARY.
 * hints / hintExamples: luật nhắc danh mục (Gate A) · intake: mã đầu vào (Gate B) · bases / basis: văn bản căn cứ + căn cứ theo mã (R-GATE-11).
 * @bizcity-role TRS
 */
export function registerFindingsData(d: {
  hints?: Record<string, CatalogHintDef>; hintExamples?: Record<string, Record<string, string>>;
  intake?: Record<string, IntakeFindingDef>; bases?: Record<string, LegalBasis>; basis?: Record<string, readonly string[]>;
}): void {
  if (d.hints) addCatalogHints(d.hints);
  if (d.hintExamples) addCatalogHintExamples(d.hintExamples);
  if (d.intake) Object.assign(INTAKE, d.intake);
  if (d.bases || d.basis) addLegalBases(d.bases ?? {}, d.basis ?? {});
  refresh();
}


/**
 * Tra một mã (người, dev, AI). Không có → undefined.
 * @bizcity-role TRS
 */
export function explainFinding(code: string): FindingEntry | undefined {
  return BY_CODE.get(code.trim().toUpperCase());
}
