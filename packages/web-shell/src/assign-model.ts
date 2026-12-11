// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:44 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4c — mô hình thuần của "Gán vai" và "Thu hồi vai" theo đơn vị (mockup u4 + u8, chủ duyệt 2026-12-07):
//   gán = vai × phạm vi × mục đích × hiệu lực × lý do (vai rủi ro cao ⇒ lõi đòi xác thực lại); thu hồi = một lần gán + lý do (không sửa dòng cũ).
//   Dùng lại đầu vào core.roles.assign của sheet mời (assignInput), lỗi lõi qua problemOf (vùng chữ `assign.*` / `revoke.*`). Không React.
import type { ShellT } from './i18n-core.js';
import { EMPTY_ADD_FORM, assignInput } from './invite-model.js';
import { problemOf, reasonProblem, type LockProblem } from './lock-model.js';

/**
 * State of the role-assignment form: role, scope, purpose, validity dates and reason.
 * @bizcity-role CTR UIX GRD
 */
export interface AssignForm { role: string; scope: string; purpose: string; validFrom: string; validTo: string; reason: string }
/**
 * Initial empty `AssignForm` (tenant scope, `operate` purpose, no dates or reason).
 * @bizcity-role UIX
 */
export const EMPTY_ASSIGN_FORM: AssignForm = { role: '', scope: 'tenant', purpose: 'operate', validFrom: '', validTo: '', reason: '' };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/**
 * Ô sai (khoá ô ⇒ khoá chữ); rỗng ⇒ gửi được. `today` = yyyy-mm-dd (giờ Việt Nam).
 * @bizcity-role GRD UIX
 */
export function assignProblems(f: AssignForm, today: string): Record<string, string> {
  const p: Record<string, string> = {};
  if (!f.role) p.role = 'assign.err_role';
  const r = reasonProblem(f.reason);
  if (r) p.reason = r;
  if (f.validFrom && !ISO.test(f.validFrom)) p.validFrom = 'assign.err_date';
  const from = f.validFrom && ISO.test(f.validFrom) ? f.validFrom : today;
  if (f.validTo && (!ISO.test(f.validTo) || f.validTo < from)) p.validTo = 'assign.err_valid_to';
  return p;
}
/**
 * Đầu vào core.roles.assign: như sheet mời (cả đơn vị · vận hành · không hạn ⇒ không gửi thừa) + ngày bắt đầu khi có.
 * @bizcity-role GRD CTR
 */
export function assignFormInput(f: AssignForm, userId: string, confirmPassword?: string): Record<string, unknown> {
  const base = assignInput({ ...EMPTY_ADD_FORM, extraRole: f.role, scope: f.scope, purpose: f.purpose, validTo: f.validTo, reason: f.reason }, userId, confirmPassword)!;
  return f.validFrom ? { ...base, validFrom: f.validFrom } : base;
}
/**
 * Return true when the assignment form differs from its empty defaults, so closing it should ask for confirmation.
 * @bizcity-role UIX
 */
export const isAssignDirty = (f: AssignForm): boolean => !!(f.role || f.reason.trim() || f.validFrom || f.validTo || f.scope !== 'tenant' || f.purpose !== 'operate');

/**
 * Gán: lõi trả `created:false` khi đã có đúng lần gán đó (gán lại không tạo dòng mới).
 * @bizcity-role UIX GRD
 */
export async function runAssign(call: (id: string, input: Record<string, unknown>) => Promise<any>, f: AssignForm, userId: string, t: ShellT, confirmPassword?: string):
  Promise<{ ok: true; id: string; created: boolean } | { ok: false; problem: LockProblem }> {
  try {
    const r = await call('core.roles.assign', assignFormInput(f, userId, confirmPassword));
    return { ok: true, id: String(r?.id ?? ''), created: r?.created !== false };
  } catch (e) { return { ok: false, problem: problemOf(e, t, 'assign') }; }
}
/**
 * Thu hồi một lần gán có lý do; gọi lại khi đã thu hồi: lõi không đổi gì.
 * @bizcity-role UIX GRD
 */
export async function runRevoke(call: (id: string, input: Record<string, unknown>) => Promise<any>, userId: string, assignmentId: string, reason: string, t: ShellT):
  Promise<{ ok: true } | { ok: false; problem: LockProblem }> {
  try {
    await call('core.roles.revoke', { id: userId, assignmentId, reason: reason.trim() });
    return { ok: true };
  } catch (e) { return { ok: false, problem: problemOf(e, t, 'revoke') }; }
}
