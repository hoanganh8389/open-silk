// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 12:27 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B6 lát 1 (PHASE-003 · 50, chủ duyệt 2026-12-04): bộ action chuẩn core.auth.* của lõi —
//   đăng nhập, làm mới vé (xoay, dùng lại ⇒ thu hồi cả họ), đăng xuất (máy này / mọi máy), me, đổi mật khẩu. bizcity_users@1 1.2.0 §10–§15.
/**
 * PHIÊN CỦA CHÍNH NGƯỜI GỌI — `AUTH_ACTIONS` (bizcity_users@1 1.2.0 §10.1). App gắn: `mountActions(app, [...AUTH_ACTIONS])` và gỡ route tự làm cùng đường dẫn
 * (R-USER-33); lịch dọn: `registerJobs([...AUTH_JOBS])`. Lõi không tự mở đường. Không action nào mở cho trợ lý (expose.mcp false, ai 'deny' — R-USER-18).
 *
 *   core.auth.login            POST /api/v1/auth/login            công khai   {tenantCode?, email, password, refreshTransport?} → LoginResult
 *   core.auth.refresh          POST /api/v1/auth/refresh          công khai   {refreshToken?} hoặc cookie bizcity_rt → LoginResult
 *   core.auth.logout           POST /api/v1/auth/logout           đã đăng nhập {all?} → {revoked}
 *   core.auth.me               GET  /api/v1/auth/me               đã đăng nhập → MeResult
 *   core.auth.change-password  POST /api/v1/auth/change-password  đã đăng nhập {currentPassword, newPassword} → LoginResult
 *
 * Quyết định là hàm thuần có vector (core/security/auth-policy.ts): loginOutcome, refreshDecision, lockoutSeconds, checkPassword…
 * Đơn vị khi đăng nhập (Q-U-2): mã đơn vị nếu gửi; không thì bộ giải theo tên miền của app (registerAuthTenantResolver); không thì đơn vị DUY NHẤT
 * đang hoạt động của bản cài. Tìm thấy đơn vị ⇒ đặt ngữ cảnh RLS (set_config bizcity.tenant_id) rồi mới đọc users — không dùng vai bỏ RLS.
 * Không lộ tài khoản (R-USER-25): email không có vẫn chạy scrypt trên hash giả, được đếm và tạm khoá như email có (bộ đếm ở auth_throttle).
 * Ghi ở nhánh lỗi (bộ đếm sai, tạm khoá, thu hồi cả họ) đi bằng câu tự commit NGOÀI giao dịch của action — giao dịch action bị huỷ khi ném lỗi.
 * Vé truy cập: JWT 30 phút có `ssn` = user_sessions.id; checkSession kiểm phiên chưa thu hồi mỗi yêu cầu (không đệm). Vé làm mới: 32 byte base64url,
 * chỉ lưu băm; ở cookie `bizcity_rt` (HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth) khi gọi qua trình duyệt, ở thân JSON khi
 * `refreshTransport: 'body'` (app di động) hoặc khi gọi không qua HTTP.
 * Thời kỳ chuyển (§17): vé không ssn của đường cũ còn hợp lệ tới hết hạn (checkSession đi câu cũ, không chạm cột 0021).
 * Lát 2 (USERS-CORE-2): mã một lần — quên / đặt lại mật khẩu, nhận lời mời, tự đăng ký + xác nhận — ở auth-token-actions.ts, gộp vào AUTH_ACTIONS dưới đây;
 * `core.users.invite` ở USER_ACTIONS. Phần dùng chung (lỗi, đơn vị, bộ hãm, vé) ở auth-session.ts. Chưa làm: core.users.* còn lại / core.roles.* (lát 3).
 */
// [2026-12-05 03:05 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — phần dùng chung dời sang auth-session.ts (không đổi thuật toán); xuất lại tên công khai cũ
import { sql } from 'kysely';
import { z } from 'zod';
import { ERROR_CODES, type ErrorReason } from '@bizcity/contracts';
import { db, type Db } from '../db/client.js';
import { defineAction, requestHash, redactSecrets, type AnyActionDef } from './actions.js';
import { writeEvidence } from './audit.js';
import { Errors } from './errors.js';
import { defineSchedule } from './jobs.js';
import * as P from './security/auth-policy.js';
import { hashPassword, verifyPassword } from './security/password.js';
import { bumpSession } from './security/session-state.js';
import {
  authError, caller, clearRefreshCookie, dummy, enterTenant, issueSession, LoginResultSchema, REFRESH_COOKIE, resolveTenant, revokeSessions, safeIp,
  throttleHit, toSec, Transport, UserSummary, weakPassword,
} from './auth-session.js';
import { AUTH_TOKEN_ACTIONS, lockoutThresholdOf, USER_ACTIONS as USER_TOKEN_ACTIONS } from './auth-token-actions.js';

export { REFRESH_COOKIE, LoginResultSchema, registerAuthTenantResolver, type AuthTenantResolver, type LoginResult } from './auth-session.js';
export { registerMailer, type Mailer, type TransactionalMail } from './mailer.js';
export { registerAuthLinkBase } from './auth-token-actions.js';
// [2026-12-11 01:07 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 — phiên lõi cho đăng nhập qua hệ thống ngoài (app tự kiểm vé SSO)
export { issueExternalSession, type ExternalSessionInput } from './auth-external.js';
import { authStepUpAction } from './step-up.js';
import { USER_ADMIN_ACTIONS } from './users-admin-actions.js';
export { requireStepUp } from './step-up.js';

/** Bộ đếm sai mật khẩu của email KHÔNG có thật (đếm và khoá như email có — không lộ tài khoản). window_start = 0 (không cửa sổ). */
const accountBucket = (tenantKey: string, email: string): string => P.bucketHash('login.account', [tenantKey, email]);

/* ── core.auth.login ── */

/**
 * Action `core.auth.login` (POST /api/v1/auth/login): email + password sign-in with IP throttling and escalating account lockout; returns access and refresh tokens.
 * @bizcity-role GRD
 */
export const authLoginAction = defineAction({
  id: 'core.auth.login', title: 'Đăng nhập', tags: ['auth'],
  description: 'Đăng nhập bằng email + mật khẩu (bizcity_users@1 §10.1). Sai email hay sai mật khẩu trả cùng một câu; 5 lần sai liên tiếp ⇒ tạm khoá 15 phút, gấp đôi mỗi lần lặp (trần 24 giờ).',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'cửa trước đăng nhập: chưa có người gọi; bộ hãm IP + tạm khoá theo tài khoản (R-USER-25, R-USER-26)' },
  input: z.object({
    tenantCode: z.string().min(1).max(64).optional().describe('Mã đơn vị — chỉ cần khi bản cài có nhiều đơn vị và tên miền không gắn đơn vị'),
    email: z.string().min(1).max(254), password: z.string().max(1024), refreshTransport: Transport,
  }),
  output: LoginResultSchema,
  expose: { http: { method: 'POST', path: '/api/v1/auth/login' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'session' },
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    const now = P.unixSec();
    const ip = safeIp(ctx.http?.ip);
    const ipCount = ip ? await throttleHit('login.ip', [ip], now) : 0;
    const email = P.normEmail(input.email);
    const tenant = await resolveTenant(tx, input.tenantCode, ctx.http?.host);
    if (tenant) await enterTenant(tx, tenant.id);
    const user = tenant
      ? await tx.selectFrom('users')
        .select(['id', 'tenant_id', 'email', 'full_name', 'role', 'password_hash', 'is_active', 'session_version', 'password_set_at', 'must_change_password', 'signup_pending', 'failed_login_count', 'locked_until'])
        .where('tenant_id', '=', tenant.id).where(sql<string>`lower(btrim(email))`, '=', email).orderBy('id').executeTakeFirst()
      : undefined;
    const tenantKey = tenant?.id ?? `code:${input.tenantCode ?? ''}`;
    const bucket = accountBucket(tenantKey, email);
    let lockedUntil: number | null;
    let failuresBefore: number;
    if (user) {
      lockedUntil = toSec(user.locked_until);
      failuresBefore = Number(user.failed_login_count);
    } else {
      const b = await db.selectFrom('auth_throttle').select(['count', 'locked_until']).where('bucket_hash', '=', bucket).where('window_start', '=', '0').executeTakeFirst();
      lockedUntil = toSec(b?.locked_until);
      failuresBefore = Number(b?.count ?? 0);
    }
    const facts: P.LoginFacts = {
      ipCount, accountLockedUntil: lockedUntil, nowSec: now, userExists: !!user, passwordOk: false, isActive: !!user?.is_active,
      signupPending: !!user?.signup_pending, mustChangePassword: !!user?.must_change_password, failuresBefore,
      // [2026-12-05 05:30 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — ngưỡng tạm khoá theo cài đặt đơn vị (bizcity.auth.lockout_threshold); đơn vị không tìm thấy ⇒ mặc định chuẩn
      threshold: tenant ? await lockoutThresholdOf(tx, tenant.id) : undefined,
    };
    // Bộ hãm IP / đang tạm khoá quyết định trước mật khẩu (không kiểm mật khẩu, không đếm thêm).
    const pre = P.loginOutcome(facts);
    if (pre.http === 429 && pre.failuresAfter === failuresBefore) throw authError(pre.reason, { retryAfter: pre.retryAfterSec });
    // Luôn chạy scrypt (email không có / chưa đặt mật khẩu ⇒ hash giả): thời gian như nhau.
    const usable = !!user && user.password_set_at !== null;
    const match = await verifyPassword(input.password, usable ? user!.password_hash : await dummy());
    const out = P.loginOutcome({ ...facts, passwordOk: usable && match });
    if (out.http !== 200 && out.failuresAfter > failuresBefore) {
      // Sai: đếm NGUYÊN TỬ (câu tự commit — giao dịch action bị huỷ khi ném lỗi), rồi quyết lại theo số thật (hai lần sai song song không mất lần nào).
      let n: number;
      if (user) {
        const r = await db.updateTable('users').set({ failed_login_count: sql`failed_login_count + 1` }).where('id', '=', user.id).returning('failed_login_count').executeTakeFirstOrThrow();
        n = Number(r.failed_login_count);
      } else {
        n = Number((await sql<{ n: number }>`SELECT bizcity_auth_throttle_hit(${bucket}, 0) AS n`.execute(db)).rows[0]?.n ?? 0);
      }
      const fin = P.loginOutcome({ ...facts, passwordOk: false, failuresBefore: n - 1 });
      if (fin.http !== 200 && fin.lockSeconds) {
        const until = new Date((now + fin.lockSeconds) * 1000);
        if (user) await db.updateTable('users').set({ locked_until: until }).where('id', '=', user.id).execute();
        else await db.updateTable('auth_throttle').set({ locked_until: until }).where('bucket_hash', '=', bucket).where('window_start', '=', '0').execute();
      }
      if (fin.http !== 200) throw authError(fin.reason, fin.retryAfterSec ? { retryAfter: fin.retryAfterSec } : undefined);
    }
    if (out.http !== 200) throw authError(out.reason, out.retryAfterSec ? { retryAfter: out.retryAfterSec } : undefined);
    // Đạt: bộ đếm về 0, ghi lần đăng nhập, mở phiên.
    const u = user!;
    await tx.updateTable('users').set({ failed_login_count: 0, locked_until: null, last_login_at: new Date() }).where('id', '=', u.id).execute();
    const transport = input.refreshTransport ?? (ctx.http ? 'cookie' : 'body');
    const { result, sessionId } = await issueSession(tx, ctx, { ...u, id: String(u.id), tenant_id: String(u.tenant_id), session_version: Number(u.session_version) }, transport);
    // Bằng chứng (R-USER-35): runtime không ghi cho lời gọi công khai ⇒ ghi ở đây khi đã biết người; không email / mật khẩu / vé (R-USER-30).
    await writeEvidence(tx, {
      tenantId: String(u.tenant_id), actor: `user:${u.id}`, actorKind: 'user', action: 'core.auth.login', moduleId: 'core', objectType: 'session', objectId: sessionId,
      subject: `session:${sessionId}`, requestId: ctx.requestId, inputHash: `sha256:${requestHash(redactSecrets(input))}`, result: { ok: true },
      after: { session: sessionId, transport, mustChangePassword: result.mustChangePassword },
    });
    return result;
  },
});

/* ── core.auth.refresh ── */

/**
 * Action `core.auth.refresh`: rotate a refresh token for a new token pair; reuse of an already-rotated token revokes the whole session family (`AUTH_REFRESH_REUSED`).
 * @bizcity-role GRD
 */
export const authRefreshAction = defineAction({
  id: 'core.auth.refresh', title: 'Làm mới vé đăng nhập', tags: ['auth'],
  description: 'Đổi vé làm mới lấy vé mới (xoay, bizcity_users@1 §11). Vé đã xoay bị dùng lại ⇒ thu hồi cả họ phiên (AUTH_REFRESH_REUSED).',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'mang vé làm mới thay cho vé truy cập đã hết hạn (R-USER-20)' },
  input: z.object({ refreshToken: z.string().max(200).optional(), refreshTransport: Transport }),
  output: LoginResultSchema,
  expose: { http: { method: 'POST', path: '/api/v1/auth/refresh' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED],
  evidence: { objectType: 'session' },
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    const fromCookie = !input.refreshToken;
    const raw = input.refreshToken ?? ctx.http?.cookie(REFRESH_COOKIE);
    const fail = (reason: ErrorReason): never => { if (fromCookie) clearRefreshCookie(ctx); throw authError(reason); };
    if (!raw || !P.RAW_TOKEN.test(raw)) return fail('AUTH_SESSION_REVOKED');
    const now = P.unixSec();
    const row = await tx.selectFrom('user_sessions as s').innerJoin('users as u', 'u.id', 's.user_id')
      .select(['s.id', 's.tenant_id', 's.family_id', 's.family_started_at', 's.session_version as s_sv', 's.expires_at', 's.revoked_reason', 's.granted_perms', 's.family_expires_at',
        'u.id as user_id', 'u.email', 'u.full_name', 'u.role', 'u.is_active', 'u.session_version', 'u.must_change_password'])
      .where('s.refresh_hash', '=', P.tokenHash(raw)).executeTakeFirst();
    if (row) await enterTenant(tx, String(row.tenant_id));
    const d = P.refreshDecision(row ? {
      revokedReason: row.revoked_reason, expiresAt: toSec(row.expires_at)!, familyStart: toSec(row.family_started_at)!,
      userActive: row.is_active, sessionVersionOk: Number(row.s_sv) === Number(row.session_version),
    } : null, now);
    const reuse = async (): Promise<never> => {
      // Thu hồi cả họ + bằng chứng, commit riêng (lỗi ném ra huỷ giao dịch của action).
      await db.transaction().execute(async (t) => {
        await sql`SELECT set_config('bizcity.tenant_id', ${String(row!.tenant_id)}, true)`.execute(t);
        const n = await revokeSessions(t, { familyId: String(row!.family_id) }, 'refresh_reused');
        await writeEvidence(t, {
          tenantId: String(row!.tenant_id), actor: `user:${row!.user_id}`, actorKind: 'user', action: 'core.auth.refresh', moduleId: 'core', objectType: 'session-family',
          objectId: String(row!.family_id), requestId: ctx.requestId, result: { ok: false, code: ERROR_CODES.UNAUTHORIZED }, after: { reason: 'AUTH_REFRESH_REUSED', revoked: n },
        });
      });
      return fail('AUTH_REFRESH_REUSED');
    };
    if (d.outcome === 'revoke_family') return reuse();
    if (d.outcome === 'reject') {
      if (d.revoke && row) await revokeSessions(db, { id: String(row.id) }, d.revoke);
      return fail(d.reason);
    }
    // Xoay: chỉ một lời gọi thắng (UPDATE … WHERE revoked_at IS NULL); thua ⇒ vé vừa bị xoay ở lời gọi khác = dùng lại.
    const won = await tx.updateTable('user_sessions').set({ revoked_at: sql`now()`, revoked_reason: 'rotated', last_used_at: sql`now()` })
      .where('id', '=', String(row!.id)).where('revoked_at', 'is', null).returning('id').executeTakeFirst();
    if (!won) return reuse();
    const r = row!;
    const transport = input.refreshTransport ?? (fromCookie && ctx.http ? 'cookie' : 'body');
    const { result } = await issueSession(tx, ctx, {
      id: String(r.user_id), tenant_id: String(r.tenant_id), email: r.email, full_name: r.full_name, role: r.role, session_version: Number(r.session_version), must_change_password: r.must_change_password,
      granted_perms: r.granted_perms, // [2026-12-11 01:07 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 — quyền SSO đi theo cả họ phiên (0026)
    }, transport, { id: String(r.family_id), startedSec: toSec(r.family_started_at)!, endsSec: toSec(r.family_expires_at) ?? null }); // [2026-12-25 10:47 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — mốc của họ phiên đi theo khi xoay (0036)
    return result;
  },
});

/* ── core.auth.logout ── */

/**
 * Action `core.auth.logout`: revoke the current session server-side, or with `all: true` every session of the user plus a session-version bump.
 * @bizcity-role GRD
 */
export const authLogoutAction = defineAction({
  id: 'core.auth.logout', title: 'Đăng xuất', tags: ['auth'],
  description: 'Thu hồi phiên hiện tại ở máy chủ; all = true ⇒ mọi phiên của người này + tăng session_version (thay logout-others).',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  publicWrite: { reason: 'đã đăng nhập — kiểm trong handler (người dùng, không khoá API); route công khai để vé đã thu hồi vẫn xoá được cookie' },
  input: z.object({ all: z.boolean().optional() }),
  output: z.object({ revoked: z.number().int() }),
  expose: { http: { method: 'POST', path: '/api/v1/auth/logout' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED, ERROR_CODES.FORBIDDEN],
  evidence: { objectType: 'session', objectId: () => undefined },
  async handler(ctx, { all }) {
    clearRefreshCookie(ctx);
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    if (all) {
      const n = await revokeSessions(tx, { userId: me.userId }, 'logout_all');
      await bumpSession(tx, me.userId, ctx);
      return { revoked: n };
    }
    return { revoked: me.sessionId ? await revokeSessions(tx, { userId: me.userId, id: me.sessionId }, 'logout') : 0 };
  },
});

/* ── core.auth.me ── */

/**
 * Zod schema for the `core.auth.me` result: user summary, role, tenant, effective permissions, must-change-password flag and open session count.
 * @bizcity-role CTR GRD
 */
export const MeResultSchema = z.object({
  user: UserSummary, role: z.string(), tenant: z.object({ id: z.string(), code: z.string().optional(), name: z.string() }).strict(),
  permissions: z.array(z.string()), mustChangePassword: z.boolean(), sessions: z.number().int().min(0),
}).strict();
const PERMISSION_KEY = /^[a-z][a-z0-9-]*:[a-z0-9*][a-z0-9-]*$/;
/**
 * Action `core.auth.me` (GET /api/v1/auth/me): return the signed-in user, role, tenant, effective permissions and session info per `MeResultSchema`.
 * @bizcity-role GRD
 */
export const authMeAction = defineAction({
  id: 'core.auth.me', title: 'Tôi là ai', tags: ['auth'],
  description: 'Người đang đăng nhập: vai, đơn vị, quyền hiệu lực, cờ phải đổi mật khẩu, số phiên đang mở.',
  permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: MeResultSchema,
  expose: { http: { method: 'GET', path: '/api/v1/auth/me' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED],
  async handler(ctx) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const u = await tx.selectFrom('users').innerJoin('tenants', 'tenants.id', 'users.tenant_id')
      .select(['users.id', 'users.email', 'users.full_name', 'users.role', 'users.must_change_password', 'users.is_active', 'tenants.id as tid', 'tenants.code', 'tenants.name'])
      .where('users.id', '=', me.userId).executeTakeFirst();
    if (!u || !u.is_active) throw Errors.unauthorized();
    const s = await tx.selectFrom('user_sessions').select(sql<string>`count(*)`.as('n'))
      .where('user_id', '=', me.userId).where('revoked_at', 'is', null).where('expires_at', '>', new Date()).executeTakeFirst();
    return {
      user: { id: String(u.id), email: u.email, fullName: u.full_name, role: u.role }, role: me.role ?? u.role,
      tenant: { id: String(u.tid), code: u.code, name: u.name },
      permissions: [...me.permissions].filter((p) => PERMISSION_KEY.test(p)).sort(), mustChangePassword: u.must_change_password, sessions: Number(s?.n ?? 0),
    };
  },
});

/* ── core.auth.change-password ── */

/**
 * Action `core.auth.change-password`: verify the current password, apply the password policy, store the new one, revoke other sessions and issue fresh tokens for this device.
 * @bizcity-role GRD
 */
export const authChangePasswordAction = defineAction({
  id: 'core.auth.change-password', title: 'Đổi mật khẩu', tags: ['auth'],
  description: 'Kiểm mật khẩu cũ ⇒ chính sách mật khẩu ⇒ ghi mới, bỏ cờ phải đổi ⇒ thu hồi mọi phiên khác + session_version++ ⇒ cấp vé mới cho máy này.',
  permission: 'public', effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  publicWrite: { reason: 'đã đăng nhập — kiểm trong handler (người dùng, không khoá API); mở cả khi đang phải đổi mật khẩu (R-USER-22)' },
  input: z.object({ currentPassword: z.string().max(1024), newPassword: z.string().max(4096), refreshTransport: Transport }),
  output: LoginResultSchema,
  expose: { http: { method: 'POST', path: '/api/v1/auth/change-password' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.UNAUTHORIZED, ERROR_CODES.VALIDATION, ERROR_CODES.FORBIDDEN],
  evidence: { objectType: 'user', objectId: (_i, o) => o.user.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const u = await tx.selectFrom('users').innerJoin('tenants', 'tenants.id', 'users.tenant_id')
      .select(['users.id', 'users.tenant_id', 'users.email', 'users.full_name', 'users.role', 'users.password_hash', 'users.password_set_at', 'users.is_active', 'tenants.name as tenant_name'])
      .where('users.id', '=', me.userId).executeTakeFirst();
    if (!u || !u.is_active) throw Errors.unauthorized();
    const ok = await verifyPassword(input.currentPassword, u.password_set_at !== null ? u.password_hash : await dummy());
    if (!ok || u.password_set_at === null) throw authError('AUTH_INVALID_CREDENTIALS');
    const rule = P.checkPassword(input.newPassword, { email: u.email, tenantName: u.tenant_name });
    if (rule) throw weakPassword(rule);
    await tx.updateTable('users').set({ password_hash: await hashPassword(input.newPassword), password_set_at: new Date(), must_change_password: false, failed_login_count: 0, locked_until: null })
      .where('id', '=', me.userId).execute();
    const sv = await bumpSession(tx, me.userId, ctx);
    await revokeSessions(tx, { userId: me.userId }, 'password_changed');
    const transport = input.refreshTransport ?? (ctx.http ? 'cookie' : 'body');
    const { result } = await issueSession(tx, ctx, { id: String(u.id), tenant_id: String(u.tenant_id), email: u.email, full_name: u.full_name, role: u.role, session_version: sv, must_change_password: false }, transport);
    return result;
  },
});

/* ── dọn định kỳ (§15.2) ── */

/**
 * Lịch dọn hằng ngày (4 giờ sáng): phiên hết hạn / thu hồi quá 30 ngày, mã một lần đã dùng / hết hạn / huỷ quá 30 ngày (theo đơn vị); bộ hãm không đổi quá 1 ngày, không còn khoá.
 * @bizcity-role GRD DAT
 */
export async function pruneAuth(tx: Db, tenantId: string): Promise<{ sessions: number; tokens: number; throttle: number }> {
  const cut = sql<Date>`now() - interval '30 days'`;
  const s = await tx.deleteFrom('user_sessions').where('tenant_id', '=', tenantId)
    .where((e) => e.or([e('expires_at', '<', cut), e('revoked_at', '<', cut)])).executeTakeFirst();
  const t = await tx.deleteFrom('user_tokens').where('tenant_id', '=', tenantId)
    .where((e) => e.or([e('expires_at', '<', cut), e('used_at', '<', cut), e('revoked_at', '<', cut)])).executeTakeFirst();
  const h = await tx.deleteFrom('auth_throttle').where('updated_at', '<', sql<Date>`now() - interval '1 day'`)
    .where((e) => e.or([e('locked_until', 'is', null), e('locked_until', '<', sql<Date>`now()`)])).executeTakeFirst();
  return { sessions: Number(s.numDeletedRows ?? 0), tokens: Number(t.numDeletedRows ?? 0), throttle: Number(h.numDeletedRows ?? 0) };
}
/**
 * Daily 04:00 schedule `core.auth-cleanup` that calls `pruneAuth` to delete expired sessions, one-time tokens and stale throttle rows per tenant.
 * @bizcity-role RNT GRD
 */
export const authCleanupSchedule = defineSchedule({
  id: 'core.auth-cleanup', module: 'core', every: { dailyAt: 4 }, label: 'Dọn phiên đăng nhập, mã một lần, bộ hãm đã hết hạn',
  async handle(ctx) { await pruneAuth(ctx.tx, ctx.tenantId); },
});

// [2026-12-05 03:05 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — AUTH_ACTIONS đủ §10.1 (thêm quên / đặt lại, lời mời, đăng ký + xác nhận); USER_ACTIONS mở đầu bằng core.users.invite
/**
 * Bộ action chuẩn `core.auth.*` (bizcity_users@1 1.2.0 §10.1): phiên của chính người gọi + mã một lần.
 * @bizcity-role GRD RNT
 */
export const AUTH_ACTIONS: readonly AnyActionDef[] = [authLoginAction, authRefreshAction, authLogoutAction, authMeAction, authChangePasswordAction, ...AUTH_TOKEN_ACTIONS, authStepUpAction] as AnyActionDef[];
/**
 * Bộ action chuẩn `core.users.*` (§16.1) — lát 2: `core.users.invite`; phần còn lại ở lát 3.
 * @bizcity-role GRD RNT
 */
export const USER_ACTIONS: readonly AnyActionDef[] = [...USER_TOKEN_ACTIONS, ...USER_ADMIN_ACTIONS];
/**
 * Việc định kỳ của bộ đăng nhập (registerJobs).
 * @bizcity-role RNT GRD
 */
export const AUTH_JOBS = [authCleanupSchedule] as const;
