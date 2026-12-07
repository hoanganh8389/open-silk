// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 u1 · u9 — mô hình thuần của màn đăng nhập / quên mật khẩu / tạm khoá / bắt đổi mật khẩu tạm / đăng xuất
//   (mockup docs/ui/mockup-src/nguoi-dung-vai.html #u1 #u9, chủ duyệt 2026-12-07). Không React, không mạng: test được bằng hàm thường.
/**
 * Hợp đồng lõi (core.auth.*, bizcity_users@1 §10.1):
 *   login            { tenantCode?, email, password }        ⇒ LoginResult { accessToken, expiresAt, user, mustChangePassword }
 *   password.forgot  { tenantCode?, email }                  ⇒ luôn cùng một câu (không lộ email có hay không)
 *   change-password  { currentPassword, newPassword }        ⇒ LoginResult mới (phiên khác bị thu hồi)
 *   logout           { all? }                                ⇒ { revoked } — thu hồi phiên ở MÁY CHỦ
 * Lỗi về phong bì lõi; lý do nằm ở details.reason (AUTH_INVALID_CREDENTIALS, AUTH_TEMPORARILY_LOCKED + details.retryAfter giây, …).
 */
import { shellT, type ShellT } from './i18n-core.js';

export interface AuthUser { id: string; email: string; fullName?: string; role?: string }
export interface LoginResult { accessToken: string; expiresAt?: string; user: AuthUser; mustChangePassword: boolean }
/** Ba khung của u1: ① đăng nhập · ② quên mật khẩu · ③ tạm khoá. */
export type SignInMode = 'login' | 'forgot' | 'locked';
export interface AuthProblem { reason: string; message: string; hint?: string; code?: string; requestId?: string; retryAfter?: number }

/** Đầu vào core.auth.login. Mã đơn vị đã biết theo tên miền (Q-U-2) thắng ô nhập; rỗng ⇒ không gửi (bản cài một đơn vị). */
export function signInInput(form: { tenantCode?: string; email: string; password: string }, fixedTenant?: string): Record<string, string> {
  const tenantCode = (fixedTenant ?? form.tenantCode ?? '').trim();
  return { ...(tenantCode ? { tenantCode } : {}), email: form.email.trim(), password: form.password };
}

/** Đầu vào core.auth.password.forgot (cùng luật mã đơn vị). */
export function forgotInput(form: { tenantCode?: string; email: string }, fixedTenant?: string): Record<string, string> {
  const tenantCode = (fixedTenant ?? form.tenantCode ?? '').trim();
  return { ...(tenantCode ? { tenantCode } : {}), email: form.email.trim() };
}

/** Lỗi đăng nhập ⇒ câu cho người dùng theo LÝ DO (không theo mã HTTP). Lý do lạ ⇒ câu của máy chủ, không tự bịa. */
export function authProblem(e: unknown, t: ShellT = shellT): AuthProblem {
  const x = (e ?? {}) as { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string };
  const reason = String(x.details?.reason ?? x.code ?? 'INTERNAL_ERROR');
  const ra = Number(x.details?.retryAfter);
  const retryAfter = Number.isFinite(ra) && ra > 0 ? Math.ceil(ra) : undefined;
  const key = `auth.err.${reason.toLowerCase()}`;
  const own = t(key);
  const message = own !== key ? own : (x.message || t('auth.err.other'));
  const hk = `auth.hint.${reason.toLowerCase()}`;
  const hint = t(hk) !== hk ? t(hk) : undefined;
  return { reason, message, ...(hint ? { hint } : {}), code: x.code, requestId: x.requestId, ...(retryAfter ? { retryAfter } : {}) };
}

/** Tạm khoá do sai nhiều lần / bộ hãm ⇒ khung ③ (tự mở sau retryAfter), khác "Đã khoá" do quản trị. */
export const isLockout = (p: AuthProblem | null | undefined): boolean => !!p && (p.reason === 'AUTH_TEMPORARILY_LOCKED' || p.reason === 'AUTH_THROTTLED');

/** "Thử lại sau N phút (lúc HH:MM)" — giờ theo máy người dùng; `now` cố định cho test. */
export function retryText(seconds: number, t: ShellT = shellT, now: number = Date.now()): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const at = new Date(now + seconds * 1000);
  const hh = String(at.getHours()).padStart(2, '0'); const mm = String(at.getMinutes()).padStart(2, '0');
  return t('auth.locked.retry', { minutes, at: `${hh}:${mm}` });
}

/** Kiểm phía trình khách trước khi gửi đổi mật khẩu (máy chủ vẫn kiểm chính sách — đây chỉ để sửa sớm). */
export function newPasswordProblems(next: string, confirm: string, minLength = 10, t: ShellT = shellT): string[] {
  const out: string[] = [];
  if (next.length < minLength) out.push(t('auth.change.too_short', { min: minLength }));
  if (confirm !== next) out.push(t('auth.change.mismatch'));
  return out;
}

/** Sau đăng nhập: mật khẩu tạm ⇒ phải qua màn u9 ④ trước khi vào app (lõi chặn mọi action khác: AUTH_PASSWORD_CHANGE_REQUIRED). */
export const nextAfterSignIn = (r: Pick<LoginResult, 'mustChangePassword'>): 'change-password' | 'app' => (r.mustChangePassword ? 'change-password' : 'app');
