// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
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

/**
 * Signed-in user as returned by login: id, email, optional full name and role.
 * @bizcity-role CTR GRD
 */
export interface AuthUser { id: string; email: string; fullName?: string; role?: string }
/**
 * Result of `core.auth.login`: access token, optional expiry, the user and whether a password change is required before entering the app.
 * @bizcity-role CTR GRD
 */
export interface LoginResult { accessToken: string; expiresAt?: string; user: AuthUser; mustChangePassword: boolean }
/**
 * Ba khung của u1: ① đăng nhập · ② quên mật khẩu · ③ tạm khoá.
 * @bizcity-role CTR UIX
 */
export type SignInMode = 'login' | 'forgot' | 'locked';
/**
 * Sign-in problem shown to the user: reason code, message, optional hint, error code, request id and `retryAfter` seconds.
 * @bizcity-role CTR UIX GRD
 */
export interface AuthProblem { reason: string; message: string; hint?: string; code?: string; requestId?: string; retryAfter?: number }

/**
 * Đầu vào core.auth.login. Mã đơn vị đã biết theo tên miền (Q-U-2) thắng ô nhập; rỗng ⇒ không gửi (bản cài một đơn vị).
 * @bizcity-role GRD CTR
 */
export function signInInput(form: { tenantCode?: string; email: string; password: string }, fixedTenant?: string): Record<string, string> {
  const tenantCode = (fixedTenant ?? form.tenantCode ?? '').trim();
  return { ...(tenantCode ? { tenantCode } : {}), email: form.email.trim(), password: form.password };
}

/**
 * Đầu vào core.auth.password.forgot (cùng luật mã đơn vị).
 * @bizcity-role GRD CTR
 */
export function forgotInput(form: { tenantCode?: string; email: string }, fixedTenant?: string): Record<string, string> {
  const tenantCode = (fixedTenant ?? form.tenantCode ?? '').trim();
  return { ...(tenantCode ? { tenantCode } : {}), email: form.email.trim() };
}

/**
 * Lỗi đăng nhập ⇒ câu cho người dùng theo LÝ DO (không theo mã HTTP). Lý do lạ ⇒ câu của máy chủ, không tự bịa.
 * @bizcity-role UIX GRD
 */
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

/**
 * Tạm khoá do sai nhiều lần / bộ hãm ⇒ khung ③ (tự mở sau retryAfter), khác "Đã khoá" do quản trị.
 * @bizcity-role GRD UIX
 */
export const isLockout = (p: AuthProblem | null | undefined): boolean => !!p && (p.reason === 'AUTH_TEMPORARILY_LOCKED' || p.reason === 'AUTH_THROTTLED');

/**
 * "Thử lại sau N phút (lúc HH:MM)" — giờ theo máy người dùng; `now` cố định cho test.
 * @bizcity-role UIX FND
 */
export function retryText(seconds: number, t: ShellT = shellT, now: number = Date.now()): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const at = new Date(now + seconds * 1000);
  const hh = String(at.getHours()).padStart(2, '0'); const mm = String(at.getMinutes()).padStart(2, '0');
  return t('auth.locked.retry', { minutes, at: `${hh}:${mm}` });
}

/**
 * Kiểm phía trình khách trước khi gửi đổi mật khẩu (máy chủ vẫn kiểm chính sách — đây chỉ để sửa sớm).
 * @bizcity-role GRD UIX
 */
export function newPasswordProblems(next: string, confirm: string, minLength = 10, t: ShellT = shellT): string[] {
  const out: string[] = [];
  if (next.length < minLength) out.push(t('auth.change.too_short', { min: minLength }));
  if (confirm !== next) out.push(t('auth.change.mismatch'));
  return out;
}

/**
 * Sau đăng nhập: mật khẩu tạm ⇒ phải qua màn u9 ④ trước khi vào app (lõi chặn mọi action khác: AUTH_PASSWORD_CHANGE_REQUIRED).
 * @bizcity-role GRD UIX
 */
export const nextAfterSignIn = (r: Pick<LoginResult, 'mustChangePassword'>): 'change-password' | 'app' => (r.mustChangePassword ? 'change-password' : 'app');

// [2026-12-07 11:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 u9 ①②③ · u1 ③ — liên kết trong thư, liên kết hỏng, đếm ngược tạm khoá, thước độ mạnh mật khẩu;
//   nhớ mã đơn vị lần trước (lấy từ LoginPage của open-ketoan — chuyển sang lõi để open-ketoan bỏ bản riêng, PHASE-046 S046-9).

/**
 * Liên kết trong thư của lõi: `#/dang-nhap/moi?token=…` (lời mời) · `#/dang-nhap/dat-lai?token=…` (đặt lại). Mã KHÔNG kiểm ở đây — máy chủ quyết.
 * @bizcity-role CTR GRD
 */
export interface AuthLink { kind: 'invite' | 'reset'; token: string }
/**
 * Parse an invite (`#/dang-nhap/moi`) or reset (`#/dang-nhap/dat-lai`) hash link and return its kind and `token`, or null when malformed or the token exceeds 200 chars.
 * @bizcity-role GRD UIX
 */
export function parseAuthLink(hash: string): AuthLink | null {
  const m = /^#?\/dang-nhap\/(moi|dat-lai)\?(.*)$/.exec(hash.trim());
  if (!m) return null;
  const token = new URLSearchParams(m[2]).get('token') ?? '';
  return token && token.length <= 200 ? { kind: m[1] === 'moi' ? 'invite' : 'reset', token } : null;
}

/**
 * Mã một lần hỏng (hết hạn, đã dùng, sai — lõi trả MỘT lý do cho cả ba, không cho dò mã) ⇒ khung u9 ③.
 * @bizcity-role GRD UIX
 */
export const isTokenInvalid = (p: AuthProblem | null | undefined): boolean => p?.reason === 'AUTH_TOKEN_INVALID';

/**
 * Số giây còn khoá: retryAfter tính từ lúc nhận lỗi (`since`).
 * @bizcity-role FND UIX
 */
export const lockLeft = (retryAfter: number, since: number, now: number): number => Math.max(0, Math.ceil(retryAfter - (now - since) / 1000));
/**
 * 840 ⇒ "14:00" (nút "Đăng nhập (sau 14:00)" của mockup u1 ③).
 * @bizcity-role FND UIX
 */
export const mmss = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

/**
 * Thước độ mạnh 0…4 — chỉ để gợi ý khi gõ; luật thật (danh sách mật khẩu lộ, trùng email / tên đơn vị) ở máy chủ.
 * @bizcity-role GRD UIX
 */
export function passwordMeter(pw: string, minLength = 10): 0 | 1 | 2 | 3 | 4 {
  if (pw.length < minLength) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return (1 + (pw.length >= minLength + 4 ? 1 : 0) + (kinds >= 3 ? 1 : 0) + (pw.length >= 16 && kinds >= 2 ? 1 : 0)) as 1 | 2 | 3 | 4;
}

/**
 * Nhớ mã đơn vị lần trước trên máy này (không phải bí mật). Trình duyệt chặn localStorage ⇒ không nhớ, không lỗi.
 * @bizcity-role UIX DAT
 */
export const TENANT_MEMORY_KEY = 'bizcity.signin.tenant';
/**
 * Return the tenant code remembered on this device, or an empty string when none is stored or storage is blocked.
 * @bizcity-role UIX DAT
 */
export function rememberedTenant(store: Pick<Storage, 'getItem'> | null | undefined = typeof localStorage === 'undefined' ? null : localStorage): string {
  try { return store?.getItem(TENANT_MEMORY_KEY) ?? ''; } catch { return ''; } // nuot-loi: localStorage bị chặn ⇒ không nhớ
}
/**
 * Save a non-empty trimmed tenant code to `localStorage` under `TENANT_MEMORY_KEY`, silently ignoring storage errors.
 * @bizcity-role UIX DAT
 */
export function rememberTenant(code: string, store: Pick<Storage, 'setItem'> | null | undefined = typeof localStorage === 'undefined' ? null : localStorage): void {
  try { if (code.trim()) store?.setItem(TENANT_MEMORY_KEY, code.trim()); } catch { /* nuot-loi: localStorage bị chặn ⇒ không nhớ */ }
}
