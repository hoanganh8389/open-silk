// @bizcity-layer P permissions
// [2026-12-05 12:15 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B4 (PHASE-003 · 50): hàm THUẦN của bizcity_users@1 1.2.0 §11–§15 — chép đúng bản tham chiếu
//   bizcity-platform tools/lib/users-auth.mjs (cùng thuật toán, cùng số, cùng mã lý do). Vector: packages/contracts/vectors/users-auth-algorithms.vectors.json
//   (chép nguyên từ bizcity-platform schema/users/vectors/, test/users-auth-policy.test.mjs chạy MỌI ca). Không đọc CSDL, không đồng hồ: thời điểm là giây Unix do bên gọi đưa.
/**
 * Chính sách đăng nhập / phiên / mã một lần của lõi (R-PLAT-6: luật chuyển trạng thái là hàm thuần có vector).
 *
 *   checkPassword        độ dài = điểm mã sau NFC; so sánh NFKC + chữ thường; thứ tự length_max → length_min → same_as_email → same_as_tenant → common
 *   lockoutSeconds       khoá ở bội số của ngưỡng: min(base × 2^(k−1), 24 giờ)
 *   tokenHash / RAW_TOKEN / newRawToken   mã 32 byte base64url (43 ký tự); băm sha256 hex chữ thường trên chuỗi đúng như gửi
 *   normEmail / normIp / bucketHash / windowStart / throttleDecision   khoá bộ hãm, không lưu email / IP rõ; IPv6 gộp /64
 *   loginOutcome         thứ tự quyết định đăng nhập (không lộ tài khoản)
 *   refreshDecision      xoay vé làm mới; dùng lại vé đã xoay ⇒ thu hồi cả họ
 *   oneTimeTokenDecision mọi trường hợp hỏng cùng AUTH_TOKEN_INVALID
 *   userStatus           trạng thái suy ra, không có cột
 *   stepUpValid          0 ≤ bây giờ − lúc xác nhận ≤ 600 giây
 */
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Hằng số của chuẩn 1.2.0 (§13). Cài đặt đơn vị chỉ được siết chặt hơn (R-USER-27). */
export const AUTH_POLICY = Object.freeze({
  passwordMinLength: 10,
  passwordMaxLength: 128,
  accessTokenSeconds: 30 * 60,
  refreshIdleSeconds: 14 * 86400,
  refreshAbsoluteSeconds: 30 * 86400,
  lockoutThreshold: 5,
  lockoutBaseSeconds: 15 * 60,
  lockoutMaxSeconds: 24 * 3600,
  stepUpSeconds: 10 * 60,
  tokenTtlSeconds: Object.freeze({ invite: 72 * 3600, password_reset: 30 * 60, signup_verify: 24 * 3600 }),
});

export type PasswordRule = 'length_min' | 'length_max' | 'same_as_email' | 'same_as_tenant' | 'common';

/* ── 1. Mật khẩu (§13.1) ── */

/** Độ dài = số điểm mã Unicode sau NFC. */
export const passwordLength = (pw: string): number => [...pw.normalize('NFC')].length;
/** Dạng so sánh: NFKC + chữ thường. Chỉ để so, không bao giờ để băm hay lưu. */
export const foldForCompare = (s: string): string => s.normalize('NFKC').toLowerCase();

const here = path.dirname(fileURLToPath(import.meta.url));
let common: ReadonlySet<string> | null = null;
/** Danh sách mật khẩu phổ biến đóng gói ở packages/platform/db/auth/common-passwords.txt (≥ 10 000 mục, đã ở dạng so sánh; nguồn: db/auth/README.md). */
export function commonPasswords(): ReadonlySet<string> {
  if (!common) {
    const file = process.env.BIZCITY_COMMON_PASSWORDS || path.resolve(here, '../../../db/auth/common-passwords.txt');
    common = new Set(readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map(foldForCompare));
  }
  return common;
}

export interface PasswordContext { email?: string; tenantName?: string; minLength?: number; common?: ReadonlySet<string> | readonly string[] }

/** Kiểm mật khẩu mới: null = đạt, không thì `details.rule` của AUTH_PASSWORD_WEAK. Không luật thành phần, không cắt khoảng trắng. */
export function checkPassword(pw: unknown, ctx: PasswordContext = {}): PasswordRule | null {
  if (typeof pw !== 'string') return 'length_min';
  const min = Math.max(AUTH_POLICY.passwordMinLength, ctx.minLength ?? AUTH_POLICY.passwordMinLength);
  const n = passwordLength(pw);
  if (n > AUTH_POLICY.passwordMaxLength) return 'length_max';
  if (n < min) return 'length_min';
  const f = foldForCompare(pw);
  const e = foldForCompare((ctx.email ?? '').trim());
  if (e && (f === e || f === e.split('@')[0])) return 'same_as_email';
  if (ctx.tenantName && f === foldForCompare(ctx.tenantName.trim())) return 'same_as_tenant';
  const list = ctx.common ?? commonPasswords();
  const has = list instanceof Set ? list.has(f) : (list as readonly string[]).some((x) => foldForCompare(x) === f);
  if (has) return 'common';
  return null;
}

/* ── 2. Tạm khoá (§14.2) ── */

/** Số giây tạm khoá khi bộ đếm sai liên tiếp vừa lên `failures`; không phải bội số của ngưỡng ⇒ 0. */
export function lockoutSeconds(failures: number, o: { threshold?: number; base?: number; max?: number } = {}): number {
  const threshold = o.threshold ?? AUTH_POLICY.lockoutThreshold;
  const base = o.base ?? AUTH_POLICY.lockoutBaseSeconds;
  const max = o.max ?? AUTH_POLICY.lockoutMaxSeconds;
  if (!Number.isInteger(failures) || failures < threshold || failures % threshold !== 0) return 0;
  const k = failures / threshold;
  return Math.min(base * 2 ** (k - 1), max);
}

/* ── 3. Mã bí mật và băm (§14.3) ── */

/** Mã thô hợp lệ: 32 byte ngẫu nhiên, base64url không đệm = đúng 43 ký tự. */
export const RAW_TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** Băm lưu CSDL: sha256 hex chữ thường trên byte UTF-8 của chuỗi mã đúng như gửi (không giải base64). */
export const tokenHash = (raw: string): string => createHash('sha256').update(raw, 'utf8').digest('hex');
/** Mã mới: 32 byte ngẫu nhiên, base64url không đệm. */
export const newRawToken = (): string => randomBytes(32).toString('base64url');

/* ── 4. Khoá bộ hãm (§14.2) ── */

export const normEmail = (email: string): string => email.trim().normalize('NFKC').toLowerCase();

/** IPv4 giữ nguyên (bỏ số 0 đầu); IPv6 gộp /64 (bốn nhóm đầu, đủ 4 chữ hex thường) + "::/64"; IPv4 ánh xạ trong IPv6 ⇒ IPv4. */
export function normIp(ip: string): string {
  const s = ip.trim().toLowerCase();
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (v4) return v4[1]!.split('.').map((x) => String(Number(x))).join('.');
  const [head, tail = ''] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = s.includes('::') ? (tail ? tail.split(':') : []) : [];
  const groups = s.includes('::') ? [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) throw new Error('IP không hợp lệ: ' + ip);
  return groups.slice(0, 4).map((g) => g.padStart(4, '0')).join(':') + '::/64';
}

/** IP che một khúc cho danh sách phiên (SessionInfo.ipPrefix): IPv4 `203.0.113.*`, IPv6 `/64`. IP lạ ⇒ undefined. */
export function ipPrefix(ip: string): string | undefined {
  try {
    const n = normIp(ip);
    return n.includes('::/64') ? n : n.split('.').slice(0, 3).join('.') + '.*';
  } catch { return undefined; } // nuot-loi: IP không đọc được ⇒ không ghi tiền tố
}

/** Khoá bộ hãm = sha256 hex của các phần nối bằng "\n". */
export const bucketHash = (kind: string, parts: readonly string[]): string => createHash('sha256').update([kind, ...parts].join('\n'), 'utf8').digest('hex');
/** Đầu cửa sổ cố định (giây Unix) chứa `nowSec` (nowSec, windowSec là số nguyên không âm). */
export const windowStart = (nowSec: number, windowSec: number): number => nowSec - (nowSec % windowSec);

export type ThrottleKind = 'login.ip' | 'forgot.email' | 'register.ip' | 'token.ip';
export const THROTTLES: Readonly<Record<ThrottleKind, { limit: number; windowSec: number }>> = Object.freeze({
  'login.ip': { limit: 50, windowSec: 900 },
  'forgot.email': { limit: 3, windowSec: 3600 },
  'register.ip': { limit: 10, windowSec: 3600 },
  'token.ip': { limit: 30, windowSec: 900 },
});
export type ThrottleResult = { allowed: true } | { allowed: false; retryAfterSec: number };
/** Lần thứ `count` trong cửa sổ (đã gồm lần này) có vượt không. */
export function throttleDecision(kind: string, count: number, nowSec: number): ThrottleResult {
  const t = (THROTTLES as Record<string, { limit: number; windowSec: number } | undefined>)[kind];
  if (!t) throw new Error('bộ hãm lạ: ' + kind);
  if (count <= t.limit) return { allowed: true };
  return { allowed: false, retryAfterSec: windowStart(nowSec, t.windowSec) + t.windowSec - nowSec };
}

/* ── 5. Kết quả đăng nhập (§10.1, §14.1) ── */

export interface LoginFacts {
  ipCount: number; accountLockedUntil: number | null; nowSec: number; userExists: boolean; passwordOk: boolean;
  isActive: boolean; signupPending?: boolean; mustChangePassword?: boolean; failuresBefore: number;
  // [2026-12-05 05:30 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — ngưỡng tạm khoá của đơn vị (bizcity.auth.lockout_threshold 3…5); không có ⇒ 5 của chuẩn
  threshold?: number;
}
export type AuthReason = 'AUTH_THROTTLED' | 'AUTH_TEMPORARILY_LOCKED' | 'AUTH_INVALID_CREDENTIALS' | 'AUTH_ACCOUNT_DISABLED';
export type LoginOutcome =
  | { http: 200; failuresAfter: number; mustChangePassword: boolean }
  | { http: 401 | 429; code: 'UNAUTHORIZED' | 'RATE_LIMITED'; reason: AuthReason; failuresAfter: number; retryAfterSec?: number; lockSeconds?: number };

/** Thứ tự: bộ hãm IP → đang tạm khoá → sai (đếm, có thể khoá ngay) → khoá / chờ duyệt (chỉ khi đúng mật khẩu) → đạt. Email không có đi nhánh "sai". */
export function loginOutcome(a: LoginFacts): LoginOutcome {
  const ip = throttleDecision('login.ip', a.ipCount, a.nowSec);
  if (!ip.allowed) return { http: 429, code: 'RATE_LIMITED', reason: 'AUTH_THROTTLED', retryAfterSec: ip.retryAfterSec, failuresAfter: a.failuresBefore };
  if (a.accountLockedUntil != null && a.accountLockedUntil > a.nowSec) {
    return { http: 429, code: 'RATE_LIMITED', reason: 'AUTH_TEMPORARILY_LOCKED', retryAfterSec: a.accountLockedUntil - a.nowSec, failuresAfter: a.failuresBefore };
  }
  if (!a.userExists || !a.passwordOk) {
    const failuresAfter = a.failuresBefore + 1;
    const lock = lockoutSeconds(failuresAfter, { threshold: a.threshold });
    if (lock) return { http: 429, code: 'RATE_LIMITED', reason: 'AUTH_TEMPORARILY_LOCKED', retryAfterSec: lock, failuresAfter, lockSeconds: lock };
    return { http: 401, code: 'UNAUTHORIZED', reason: 'AUTH_INVALID_CREDENTIALS', failuresAfter };
  }
  if (!a.isActive) return { http: 401, code: 'UNAUTHORIZED', reason: 'AUTH_ACCOUNT_DISABLED', failuresAfter: a.failuresBefore };
  return { http: 200, failuresAfter: 0, mustChangePassword: !!a.mustChangePassword };
}

/* ── 6. Vé làm mới (§11) ── */

export const refreshExpiresAt = (familyStartSec: number, nowSec: number): number =>
  Math.min(familyStartSec + AUTH_POLICY.refreshAbsoluteSeconds, nowSec + AUTH_POLICY.refreshIdleSeconds);

export type RevokedReason = 'rotated' | 'logout' | 'logout_all' | 'refresh_reused' | 'expired' | 'user_state' | 'admin' | 'password_changed';
export interface RefreshRow { revokedReason: string | null; expiresAt: number; familyStart: number; userActive: boolean; sessionVersionOk: boolean }
export type RefreshDecision =
  | { outcome: 'rotate'; newExpiresAt: number }
  | { outcome: 'revoke_family'; reason: 'AUTH_REFRESH_REUSED' }
  | { outcome: 'reject'; reason: 'AUTH_SESSION_REVOKED'; revoke?: 'expired' | 'user_state' };

export function refreshDecision(row: RefreshRow | null, nowSec: number): RefreshDecision {
  if (!row) return { outcome: 'reject', reason: 'AUTH_SESSION_REVOKED' };
  if (row.revokedReason === 'rotated') return { outcome: 'revoke_family', reason: 'AUTH_REFRESH_REUSED' };
  if (row.revokedReason) return { outcome: 'reject', reason: 'AUTH_SESSION_REVOKED' };
  if (row.expiresAt <= nowSec) return { outcome: 'reject', reason: 'AUTH_SESSION_REVOKED', revoke: 'expired' };
  if (!row.userActive || !row.sessionVersionOk) return { outcome: 'reject', reason: 'AUTH_SESSION_REVOKED', revoke: 'user_state' };
  return { outcome: 'rotate', newExpiresAt: refreshExpiresAt(row.familyStart, nowSec) };
}

/* ── 7. Mã một lần (§12) ── */

export type OneTimeKind = 'invite' | 'password_reset' | 'signup_verify';
export interface OneTimeRow { kind: string; expiresAt: number; usedAt: number | null; revokedAt: number | null }
export function oneTimeTokenDecision(row: OneTimeRow | null, expectKind: OneTimeKind, nowSec: number): { ok: true } | { ok: false; reason: 'AUTH_TOKEN_INVALID' } {
  if (!row || row.kind !== expectKind || row.usedAt != null || row.revokedAt != null || row.expiresAt <= nowSec) return { ok: false, reason: 'AUTH_TOKEN_INVALID' };
  return { ok: true };
}
export const oneTimeTokenExpiresAt = (kind: OneTimeKind, nowSec: number): number => nowSec + AUTH_POLICY.tokenTtlSeconds[kind];

/* ── 8. Trạng thái suy ra (§15.1) ── */

export type UserStatus = 'active' | 'invited' | 'must_change_password' | 'temporarily_locked' | 'locked' | 'pending_approval';
export interface UserStatusFacts {
  is_active: boolean; password_set_at: number | null; invited_at?: number | null; must_change_password: boolean; locked_until: number | null; signup_pending: boolean;
}
export function userStatus(u: UserStatusFacts, nowSec: number): UserStatus {
  if (!u.is_active && u.signup_pending) return 'pending_approval';
  if (!u.is_active) return 'locked';
  if (u.password_set_at == null) return 'invited';
  if (u.locked_until != null && u.locked_until > nowSec) return 'temporarily_locked';
  if (u.must_change_password) return 'must_change_password';
  return 'active';
}

/* ── 9. Xác thực lại (§14.4) ── */

export const stepUpValid = (confirmedAtSec: number | null | undefined, nowSec: number): boolean =>
  confirmedAtSec != null && nowSec - confirmedAtSec >= 0 && nowSec - confirmedAtSec <= AUTH_POLICY.stepUpSeconds;

/** Giây Unix của một thời điểm (số nguyên, cắt phần nghìn giây — không làm tròn tiền). */
export const unixSec = (d: Date | number = Date.now()): number => {
  const ms = typeof d === 'number' ? d : d.getTime();
  return (ms - (ms % 1000)) / 1000;
};
