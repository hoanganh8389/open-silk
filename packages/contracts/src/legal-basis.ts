// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-03 02:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-024 — ADR-0020 / R-GATE-11: căn cứ của từng mã trong thư viện phát hiện — trỏ văn bản trong danh mục căn cứ pháp lý của repo
/**
 * CĂN CỨ CỦA MÃ PHÁT HIỆN (R-GATE-11, ADR-0020). Mỗi mã của `bizcity_findings@1` khai một hoặc vài căn cứ:
 *   - văn bản trong danh mục căn cứ pháp lý của repo (docs/can-cu/01-danh-muc-van-ban.md — có ngày rà soát), ghi ở MỨC VĂN BẢN;
 *     điều khoản cụ thể chỉ thêm khi đã đối chiếu văn bản gốc (docs/can-cu/00-cach-dung.md);
 *   - `NOI-BO` = quy ước phần mềm (khuôn dữ liệu, phiên bản, chủ chứng từ…) — không gán bừa vào luật.
 * SC-FIND-1 kiểm: mọi mã có dòng ở FINDING_BASIS, khoá có trong LEGAL_BASES, tên văn bản (trừ NOI-BO) có trong trang danh mục.
 * Mỗi mã một dòng (bộ kiểm đọc bằng regex).
 * @bizcity-role CTR GRD
 */

export interface LegalBasis {
  /** Tên văn bản đúng như trang danh mục (in đậm ở docs/can-cu/01-danh-muc-van-ban.md). */
  title: string;
  /** Trang tóm tắt trong docs/can-cu/ — chỗ người đọc tra tiếp. */
  page: string;
}




// [2026-11-29 02:00 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 (B-12) — danh mục văn bản (Luật Kế toán, thuế, chuẩn mực…) và căn cứ của từng mã nghiệp vụ ở @bizcity/accounting-contracts (can-cu-vn.ts);
//   lõi giữ SỔ ĐĂNG KÝ + văn bản "Quy ước phần mềm" (NOI-BO) cho mã của lõi (thư viện LIB-*).
const LEGAL: Record<string, LegalBasis> = { 'NOI-BO': { title: 'Quy ước phần mềm', page: 'docs/can-cu/02-chuc-nang-va-can-cu.md' } };
const BASIS: Record<string, readonly string[]> = {
  'LIB-UNKNOWN-001': ['NOI-BO'],
  'LIB-DEPRECATED-001': ['NOI-BO'],
  'LIB-REMOVED-001': ['NOI-BO'],
  'LIB-EFFECTIVE-001': ['NOI-BO'],
  'LIB-SCHEMA-001': ['NOI-BO'],
  'LIB-VALUE-001': ['NOI-BO'],
  'LIB-UNVERIFIED-001': ['NOI-BO'],
};
/**
 * Thêm văn bản căn cứ + căn cứ theo mã (gọi qua registerFindingsData). Mã khai lại ⇒ bản sau thay bản trước.
 * @bizcity-role GRD
 */
export function addLegalBases(bases: Record<string, LegalBasis>, byCode: Record<string, readonly string[]>): void {
  Object.assign(LEGAL, bases); Object.assign(BASIS, byCode);
}
/**
 * Căn cứ của một mã (tên văn bản + trang tra). Mã chưa khai → rỗng (SC-FIND-1 báo). Khoá văn bản chưa đăng ký ⇒ bỏ qua.
 * @bizcity-role GRD
 */
export function basisOf(code: string): { key: string; title: string; page: string }[] {
  return (BASIS[code] ?? []).filter((key) => LEGAL[key]).map((key) => ({ key, ...LEGAL[key]! }));
}
