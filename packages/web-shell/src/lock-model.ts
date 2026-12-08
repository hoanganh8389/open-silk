// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:12 PM Johnny Chu - Chu Hoàng Anh] S003-21 u7 — mô hình thuần của "Khoá / mở khoá có lý do" và bốn trạng thái màn Người dùng (mockup u7, chủ duyệt 2026-12-07):
//   lỗi tải danh sách ⇒ không có quyền / phiên hết hạn / lỗi có cách sửa; khoá cần lý do + xác thực lại (lõi: requireStepUp), mở khoá cần lý do (với người chờ duyệt = duyệt);
//   lỗi của lõi ⇒ câu riêng + cách sửa + nút sửa nhanh. Không React.
import type { ShellT } from './i18n-core.js';

export type LockAction = 'lock' | 'unlock';
/** Lỗi khi tải danh sách thuộc khung nào của u7: không có quyền · phiên hết / bị thu hồi · lỗi thường (có thử lại). */
export type LoadKind = 'denied' | 'session' | 'error';
export function loadKind(e: unknown): LoadKind {
  const x = (e ?? {}) as { code?: string; status?: number; details?: { reason?: string } };
  const reason = String(x.details?.reason ?? '');
  if (x.code === 'UNAUTHORIZED' || x.status === 401 || reason.startsWith('AUTH_SESSION') || reason === 'AUTH_REFRESH_REUSED') return 'session';
  if (x.code === 'FORBIDDEN' || x.status === 403) return 'denied';
  return 'error';
}

/** Lý do 3–200 ký tự (lõi: Reason). Trả khoá chữ lỗi hoặc null. */
export function reasonProblem(reason: string): string | null {
  const n = reason.trim().length;
  return n < 3 ? 'lock.err_reason' : n > 200 ? 'lock.err_reason_long' : null;
}
/** Đầu vào core.users.lock / core.users.unlock. Mật khẩu xác thực lại chỉ cho khoá và chỉ khi có. */
export function lockInput(action: LockAction, id: string, reason: string, confirmPassword?: string): Record<string, unknown> {
  return { id, reason: reason.trim(), ...(action === 'lock' && confirmPassword ? { confirmPassword } : {}) };
}
export const LOCK_ACTION: Record<LockAction, string> = { lock: 'core.users.lock', unlock: 'core.users.unlock' };

export type LockFix = 'step_up';
export interface LockProblem { reason: string; message: string; hint?: string; code?: string; requestId?: string; fix?: LockFix; blockedBy?: string[] }
/** Lỗi của lõi khi khoá / mở khoá ⇒ câu riêng (lý do đã biết) + cách sửa; hook của app chặn khoá ⇒ liệt kê việc còn dở. */
export const lockProblem = (e: unknown, t: ShellT): LockProblem => problemOf(e, t, 'lock');
// [2026-12-08 06:32 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b — tách phần đọc lỗi lõi theo vùng chữ để sheet đặt lại mật khẩu / đổi vai chính dùng chung (`<ns>.reason.*` · `<ns>.fix.*`)
/** Lỗi lõi ⇒ câu riêng từ `<ns>.reason.<lý do>` (không có ⇒ câu của lõi, rồi `<ns>.reason.other`) + cách sửa `<ns>.fix.<lý do>`; cần xác thực lại ⇒ fix step_up. */
export function problemOf(e: unknown, t: ShellT, ns: string): LockProblem {
  const x = (e ?? {}) as { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string };
  const reason = String(x.details?.reason ?? (Array.isArray(x.details?.blockedBy) ? 'BLOCKED' : x.code ?? 'INTERNAL_ERROR'));
  const k = `${ns}.reason.${reason.toLowerCase()}`;
  const own = t(k);
  const hk = `${ns}.fix.${reason.toLowerCase()}`;
  const hint = t(hk) !== hk ? t(hk) : undefined;
  const blockedBy = Array.isArray(x.details?.blockedBy) ? (x.details!.blockedBy as unknown[]).map(String).slice(0, 10) : undefined;
  return { reason, message: own !== k ? own : (x.message || t(`${ns}.reason.other`)), ...(hint ? { hint } : {}), code: x.code, requestId: x.requestId,
    ...(reason === 'AUTH_STEP_UP_REQUIRED' ? { fix: 'step_up' as const } : {}), ...(blockedBy?.length ? { blockedBy } : {}) };
}

/** Gửi khoá / mở khoá (tách khỏi React — test bằng call giả). Thành công ⇒ trạng thái mới của người dùng (lõi trả). */
export async function runLock(call: (id: string, input: Record<string, unknown>) => Promise<any>, action: LockAction, id: string, reason: string, t: ShellT, confirmPassword?: string):
  Promise<{ ok: true; status: string } | { ok: false; problem: LockProblem }> {
  try {
    const r = await call(LOCK_ACTION[action], lockInput(action, id, reason, confirmPassword));
    return { ok: true, status: String(r?.user?.status ?? (action === 'lock' ? 'locked' : 'active')) };
  } catch (e) { return { ok: false, problem: lockProblem(e, t) }; }
}
