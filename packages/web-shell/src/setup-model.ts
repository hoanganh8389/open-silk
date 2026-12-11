// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 12:15 AM Johnny Chu - Chu Hoàng Anh] DT-UI-5 (docs/ui/DUAL-TRUST.md D-DT-10; mockup t05) — mô hình thuần cho biên nhận thiết lập: thành phần đã bật, lần duyệt đặc tả, khuôn nguồn, phạm vi kế toán, điều kiện trước khi dùng thật.
/**
 * Hàm THUẦN. Thành phần (setup-receipt.tsx) chỉ vẽ kết quả của hàm này.
 *
 * Luật (DTUI-04, DTUI-11, D-DT-10):
 *   - biên nhận chỉ NÓI điều tệp ghi: "đã ghi" không phải "đã kiểm chứng" — không có dấu xanh nào ở đây;
 *   - không có tệp duyệt ⇒ "chưa có lần duyệt nào" (không tự sinh mã duyệt, không đoán);
 *   - mỗi điều kiện trước khi dùng thật nêu rõ nguồn; điều kiện chưa có nguồn đo (test nghiệm thu, diễn tập khôi phục) ⇒ `no_source`, không ghi "đạt".
 */
import type { AccountingApplicability } from './trust-model.js';

type FileState = 'recorded' | 'none' | 'unavailable';
/**
 * Installed module recorded in the setup receipt: key, id, version, hash, installer and install time.
 * @bizcity-role CTR TRS
 */
export interface SetupModule { key: string; id?: string; version?: string; hash?: string; installedBy?: string; installedAt?: string }
/**
 * Raw setup receipt data: spec approval record, installed modules and template provenance, each with a file state.
 * @bizcity-role CTR TRS
 */
export interface SetupReceiptInput {
  approval: { state: FileState; count: number; revision?: number; approvedBy?: string; approvedAt?: string; specHash?: string; note?: string };
  modules: { state: FileState; items: SetupModule[] };
  template: { state: FileState; template?: string; version?: string; digest?: string; core?: string; source?: string; createdAt?: string; createdBy?: string };
}

/**
 * Một điều kiện: ghi nhận (`recorded`), chưa có (`missing`), không đọc được (`unavailable`) hay chưa có nguồn đo (`no_source`).
 * @bizcity-role CTR TRS
 */
export type ConditionState = 'recorded' | 'missing' | 'unavailable' | 'no_source';
/**
 * One setup receipt condition (approval, modules, template, tests or backup) and its `ConditionState`.
 * @bizcity-role CTR TRS
 */
export interface SetupCondition { key: 'approval' | 'modules' | 'template' | 'tests' | 'backup'; state: ConditionState }

/**
 * Display model of the setup receipt: approval, modules and their state, template, accounting applicability and the list of conditions.
 * @bizcity-role CTR TRS UIX
 */
export interface SetupReceiptView {
  approval: SetupReceiptInput['approval'];
  modules: SetupModule[];
  modulesState: FileState;
  template: SetupReceiptInput['template'];
  accounting: AccountingApplicability;
  conditions: SetupCondition[];
}

const cond = (s: FileState): ConditionState => (s === 'recorded' ? 'recorded' : s === 'unavailable' ? 'unavailable' : 'missing');

/**
 * Build a `SetupReceiptView` from receipt input, deriving conditions for approval, modules and template and marking tests and backup as `no_source`.
 * @bizcity-role TRS UIX
 */
export function setupReceiptView(r: SetupReceiptInput, accounting: AccountingApplicability = 'undetermined'): SetupReceiptView {
  return {
    approval: r.approval,
    modules: r.modules.items,
    modulesState: r.modules.state,
    template: r.template,
    accounting,
    conditions: [
      { key: 'approval', state: cond(r.approval.state) },
      { key: 'modules', state: cond(r.modules.state) },
      { key: 'template', state: cond(r.template.state) },
      { key: 'tests', state: 'no_source' },
      { key: 'backup', state: 'no_source' },
    ],
  };
}
