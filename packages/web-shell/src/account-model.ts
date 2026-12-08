// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:33 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b — mô hình thuần của hai việc ở màn Chi tiết người dùng (mockup u4, chủ duyệt 2026-12-07):
//   đặt lại mật khẩu (gửi liên kết qua email hoặc mật khẩu tạm hiện MỘT lần; lõi đòi xác thực lại) và đổi vai chính (hiệu lực ngay: người đó bị đăng xuất mọi máy).
//   Lỗi lõi ⇒ câu riêng + cách sửa qua problemOf (vùng chữ `pw.*` / `role.*`). Không React.
import type { ShellT } from './i18n-core.js';
import { problemOf, type LockProblem } from './lock-model.js';
import { primaryRoles, type RoleOption } from './invite-model.js';

export type ResetMode = 'email' | 'temporary';
export const RESET_MODES: readonly ResetMode[] = ['email', 'temporary'];
/** Đầu vào core.users.reset-password; mật khẩu xác thực lại chỉ gửi khi có. */
export const resetInput = (id: string, mode: ResetMode, confirmPassword?: string): Record<string, unknown> => ({ id, mode, ...(confirmPassword ? { confirmPassword } : {}) });
/** Kết quả đặt lại: email ⇒ hạn liên kết; mật khẩu tạm ⇒ hiện một lần (không lưu ở đâu khác). */
export interface ResetDone { mode: ResetMode; expiresAt?: string; temporaryPassword?: string }
export async function runReset(call: (id: string, input: Record<string, unknown>) => Promise<any>, id: string, mode: ResetMode, t: ShellT, confirmPassword?: string):
  Promise<{ ok: true; done: ResetDone } | { ok: false; problem: LockProblem }> {
  try {
    const r = await call('core.users.reset-password', resetInput(id, mode, confirmPassword));
    return { ok: true, done: { mode, ...(typeof r?.expiresAt === 'string' ? { expiresAt: r.expiresAt } : {}), ...(mode === 'temporary' && typeof r?.temporaryPassword === 'string' ? { temporaryPassword: r.temporaryPassword } : {}) } };
  } catch (e) { return { ok: false, problem: problemOf(e, t, 'pw') }; }
}

/** Vai chính chọn được: như khi mời (vai hệ thống đang dùng, không Chủ sở hữu — giao chủ là việc riêng), bỏ vai hiện tại. */
export const roleChoices = (roles: RoleOption[], current: string): RoleOption[] => primaryRoles(roles).filter((r) => r.key !== current);
export async function runRoleChange(call: (id: string, input: Record<string, unknown>) => Promise<any>, id: string, role: string, t: ShellT):
  Promise<{ ok: true; role: string } | { ok: false; problem: LockProblem }> {
  if (!role) return { ok: false, problem: { reason: 'ROLE_REQUIRED', message: t('role.err_pick') } };
  try {
    const r = await call('core.users.update', { id, role });
    return { ok: true, role: String(r?.user?.role ?? role) };
  } catch (e) { return { ok: false, problem: problemOf(e, t, 'role') }; }
}
