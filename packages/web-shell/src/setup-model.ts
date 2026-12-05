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
export interface SetupModule { key: string; id?: string; version?: string; hash?: string; installedBy?: string; installedAt?: string }
export interface SetupReceiptInput {
  approval: { state: FileState; count: number; revision?: number; approvedBy?: string; approvedAt?: string; specHash?: string; note?: string };
  modules: { state: FileState; items: SetupModule[] };
  template: { state: FileState; template?: string; version?: string; digest?: string; core?: string; source?: string; createdAt?: string; createdBy?: string };
}

/** Một điều kiện: ghi nhận (`recorded`), chưa có (`missing`), không đọc được (`unavailable`) hay chưa có nguồn đo (`no_source`). */
export type ConditionState = 'recorded' | 'missing' | 'unavailable' | 'no_source';
export interface SetupCondition { key: 'approval' | 'modules' | 'template' | 'tests' | 'backup'; state: ConditionState }

export interface SetupReceiptView {
  approval: SetupReceiptInput['approval'];
  modules: SetupModule[];
  modulesState: FileState;
  template: SetupReceiptInput['template'];
  accounting: AccountingApplicability;
  conditions: SetupCondition[];
}

const cond = (s: FileState): ConditionState => (s === 'recorded' ? 'recorded' : s === 'unavailable' ? 'unavailable' : 'missing');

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
