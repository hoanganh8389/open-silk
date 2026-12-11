// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-02 07:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-022 — W1: bizcity_remedy@1 — phương án khắc phục có cấu trúc cho mọi kiểm (R-FIX-1..4); sổ đăng ký màn SCREENS dùng chung cho kiểm, giao diện và check SC-FIX-1.
/**
 * PHƯƠNG ÁN KHẮC PHỤC (bizcity_remedy@1, PHASE-022 R-FIX-1..5).
 *
 * Mỗi kiểm mức warn / error (tự chẩn đoán, mục bảng kiểm khoá kỳ, mã tiền kiểm IN-*) khai `remedy`:
 *   steps   — các bước đánh số, mỗi bước một câu có động từ, tuỳ chọn màn (SCREENS) và vai cần có
 *   owner   — vai tối thiểu làm được phương án
 *   verify  — kiểm lại: một mã kiểm chạy lại, hoặc một màn có số liệu đã đổi
 *   stopTheLine — lỗi Tier 0 (sổ sai): bước đầu luôn là dừng ghi sổ, báo nhóm Lõi kèm mã tra cứu (R-FIX-2)
 *   forbid  — việc KHÔNG được làm (vd "Không điều chỉnh kho cho khớp")
 * Không trường nào chứa lệnh sửa dữ liệu: phương án đi qua màn / API công khai có quyền và bằng chứng (R-FIX-2).
 * Màn chỉ tham chiếu qua SCREENS — check SC-FIX-1 đối chiếu đường dẫn với menu của giao diện.
 * @bizcity-role CTR TRS
 */

// [2026-11-29 10:55 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2b-1 — vai MỞ: lõi chỉ biết vai chung; gói nội dung (vd kế toán: accountant, chief_accountant) đăng ký nhãn qua registerRemedyData (R-VAI)
export type RemedyRole = 'creator' | 'owner' | 'operator' | 'core_team' | (string & {});

/**
 * A screen the user can open to fix something: code, path and label.
 * @bizcity-role CTR TRS
 */
export interface ScreenRef { code: string; path: string; label: string }
/**
 * One step of a remedy: text, the screen to open and the role that should do it.
 * @bizcity-role CTR TRS
 */
export interface RemedyStep { text: string; screen?: ScreenRef; role?: RemedyRole }
/**
 * How to fix an error: steps, the role that owns the fix, how to verify it, whether posting must stop, and what must not be done.
 * @bizcity-role CTR TRS
 */
export interface Remedy {
  steps: RemedyStep[];
  owner: RemedyRole;
  verify: { code?: string; screen?: ScreenRef };
  stopTheLine?: boolean;
  forbid?: string[];
}

/**
 * Display label of each remedy role (creator, owner, operator, core team); apps can add roles.
 * @bizcity-role CTR TRS
 */
export const REMEDY_ROLE_LABELS: Record<string, string> = {
  creator: 'người lập', owner: 'chủ đơn vị', operator: 'vận hành', core_team: 'nhóm Lõi',
};

// [2026-11-29 10:55 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2b-1 — SCREENS (màn của open-ketoan: ACC*, DM*, HT*…) dời sang @bizcity/accounting-contracts (dang-ky.ts). Lõi không biết menu của app.

/**
 * Bước mở đầu bắt buộc của lỗi Tier 0 (R-FIX-2).
 * @bizcity-role CTR TRS
 */
export const STOP_THE_LINE_STEP: RemedyStep = { text: 'Dừng ghi sổ; báo nhóm Lõi kèm mã tra cứu của lượt chẩn đoán. Không tự sửa sổ, không tắt kiểm', role: 'owner' };

// [2026-11-29 10:55 PM Johnny Chu - Chu Hoàng Anh] S004-W2-8 phần 2b-1 — gói nội dung đăng ký phần riêng của phương án khắc phục (một lần lúc nạp gói, như registerFindingsData):
//   roles: nhãn vai · remedies: phương án theo mã / lý do lỗi · stopTheLineRole: vai của bước dừng ghi sổ (lõi: owner).
/**
 * Register remedy data from an app: role labels, remedies by error code or reason, and the role of the stop-the-line step.
 * @bizcity-role TRS
 */
export function registerRemedyData(d: { roles?: Record<string, string>; remedies?: Record<string, Remedy>; stopTheLineRole?: RemedyRole }, into: Record<string, Remedy>): void {
  if (d.roles) Object.assign(REMEDY_ROLE_LABELS, d.roles);
  if (d.stopTheLineRole) STOP_THE_LINE_STEP.role = d.stopTheLineRole;
  if (d.remedies) Object.assign(into, d.remedies);
}
