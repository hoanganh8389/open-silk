// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:33 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b — mô hình thuần của hai việc ở màn Chi tiết người dùng (mockup u4, chủ duyệt 2026-12-07):
//   đặt lại mật khẩu (gửi liên kết qua email hoặc mật khẩu tạm hiện MỘT lần; lõi đòi xác thực lại) và đổi vai chính (hiệu lực ngay: người đó bị đăng xuất mọi máy).
//   Lỗi lõi ⇒ câu riêng + cách sửa qua problemOf (vùng chữ `pw.*` / `role.*`). Không React.
import type { ShellT } from './i18n-core.js';
import { problemOf, type LockProblem } from './lock-model.js';
import { primaryRoles, type RoleOption } from './invite-model.js';

/**
 * Password reset mode: `email` sends a reset link, `temporary` returns a one-time temporary password.
 * @bizcity-role CTR GRD
 */
export type ResetMode = 'email' | 'temporary';
/**
 * List of password reset modes offered by the account screen: `email` (send a reset link) and `temporary` (issue a temporary password).
 * @bizcity-role CTR UIX
 */
export const RESET_MODES: readonly ResetMode[] = ['email', 'temporary'];
/**
 * Đầu vào core.users.reset-password; mật khẩu xác thực lại chỉ gửi khi có.
 * @bizcity-role GRD CTR
 */
export const resetInput = (id: string, mode: ResetMode, confirmPassword?: string): Record<string, unknown> => ({ id, mode, ...(confirmPassword ? { confirmPassword } : {}) });
/**
 * Kết quả đặt lại: email ⇒ hạn liên kết; mật khẩu tạm ⇒ hiện một lần (không lưu ở đâu khác).
 * @bizcity-role CTR UIX
 */
export interface ResetDone { mode: ResetMode; expiresAt?: string; temporaryPassword?: string }
/**
 * Call `core.users.reset-password` for a user and return `{ ok, done }` with link expiry or temporary password, or `{ ok: false, problem }` on failure.
 * @bizcity-role UIX GRD
 */
export async function runReset(call: (id: string, input: Record<string, unknown>) => Promise<any>, id: string, mode: ResetMode, t: ShellT, confirmPassword?: string):
  Promise<{ ok: true; done: ResetDone } | { ok: false; problem: LockProblem }> {
  try {
    const r = await call('core.users.reset-password', resetInput(id, mode, confirmPassword));
    return { ok: true, done: { mode, ...(typeof r?.expiresAt === 'string' ? { expiresAt: r.expiresAt } : {}), ...(mode === 'temporary' && typeof r?.temporaryPassword === 'string' ? { temporaryPassword: r.temporaryPassword } : {}) } };
  } catch (e) { return { ok: false, problem: problemOf(e, t, 'pw') }; }
}

/**
 * Vai chính chọn được: như khi mời (vai hệ thống đang dùng, không Chủ sở hữu — giao chủ là việc riêng), bỏ vai hiện tại.
 * @bizcity-role UIX GRD
 */
export const roleChoices = (roles: RoleOption[], current: string): RoleOption[] => primaryRoles(roles).filter((r) => r.key !== current);
/**
 * Change a user's primary role via `core.users.update`; return `{ ok, role }`, or a `ROLE_REQUIRED` / mapped problem when no role is given or the call fails.
 * @bizcity-role UIX GRD
 */
export async function runRoleChange(call: (id: string, input: Record<string, unknown>) => Promise<any>, id: string, role: string, t: ShellT):
  Promise<{ ok: true; role: string } | { ok: false; problem: LockProblem }> {
  if (!role) return { ok: false, problem: { reason: 'ROLE_REQUIRED', message: t('role.err_pick') } };
  try {
    const r = await call('core.users.update', { id, role });
    return { ok: true, role: String(r?.user?.role ?? role) };
  } catch (e) { return { ok: false, problem: problemOf(e, t, 'role') }; }
}
