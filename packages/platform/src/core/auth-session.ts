// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 03:05 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — tách phần dùng chung của core.auth.* (lỗi chuẩn, đơn vị khi đăng nhập, bộ hãm, vé + cookie, thu hồi phiên)
//   khỏi auth-actions.ts để auth-token-actions.ts (mã một lần, lát 2) dùng lại mà không vòng import. Giữ nguyên thuật toán của lát 1 (dời, không sửa).
/**
 * Phần dùng chung của bộ đăng nhập lõi (bizcity_users@1 1.2.0 §10–§14). Không phải API công khai của gói: app dùng
 * `auth-actions.ts` (AUTH_ACTIONS, registerAuthTenantResolver, REFRESH_COOKIE, LoginResultSchema đều được xuất lại ở đó).
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { z } from 'zod';
import { ERROR_CODES, type ErrorReason } from '@bizcity/contracts';
import { db, type Db } from '../db/client.js';
import type { ActionContext } from './actions.js';
import type { AuthContext } from './auth.js';
import { AppError, Errors } from './errors.js';
import { currentRequest } from './request-context.js';
import * as P from './security/auth-policy.js';
import { hashPassword } from './security/password.js';
import { ACCESS_TOKEN_SECONDS, signSession } from './security/tokens.js';

/* ── lỗi chuẩn (BIZCITY-ERRORS §4d): một câu cho mỗi lý do ── */

const AUTH_MESSAGES: Record<string, string> = {
  AUTH_INVALID_CREDENTIALS: 'Email hoặc mật khẩu không đúng',
  AUTH_ACCOUNT_DISABLED: 'Tài khoản đã bị khoá hoặc đang chờ duyệt — liên hệ quản trị đơn vị',
  AUTH_TEMPORARILY_LOCKED: 'Sai mật khẩu nhiều lần — tài khoản tạm khoá, thử lại sau',
  AUTH_THROTTLED: 'Thử quá nhiều lần — thử lại sau',
  AUTH_SESSION_REVOKED: 'Phiên đăng nhập đã hết hoặc bị thu hồi — đăng nhập lại',
  AUTH_REFRESH_REUSED: 'Vé đăng nhập đã bị dùng lại — mọi máy của phiên này đã bị đăng xuất, đăng nhập lại',
  // [2026-12-05 03:05 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — một câu cho mọi mã một lần hỏng (R-USER-23)
  AUTH_TOKEN_INVALID: 'Liên kết không còn dùng được (sai, hết hạn hoặc đã dùng) — xin một liên kết mới',
};
/**
 * Build an `AppError` for an auth failure reason: 429 `RATE_LIMITED` for lockout / throttling, otherwise 401 `UNAUTHORIZED`, with the reason in details.
 * @bizcity-role GRD
 */
export const authError = (reason: ErrorReason, extra?: Record<string, unknown>): AppError => {
  const rate = reason === 'AUTH_TEMPORARILY_LOCKED' || reason === 'AUTH_THROTTLED';
  return new AppError(rate ? ERROR_CODES.RATE_LIMITED : ERROR_CODES.UNAUTHORIZED, AUTH_MESSAGES[reason] ?? reason, rate ? 429 : 401, { reason, ...extra });
};
// [2026-12-05 03:05 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — câu "mật khẩu yếu" nhận ngưỡng độ dài của đơn vị (bizcity.auth.password_min_length, chỉ siết)
/**
 * Build a validation `AppError` (`AUTH_PASSWORD_WEAK`) explaining which password rule failed, using the tenant's minimum length.
 * @bizcity-role GRD
 */
export const weakPassword = (rule: P.PasswordRule, minLength: number = P.AUTH_POLICY.passwordMinLength): AppError =>
  Errors.validation(`Mật khẩu mới chưa đạt: ${rule === 'length_min' ? `cần ít nhất ${minLength} ký tự` : rule === 'length_max' ? `tối đa ${P.AUTH_POLICY.passwordMaxLength} ký tự` : rule === 'common' ? 'mật khẩu quá phổ biến' : 'không được trùng email / tên đơn vị'}`,
    { reason: 'AUTH_PASSWORD_WEAK', rule, minLength });

/* ── đơn vị khi đăng nhập (Q-U-2) ── */

/**
 * Bộ giải đơn vị theo tên miền của app (vd tên miền đã gắn một đơn vị): trả id đơn vị, hoặc null = không biết.
 * @bizcity-role CTR GRD
 */
export type AuthTenantResolver = (host: string | undefined) => Promise<string | null>;
let tenantResolver: AuthTenantResolver | null = null;
/**
 * App đăng ký bộ giải đơn vị theo tên miền (khi đó ô mã đơn vị ẩn ở màn đăng nhập).
 * @bizcity-role GRD RNT
 */
export function registerAuthTenantResolver(fn: AuthTenantResolver | null): void { tenantResolver = fn; }

/**
 * Minimal tenant row (`id`, `code`, `name`) returned by `resolveTenant`.
 * @bizcity-role CTR DAT
 */
export interface TenantRow { id: string; code: string; name: string }
/**
 * Find the active tenant for login by code, else by the registered host resolver, else the only active tenant; return `null` when ambiguous or not found.
 * @bizcity-role GRD DAT
 */
export async function resolveTenant(tx: Db, code: string | undefined, host: string | undefined): Promise<TenantRow | null> {
  const q = tx.selectFrom('tenants').select(['id', 'code', 'name']).where('is_active', '=', true);
  if (code) return (await q.where('code', '=', code).executeTakeFirst()) ?? null;
  const byHost = tenantResolver ? await tenantResolver(host) : null;
  if (byHost) return (await q.where('id', '=', byHost).executeTakeFirst()) ?? null;
  const two = await q.orderBy('id').limit(2).execute();
  return two.length === 1 ? two[0]! : null;
}

/**
 * Đặt ngữ cảnh RLS đơn vị cho giao dịch của action VÀ cho các kết nối mượn sau (câu tự commit ở nhánh lỗi).
 * @bizcity-role GRD DAT
 */
export async function enterTenant(tx: Db, tenantId: string): Promise<void> {
  await sql`SELECT set_config('bizcity.tenant_id', ${tenantId}, true)`.execute(tx);
  const rc = currentRequest();
  if (rc) rc.tenantId = tenantId;
}

/* ── bộ hãm dùng chung (auth_throttle, R-USER-26) ── */

/**
 * Đếm một lần vào bộ hãm `kind` (câu tự commit, nguyên tử giữa nhiều bản API); trả số lần trong cửa sổ, đã gồm lần này.
 * @bizcity-role GRD DAT
 */
export async function throttleHit(kind: P.ThrottleKind, parts: string[], nowSec: number): Promise<number> {
  const w = P.windowStart(nowSec, P.THROTTLES[kind].windowSec);
  const r = await sql<{ n: number }>`SELECT bizcity_auth_throttle_hit(${P.bucketHash(kind, parts)}, ${w}) AS n`.execute(db);
  return Number(r.rows[0]?.n ?? 0);
}
// [2026-12-05 03:05 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — đếm + quyết bộ hãm một lần (quên mật khẩu, đăng ký, cửa mang mã): vượt ⇒ 429 AUTH_THROTTLED + Retry-After
/**
 * Đếm vào bộ hãm `kind` rồi ném AUTH_THROTTLED (kèm retryAfter) khi vượt ngưỡng §14.2.
 * @bizcity-role GRD
 */
export async function enforceThrottle(kind: P.ThrottleKind, parts: string[], nowSec: number): Promise<void> {
  const d = P.throttleDecision(kind, await throttleHit(kind, parts, nowSec), nowSec);
  if (!d.allowed) throw authError('AUTH_THROTTLED', { retryAfter: d.retryAfterSec });
}

/**
 * Normalize an IP address, returning `undefined` when it is missing or unparseable instead of throwing.
 * @bizcity-role FND
 */
export const safeIp = (ip: string | undefined): string | undefined => { try { return ip ? P.normIp(ip) : undefined; } catch { return undefined; } }; // nuot-loi: IP lạ ⇒ không đếm theo IP
/**
 * Convert a `Date` or date string to Unix seconds; `null` / `undefined` yields `null`.
 * @bizcity-role FND
 */
export const toSec = (d: Date | string | null | undefined): number | null => (d == null ? null : P.unixSec(new Date(d)));
/**
 * Convert Unix seconds to an ISO-8601 UTC string.
 * @bizcity-role FND
 */
export const iso = (sec: number): string => new Date(sec * 1000).toISOString();

/* ── hash giả cho email không có (R-USER-25: cùng đường scrypt) ── */
let dummyHash: Promise<string> | null = null;
/**
 * Return a cached scrypt hash of a random token, used to verify against for unknown emails so login timing does not reveal whether an account exists.
 * @bizcity-role GRD
 */
export const dummy = (): Promise<string> => (dummyHash ??= hashPassword(P.newRawToken()));
void dummy(); // dựng sẵn lúc nạp: lần đăng nhập đầu với email lạ không chậm hơn email có

/* ── vé + cookie ── */

/**
 * Tên cookie vé làm mới (Path=/api/v1/auth).
 * @bizcity-role GRD
 */
export const REFRESH_COOKIE = 'bizcity_rt';
const COOKIE_TAIL = 'Path=/api/v1/auth; HttpOnly; Secure; SameSite=Strict';
// [2026-12-11 01:07 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 — chỉ cần ctx.http: issueExternalSession gọi từ route của app (không phải action)
function setRefreshCookie(ctx: Pick<ActionContext, 'http'>, raw: string, maxAgeSec: number): void {
  ctx.http?.setHeader('set-cookie', `${REFRESH_COOKIE}=${raw}; Max-Age=${maxAgeSec}; ${COOKIE_TAIL}`);
}
/**
 * Expire the refresh-token cookie on the HTTP response (no-op when the call has no HTTP layer).
 * @bizcity-role GRD
 */
export function clearRefreshCookie(ctx: ActionContext): void {
  ctx.http?.setHeader('set-cookie', `${REFRESH_COOKIE}=; Max-Age=0; ${COOKIE_TAIL}`);
}

// Khuôn ra khớp schema/users/auth.schema.json (LoginResult, MeResult, UserSummary — additionalProperties false); test chạy vector users-auth.vectors.json.
const JWT = z.string().regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/).max(8192);
const TIME = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/);
/**
 * Strict zod schema of the user summary in auth responses: `id`, `email`, `fullName`, `role`.
 * @bizcity-role CTR GRD
 */
export const UserSummary = z.object({ id: z.string(), email: z.string(), fullName: z.string(), role: z.string() }).strict();
/**
 * Strict zod schema of a login result: access token, expiry, optional refresh token and expiry, user summary and `mustChangePassword` flag.
 * @bizcity-role CTR GRD
 */
export const LoginResultSchema = z.object({
  accessToken: JWT, expiresAt: TIME, refreshToken: z.string().regex(P.RAW_TOKEN).optional(), refreshExpiresAt: TIME.optional(),
  user: UserSummary, mustChangePassword: z.boolean(),
}).strict();
/**
 * Login / refresh response type inferred from `LoginResultSchema`.
 * @bizcity-role CTR GRD
 */
export type LoginResult = z.infer<typeof LoginResultSchema>;
/**
 * Optional zod enum choosing where the refresh token is delivered: HttpOnly `'cookie'` or JSON `'body'`.
 * @bizcity-role CTR GRD
 */
export const Transport = z.enum(['cookie', 'body']).optional().describe('Vé làm mới ở cookie HttpOnly (trình duyệt cùng gốc, mặc định khi gọi qua HTTP) hay ở thân JSON (app di động)');

// [2026-12-11 01:07 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 — granted_perms: quyền do hệ thống ngoài cấp (0026); có ⇒ lưu ở phiên + ký vào vé (claim perms)
/**
 * User row fields needed to issue a session: ids, email, name, role, session version, password-change flag and optional SSO-granted permissions.
 * @bizcity-role CTR GRD
 */
export interface SessionUser {
  id: string; tenant_id: string; email: string; full_name: string; role: string; session_version: number; must_change_password: boolean;
  /** Phiên SSO: quyền cố định cho cả họ phiên (NULL / bỏ trống = theo vai trò). */
  granted_perms?: string[] | null;
}

// [2026-12-11 06:09 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 / T09 — tách dấu vết máy khách + claim vé khỏi issueSession (độ phức tạp 16 → dưới ngưỡng 12)
/** Dấu vết máy khách của phiên: user-agent (≤ 200 ký tự) và tiền tố IP; không có lớp HTTP ⇒ null. */
function clientOf(ctx: Pick<ActionContext, 'http'>): { ua: string | null; ipp: string | null } {
  const h = ctx.http;
  if (!h) return { ua: null, ipp: null };
  return { ua: h.userAgent === undefined ? null : h.userAgent.slice(0, 200), ipp: h.ip ? (P.ipPrefix(h.ip) ?? null) : null };
}

/** Claim của vé truy cập 1.2.0 (ssn); phiên SSO thêm `perms` đã lưu ở phiên. */
function accessClaims(u: SessionUser, sessionId: string, perms: string[] | null) {
  return { sub: u.id, tid: u.tenant_id, role: u.role, name: u.full_name, sv: u.session_version, ssn: sessionId, ...(perms ? { perms } : {}) };
}

/**
 * Tạo một dòng user_sessions + vé truy cập (ssn) + vé làm mới. `family` có ⇒ dòng xoay (cùng họ, cùng đầu họ).
 * @bizcity-role GRD DAT
 */
// [2026-12-25 10:47 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — family.endsSec / opts.familyEndsSec: mốc hết hạn của cả họ phiên do app đặt (0036), chép sang dòng xoay; vé làm mới và vé truy cập không vượt mốc
export async function issueSession(tx: Db, ctx: Pick<ActionContext, 'http'>, u: SessionUser, transport: 'cookie' | 'body', family?: { id: string; startedSec: number; endsSec?: number | null }, opts?: { familyEndsSec?: number | null }): Promise<{ result: LoginResult; sessionId: string }> {
  const perms = u.granted_perms ?? null;
  const now = P.unixSec();
  const raw = P.newRawToken();
  const famStart = family?.startedSec ?? now;
  const famEnd = family ? family.endsSec ?? null : opts?.familyEndsSec ?? null;
  const exp = P.refreshExpiresAt(famStart, now, famEnd);
  const accessExp = Math.min(now + ACCESS_TOKEN_SECONDS, exp);
  const { ua, ipp } = clientOf(ctx);
  const row = await tx.insertInto('user_sessions').values({
    tenant_id: u.tenant_id, user_id: u.id, refresh_hash: P.tokenHash(raw), family_id: family?.id ?? randomUUID(), family_started_at: new Date(famStart * 1000),
    session_version: u.session_version, expires_at: new Date(exp * 1000), user_agent: ua, ip_prefix: ipp, granted_perms: perms,
    family_expires_at: famEnd === null ? null : new Date(famEnd * 1000),
  }).returning('id').executeTakeFirstOrThrow();
  const sessionId = String(row.id);
  const accessToken = await signSession(accessClaims(u, sessionId, perms), accessExp < now + ACCESS_TOKEN_SECONDS ? { expiresAtSec: accessExp } : undefined);
  const useCookie = transport === 'cookie' && !!ctx.http;
  if (useCookie) setRefreshCookie(ctx, raw, exp - now);
  return {
    sessionId,
    result: {
      accessToken, expiresAt: iso(accessExp), ...(useCookie ? {} : { refreshToken: raw }), refreshExpiresAt: iso(exp),
      user: { id: u.id, email: u.email, fullName: u.full_name, role: u.role }, mustChangePassword: u.must_change_password,
    },
  };
}

/**
 * Người gọi đã đăng nhập bằng tài khoản người dùng (khoá API ⇒ FORBIDDEN AUTHZ_USER_ONLY — R-USER-18).
 * @bizcity-role GRD
 */
export function caller(ctx: ActionContext): AuthContext & { userId: string } {
  const a = ctx.legacyAuth; // không đăng nhập ⇒ UNAUTHORIZED
  if (a.kind !== 'user' || !a.actor.startsWith('user:')) throw new AppError(ERROR_CODES.FORBIDDEN, 'Chỉ dùng cho người dùng đăng nhập, không dùng bằng khoá API', 403, { reason: 'AUTHZ_USER_ONLY' });
  return { ...a, userId: a.actor.slice('user:'.length) };
}

/**
 * Thu hồi các phiên còn sống (câu theo điều kiện), trả số dòng.
 * @bizcity-role GRD DAT
 */
export async function revokeSessions(conn: Db, where: { userId?: string; id?: string; familyId?: string }, reason: P.RevokedReason): Promise<number> {
  let q = conn.updateTable('user_sessions').set({ revoked_at: sql`now()`, revoked_reason: reason }).where('revoked_at', 'is', null);
  if (where.userId) q = q.where('user_id', '=', where.userId);
  if (where.id) q = q.where('id', '=', where.id);
  if (where.familyId) q = q.where('family_id', '=', where.familyId);
  const r = await q.executeTakeFirst();
  return Number(r.numUpdatedRows ?? 0);
}
