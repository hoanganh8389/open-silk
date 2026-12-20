// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 05:32 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — B7 lát 3b (PHASE-003 · 50, chủ duyệt 2026-12-04): phần còn lại của core.users.* theo bizcity_users@1 1.2.0 §16.1, §16.3, §16.4:
//   danh sách / hồ sơ / quyền hiệu lực, gửi lại / thu hồi lời mời, tạo với mật khẩu tạm, sửa (họ tên, vai chính), khoá / mở khoá (+ hook user.beforeDeactivate),
//   gỡ tạm khoá, đặt lại mật khẩu (email / tạm), thu hồi phiên.
/**
 * QUẢN TRỊ NGƯỜI DÙNG — gộp vào `USER_ACTIONS` ở auth-actions.ts (app mount như lát 1–2; lõi không tự mở đường, R-USER-33). Không action nào mở cho trợ lý
 * (expose.mcp false, ai 'deny' — R-USER-18); khoá API không gọi được action ghi (AUTHZ_USER_ONLY).
 *
 *   core.users.list                  GET  /api/v1/users                                bizcity_list@1 (lọc / sắp / con trỏ / xuất csv·json), trạng thái suy ra, không bí mật
 *   core.users.get                   GET  /api/v1/users/:id                            hồ sơ + lần gán còn hiệu lực + phiên đang mở (SessionInfo)
 *   core.users.effective-permissions GET  /api/v1/users/:id/effective-permissions      quyền hiệu lực + nguồn (vai chính / vai phụ / vai đơn vị / cho / cấm)
 *   core.users.invite.resend         POST /api/v1/users/:id/invite/resend              mã mới huỷ mã cũ, gửi lại thư mời
 *   core.users.invite.revoke         POST /api/v1/users/:id/invite/revoke              is_active = false (giữ dòng), huỷ mã mời
 *   core.users.create                POST /api/v1/users                                tạo ngay + MẬT KHẨU TẠM do lõi sinh (trả một lần, phải đổi); xác thực lại
 *   core.users.update                PATCH /api/v1/users/:id                           họ tên; vai chính (đổi ⇒ session_version++ + thu hồi mọi phiên — R-USER-21)
 *   core.users.lock / .unlock        POST /api/v1/users/:id/lock | unlock              hỏi hook user.beforeDeactivate; lý do bắt buộc; khoá ⇒ thu hồi phiên; unlock duyệt luôn người xin vào
 *   core.users.clear-lockout         POST /api/v1/users/:id/clear-lockout              gỡ tạm khoá do sai mật khẩu
 *   core.users.reset-password        POST /api/v1/users/:id/reset-password             mode 'email' (mã 30 phút, như quên mật khẩu) | 'temporary' (hiện một lần + phải đổi); xác thực lại
 *   core.users.sessions.revoke       POST /api/v1/users/:id/sessions/revoke            một phiên (sessionId) hoặc tất cả
 *
 * Quyền gác: `users:write` cho cả đọc (thời kỳ chuyển §16.5 — users:read / roles:* chưa vào PERMISSIONS, lane R sở hữu KETOAN_PERMISSIONS; cùng cách với core.roles.*).
 * Luật máy chủ R-USER-34 gom ở đây: không tự khoá / đổi vai / đặt lại mật khẩu / thu hồi phiên của chính mình (AUTHZ_SELF_ASSIGN) · không cấp vai có quyền mình
 * không có, không đụng người giữ quyền mình không có (AUTHZ_ROLE_EXCEEDS_GRANTOR) · còn ≥ 1 quản trị hoạt động (AUTHZ_LAST_OWNER) · vai phải có trong sổ · email trùng ⇒ USER_EMAIL_TAKEN.
 * Việc rủi ro cao (khoá, đặt lại mật khẩu, tạo với mật khẩu tạm) đòi xác thực lại (R-USER-29, step-up.ts): `confirmPassword` trong lời gọi hoặc core.auth.step-up trước đó.
 * Mật khẩu (xác nhận, tạm) là đầu vào / đầu ra bí mật: che khỏi bằng chứng và bản phản hồi lưu cho gửi lặp (R-USER-30).
 */
import { randomInt } from 'node:crypto';
import { sql } from 'kysely';
import { z } from 'zod';
import { ERROR_CODES } from '@bizcity/contracts';
import type { Db } from '../db/client.js';
import { defineAction, type ActionContext, type AnyActionDef } from './actions.js';
import { effectivePermissionsWithTenantRoles, impliersOf, rolePermissions, type Permission } from './auth.js';
import { caller, iso, revokeSessions, toSec } from './auth-session.js';
import { buildMail, emailChannelMissing, emailTaken, inviteTtlSec, issueToken, minLengthOf, roleLabel } from './auth-token-actions.js';
import { matchPattern } from './authz/engine.js';
import { AppError, Errors } from './errors.js';
import { deactivationBlocks } from './hooks.js';
import { defineListAction, type ListRow } from './list.js';
import { currentMailer } from './mailer.js';
import { ADMIN_ROLES, isKnownRole, ROLE_KEY_RE } from './roles.js';
import { assertApprovalCap } from './security/approval-cap.js';
import * as P from './security/auth-policy.js';
import { assignmentInWindow } from './security/assignment-window.js';
import { hashPassword } from './security/password.js';
import { extraAuthz } from './security/role-assignments.js';
import { bumpSession, forgetSession } from './security/session-state.js';
import { requireStepUp } from './step-up.js';

/* ── khuôn chung ── */

const IdParam = z.string().regex(/^\d{1,18}$/, 'id người dùng là số');
const ConfirmPassword = z.string().max(1024).optional().describe('Mật khẩu của chính bạn — chỉ cần khi phiên chưa xác thực lại trong 10 phút (hoặc gọi core.auth.step-up trước)');
const Reason = z.string().trim().min(3).max(200);
const STATUSES = ['active', 'invited', 'must_change_password', 'temporarily_locked', 'locked', 'pending_approval'] as const;
const Status = z.enum(STATUSES);
const TIME = z.string();
const Meta = { permission: 'users:write' as const, tags: ['users'] };
const NO_AI = { mcp: false, ai: 'deny' } as const;

const forbid = (reason: string, message: string, extra?: Record<string, unknown>): AppError => new AppError(ERROR_CODES.FORBIDDEN, message, 403, { reason, ...extra });

interface UserRow {
  id: string; tenant_id: string; email: string; full_name: string; role: string; is_active: boolean; password_set_at: Date | string | null; must_change_password: boolean;
  locked_until: Date | string | null; signup_pending: boolean; invited_at: Date | string | null; last_login_at: Date | string | null; created_at: Date | string;
}
const COLS = ['id', 'tenant_id', 'email', 'full_name', 'role', 'is_active', 'password_set_at', 'must_change_password', 'locked_until', 'signup_pending', 'invited_at', 'last_login_at', 'created_at'] as const;

/** Người dùng của đơn vị (RLS + điều kiện tenant_id): không có ⇒ 404 — người của đơn vị khác không lộ. */
async function loadUser(tx: Db, tenantId: string, id: string): Promise<UserRow> {
  const u = await tx.selectFrom('users').select([...COLS]).where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
  if (!u) throw Errors.notFound('người dùng');
  return { ...u, id: String(u.id), tenant_id: String(u.tenant_id) } as UserRow;
}
const statusOf = (u: UserRow): P.UserStatus => P.userStatus({
  is_active: u.is_active, password_set_at: toSec(u.password_set_at), must_change_password: u.must_change_password, locked_until: toSec(u.locked_until), signup_pending: u.signup_pending,
}, P.unixSec());
const timeOrNull = (d: Date | string | null | undefined): string | null => { const s = toSec(d); return s == null ? null : iso(s); };

const UserView = z.object({
  id: z.string(), email: z.string(), fullName: z.string(), role: z.string(), status: Status, isActive: z.boolean(),
  lastLoginAt: TIME.nullable(), createdAt: TIME, invitedAt: TIME.nullable(),
}).strict();
const viewOf = (u: UserRow): z.infer<typeof UserView> => ({
  id: u.id, email: u.email, fullName: u.full_name, role: u.role, status: statusOf(u), isActive: u.is_active,
  lastLoginAt: timeOrNull(u.last_login_at), createdAt: iso(toSec(u.created_at)!), invitedAt: timeOrNull(u.invited_at),
});
const UserOut = z.object({ user: UserView }).strict();

/* ── luật máy chủ R-USER-34 ── */

/** Không tự làm với chính mình (khoá, đổi vai, đặt lại mật khẩu, thu hồi phiên). */
function notSelf(me: { userId: string }, target: UserRow, what: string): void {
  if (me.userId === target.id) throw forbid('AUTHZ_SELF_ASSIGN', `Không tự ${what} của chính mình — nhờ một quản trị khác`);
}
/** Quyền hiệu lực của một người (vai chính ∪ vai phụ ∪ nền + Cho của vai đơn vị) − Cấm. */
async function permissionsOf(tx: Db, userId: string, role: string): Promise<Set<Permission>> {
  const extra = await extraAuthz(userId, tx);
  return effectivePermissionsWithTenantRoles([...new Set([role, ...extra.roles])], extra);
}
const missingOf = (ctx: ActionContext, perms: Iterable<string>): string[] => [...perms].filter((p) => !ctx.can(p as Permission));
/** Không đụng người đang giữ quyền mình không có. */
async function assertCanManage(ctx: ActionContext, tx: Db, target: UserRow): Promise<void> {
  const missing = missingOf(ctx, await permissionsOf(tx, target.id, target.role));
  if (missing.length) throw forbid('AUTHZ_ROLE_EXCEEDS_GRANTOR', `Người này giữ quyền bạn không có (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}) — không làm được`, { permissions: missing.slice(0, 20) });
}
/** Không cấp vai có quyền mình không có. */
function assertCanGrantRole(ctx: ActionContext, role: string): void {
  if (!isKnownRole(role)) throw Errors.validation(`Vai "${role}" không có trong sổ vai`, { field: 'role' });
  const missing = missingOf(ctx, rolePermissions(role));
  if (missing.length) throw forbid('AUTHZ_ROLE_EXCEEDS_GRANTOR', 'Không cấp được vai có quyền bạn không có', { permissions: missing.slice(0, 20) });
}
/** Người quản trị đang hoạt động của đơn vị: vai chính hoặc lần gán còn hiệu lực thuộc ADMIN_ROLES, đã có mật khẩu dùng được. */
async function activeAdminIds(tx: Db, tenantId: string): Promise<string[]> {
  const keys = [...ADMIN_ROLES];
  if (!keys.length) return [];
  const r = await sql<{ id: string }>`
    SELECT u.id::text AS id FROM users u
     WHERE u.tenant_id = ${tenantId}::bigint AND u.is_active AND u.password_set_at IS NOT NULL
       AND (u.role = ANY(${keys}::text[]) OR EXISTS (
         SELECT 1 FROM user_role_assignments a WHERE a.user_id = u.id AND a.revoked_at IS NULL AND a.scope_type = 'tenant' AND a.purpose = 'operate'
            AND a.role = ANY(${keys}::text[]) AND ${assignmentInWindow}))
     LIMIT 1000`.execute(tx);
  return r.rows.map((x) => x.id);
}
/** Việc này làm người quản trị cuối cùng của đơn vị mất quyền ⇒ CONFLICT + AUTHZ_LAST_OWNER. */
async function assertNotLastAdmin(tx: Db, tenantId: string, target: UserRow): Promise<void> {
  const ids = await activeAdminIds(tx, tenantId);
  if (ids.includes(target.id) && !ids.some((i) => i !== target.id)) {
    throw Errors.conflict('Đây là người quản trị cuối cùng của đơn vị — chỉ định quản trị khác trước', { reason: 'AUTHZ_LAST_OWNER' });
  }
}
const stateConflict = (message: string, u: UserRow): AppError => Errors.conflict(message, { status: statusOf(u) });

/* ── mật khẩu tạm (R-USER-24: qua checkPassword) ── */

const TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // bỏ i l o 0 1 (dễ nhầm khi đọc cho người khác)
/**
 * Mật khẩu tạm do lõi sinh: ngẫu nhiên mật mã, nhóm 5 ký tự cách bằng gạch, dài ≥ ngưỡng của đơn vị, qua checkPassword (không trùng danh sách phổ biến / email / tên đơn vị).
 * @bizcity-role GRD
 */
export function generateTemporaryPassword(ctx: { email: string; tenantName: string; minLength: number }): string {
  const n = Math.max(20, ctx.minLength);
  // [2026-12-05 05:59 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — vòng thử có trần (không treo khi chính sách không thể thoả): 50 lần là dư cho chuỗi ngẫu nhiên 100 bit
  for (let tries = 0; tries < 50; tries += 1) {
    let raw = '';
    for (let i = 0; i < n; i += 1) raw += TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)];
    const pw = raw.match(/.{1,5}/g)!.join('-');
    if (P.checkPassword(pw, { email: ctx.email, tenantName: ctx.tenantName, minLength: ctx.minLength }) === null) return pw;
  }
  throw new Error('Không sinh được mật khẩu tạm đạt chính sách mật khẩu của đơn vị');
}
async function tenantNameOf(tx: Db, tenantId: string): Promise<string> {
  return (await tx.selectFrom('tenants').select('name').where('id', '=', tenantId).executeTakeFirstOrThrow()).name;
}

/* ── lần gán vai và phiên (dùng cho list.decorate và get) ── */

// [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — hai truy vấn dùng điều kiện chung assignmentInWindow.
const AssignmentView = z.object({
  id: z.string(), kind: z.enum(['system', 'tenant']), role: z.string(), label: z.string(), scopeType: z.string(), scopeId: z.string().nullable(), purpose: z.string(),
  validFrom: z.string(), validTo: z.string().nullable(),
}).strict();
type Assignment = z.infer<typeof AssignmentView>;
async function loadAssignments(tx: Db, userIds: string[]): Promise<Map<string, Assignment[]>> {
  const out = new Map<string, Assignment[]>();
  if (!userIds.length) return out;
  const { rows } = await sql<{ id: string; user_id: string; role: string | null; code: string | null; label: string | null; scope_type: string; scope_id: string | null; purpose: string; valid_from: string; valid_to: string | null }>`
    SELECT a.id::text, a.user_id::text, a.role, r.code, r.label, a.scope_type, a.scope_id::text, a.purpose, a.valid_from::text, a.valid_to::text
      FROM user_role_assignments a LEFT JOIN tenant_roles r ON r.id = a.tenant_role_id AND r.tenant_id = a.tenant_id
     WHERE a.user_id = ANY(${userIds}::bigint[]) AND a.revoked_at IS NULL AND ${assignmentInWindow}
     ORDER BY a.id`.execute(tx);
  for (const r of rows) {
    const key = r.role ?? r.code ?? '';
    const a: Assignment = { id: r.id, kind: r.role ? 'system' : 'tenant', role: key, label: r.role ? roleLabel(r.role) : r.label ?? key, scopeType: r.scope_type, scopeId: r.scope_id, purpose: r.purpose, validFrom: r.valid_from, validTo: r.valid_to };
    out.set(r.user_id, [...(out.get(r.user_id) ?? []), a]);
  }
  return out;
}

const SessionInfo = z.object({
  id: z.string(), createdAt: TIME, lastUsedAt: TIME, expiresAt: TIME, current: z.boolean().optional(), userAgent: z.string().max(200).optional(), ipPrefix: z.string().optional(),
}).strict();
const IP_PREFIX = /^([0-9]{1,3}\.){3}\*$|^([0-9a-f]{4}:){4}:\/64$/;
async function loadSessions(tx: Db, userId: string, currentId?: string): Promise<z.infer<typeof SessionInfo>[]> {
  const rows = await tx.selectFrom('user_sessions').select(['id', 'created_at', 'last_used_at', 'expires_at', 'user_agent', 'ip_prefix'])
    .where('user_id', '=', userId).where('revoked_at', 'is', null).where('expires_at', '>', sql<Date>`now()`).orderBy('last_used_at', 'desc').limit(50).execute();
  return rows.map((s) => ({
    id: String(s.id), createdAt: iso(toSec(s.created_at)!), lastUsedAt: iso(toSec(s.last_used_at)!), expiresAt: iso(toSec(s.expires_at)!),
    ...(currentId && String(s.id) === currentId ? { current: true } : {}), ...(s.user_agent ? { userAgent: s.user_agent.slice(0, 200) } : {}),
    ...(s.ip_prefix && IP_PREFIX.test(s.ip_prefix) ? { ipPrefix: s.ip_prefix } : {}),
  }));
}

/* ── core.users.list (+ xuất) ── */

const STATUS_SQL = `CASE WHEN NOT is_active AND signup_pending THEN 'pending_approval' WHEN NOT is_active THEN 'locked' WHEN password_set_at IS NULL THEN 'invited'
  WHEN locked_until IS NOT NULL AND locked_until > now() THEN 'temporarily_locked' WHEN must_change_password THEN 'must_change_password' ELSE 'active' END`;
const usersList = defineListAction({
  id: 'core.users.list', label: 'Người dùng', permission: 'users:write', exportPermission: 'users:write', exportFormats: ['csv', 'json'],
  from: 'users', http: { path: '/api/v1/users' },
  columns: [
    { field: 'id', type: 'text', label: 'Mã', sql: 'id::text', ops: ['eq', 'in'] },
    { field: 'full_name', type: 'text', label: 'Họ tên', sql: 'full_name', search: true, sort: true },
    { field: 'email', type: 'text', label: 'Email', sql: 'email', search: true, sort: true },
    { field: 'role', type: 'enum', label: 'Vai chính', sql: 'role', ops: ['eq', 'in'], sort: true },
    { field: 'status', type: 'status', label: 'Trạng thái', sql: STATUS_SQL, ops: ['eq', 'in'] },
    { field: 'last_login_at', type: 'datetime', label: 'Đăng nhập gần nhất', sql: 'last_login_at', sort: true, ops: ['gte', 'lte', 'null'] },
    { field: 'created_at', type: 'datetime', label: 'Tạo lúc', sql: 'created_at', sort: true, ops: ['gte', 'lte'] },
    { field: 'sessions', type: 'number', label: 'Số phiên đang mở', sql: '(SELECT count(*) FROM user_sessions s WHERE s.user_id = users.id AND s.revoked_at IS NULL AND s.expires_at > now())' },
  ],
  defaultSort: [{ field: 'full_name', dir: 'asc' }],
  // Vai còn hiệu lực + phạm vi theo lô (một truy vấn / trang, không N+1) — chỉ thêm khoá `assignments`, không sửa cột đã khai.
  async decorate(tx: Db, _tenantId: string, rows: ListRow[]): Promise<void> {
    const by = await loadAssignments(tx, rows.map((r) => String(r.id)));
    for (const r of rows) r.assignments = by.get(String(r.id)) ?? [];
  },
});
// R-USER-18: mọi action ở bộ chuẩn không mở cho trợ lý — defineListAction mặc định mcp: true / ai: 'read', ép lại ở đây.
const closed = <T extends AnyActionDef>(d: T): T => ({ ...d, expose: { ...d.expose, ...NO_AI } });
/**
 * List action `core.users.list` (GET `/api/v1/users`, `users:write`), closed to AI and MCP.
 * @bizcity-role DAT GRD
 */
export const usersListAction = closed(usersList.list);
/**
 * Export action of the `core.users.list` list (CSV / JSON), closed to AI and MCP.
 * @bizcity-role DAT GRD
 */
export const usersExportAction = closed(usersList.export!);
/**
 * Background-export start action of the `core.users.list` list, closed to AI and MCP.
 * @bizcity-role DAT GRD
 */
export const usersExportStartAction = closed(usersList.exportStart!);

/* ── core.users.get ── */

const UserGet = z.object({ user: UserView, assignments: z.array(AssignmentView), sessions: z.array(SessionInfo) }).strict();
/**
 * Action `core.users.get`: a tenant user's profile, active role assignments and open sessions, never including password hashes, codes or tokens.
 * @bizcity-role GRD DAT
 */
export const usersGetAction = defineAction({
  id: 'core.users.get', title: 'Hồ sơ người dùng', description: 'Hồ sơ + lần gán vai còn hiệu lực + phiên đang mở của một người dùng trong đơn vị. Không có băm mật khẩu, mã, vé.', ...Meta,
  effect: 'read', idempotency: 'natural',
  input: z.object({ id: IdParam }), output: UserGet,
  expose: { http: { method: 'GET', path: '/api/v1/users/:id' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN],
  async handler(ctx, { id }) {
    const tx = ctx.data.tx as unknown as Db;
    const u = await loadUser(tx, ctx.tenant.id, id);
    const a = ctx.legacyAuth;
    return { user: viewOf(u), assignments: (await loadAssignments(tx, [u.id])).get(u.id) ?? [], sessions: await loadSessions(tx, u.id, a.actor === `user:${u.id}` ? a.sessionId : undefined) };
  },
});

/* ── core.users.effective-permissions ── */

const SourceKind = z.enum(['primary_role', 'extra_role', 'tenant_role', 'allow']);
const EffectivePermissions = z.object({
  userId: z.string(), role: z.string(),
  permissions: z.array(z.object({ permission: z.string(), granted: z.boolean(), sources: z.array(z.object({ kind: SourceKind, via: z.string() }).strict()), deniedBy: z.array(z.string()).optional() }).strict()),
}).strict();
/**
 * Action `core.users.effective-permissions`: a user's effective permissions with their sources (primary, extra, base roles, allow rules) and permissions removed by deny rules.
 * @bizcity-role GRD
 */
export const usersEffectivePermissionsAction = defineAction({
  id: 'core.users.effective-permissions', title: 'Quyền hiệu lực của người dùng', description: 'Quyền hiệu lực + nguồn (vai chính, vai phụ, vai nền của vai đơn vị, luật Cho) và các quyền bị luật Cấm gỡ (deniedBy).', ...Meta,
  effect: 'read', idempotency: 'natural',
  input: z.object({ id: IdParam }), output: EffectivePermissions,
  expose: { http: { method: 'GET', path: '/api/v1/users/:id/effective-permissions' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN],
  async handler(ctx, { id }) {
    const tx = ctx.data.tx as unknown as Db;
    const u = await loadUser(tx, ctx.tenant.id, id);
    const extra = await extraAuthz(u.id, tx);
    const src = new Map<string, { kind: z.infer<typeof SourceKind>; via: string }[]>();
    const add = (p: string, kind: z.infer<typeof SourceKind>, via: string): void => { src.set(p, [...(src.get(p) ?? []), { kind, via }]); };
    for (const p of rolePermissions(u.role)) add(p, 'primary_role', u.role);
    for (const r of extra.roles) for (const p of rolePermissions(r)) add(p, 'extra_role', r);
    for (const r of extra.baseRoles) for (const p of rolePermissions(r)) add(p, 'tenant_role', r);
    for (const p of extra.allow) add(p, 'allow', p);
    const final = effectivePermissionsWithTenantRoles([...new Set([u.role, ...extra.roles])], extra);
    const permissions = [...src.keys()].sort().map((p) => {
      const granted = final.has(p as Permission);
      const deniedBy = granted ? [] : extra.deny.filter((d) => matchPattern(d, p) || impliersOf(p).some((b) => matchPattern(d, b)));
      return { permission: p, granted, sources: src.get(p)!, ...(deniedBy.length ? { deniedBy } : {}) };
    });
    return { userId: u.id, role: u.role, permissions };
  },
});

/* ── core.users.invite.resend / .revoke ── */

const InviteResend = z.object({ user: UserView, inviteExpiresAt: TIME }).strict();
/**
 * Action `core.users.invite.resend`: resend an unaccepted invitation with a new code that replaces the old one and a fresh expiry.
 * @bizcity-role GRD DAT
 */
export const usersInviteResendAction = defineAction({
  id: 'core.users.invite.resend', title: 'Gửi lại lời mời', description: 'Gửi lại thư mời cho người chưa nhận lời mời: mã mới huỷ mã cũ, hạn tính lại (72 giờ hoặc ngắn hơn theo cài đặt).', ...Meta,
  effect: 'write', idempotency: 'natural', sideEffects: ['settings', 'external'],
  input: z.object({ id: IdParam }), output: InviteResend,
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/invite/resend' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT, ERROR_CODES.VALIDATION],
  evidence: { objectType: 'user', objectId: (i) => i.id },
  async handler(ctx, { id }) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const u = await loadUser(tx, ctx.tenant.id, id);
    if (!u.is_active || u.password_set_at !== null) throw stateConflict('Chỉ gửi lại được lời mời còn hiệu lực và chưa nhận', u);
    await assertCanManage(ctx, tx, u);
    const mailer = currentMailer();
    if (!mailer || !(await mailer.configured(tx, ctx.tenant.id))) throw emailChannelMissing();
    const ttl = await inviteTtlSec(tx, ctx.tenant.id);
    const tok = await issueToken(tx, ctx.tenant.id, u.id, 'invite', me.actor, ttl);
    if (!tok) throw Errors.conflict('Lời mời đang được tạo ở yêu cầu khác — thử lại');
    const inviter = (await tx.selectFrom('users').select('full_name').where('id', '=', me.userId).executeTakeFirst())?.full_name ?? '';
    await mailer.send(tx, await buildMail(tx, 'invite', { tenantId: ctx.tenant.id, tenantName: await tenantNameOf(tx, ctx.tenant.id), userId: u.id, email: u.email, name: u.full_name }, tok.id, tok.raw, ttl, { inviter, role: roleLabel(u.role) }));
    ctx.evidence.note('inviteExpiresAt', new Date(tok.expiresSec * 1000).toISOString());
    return { user: viewOf(u), inviteExpiresAt: new Date(tok.expiresSec * 1000).toISOString() };
  },
});

/**
 * Action `core.users.invite.revoke`: cancel an unaccepted invitation and deactivate the user row (kept, shown as locked).
 * @bizcity-role GRD DAT
 */
export const usersInviteRevokeAction = defineAction({
  id: 'core.users.invite.revoke', title: 'Thu hồi lời mời', description: 'Thu hồi lời mời chưa nhận: huỷ mã mời, is_active = false (giữ dòng; trạng thái "locked"). Mở lại bằng core.users.unlock rồi gửi lại.', ...Meta,
  effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ id: IdParam }), output: UserOut,
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/invite/revoke' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT],
  evidence: { objectType: 'user', objectId: (i) => i.id },
  async handler(ctx, { id }) {
    const tx = ctx.data.tx as unknown as Db;
    const u = await loadUser(tx, ctx.tenant.id, id);
    if (!u.is_active || u.password_set_at !== null) throw stateConflict('Chỉ thu hồi được lời mời còn hiệu lực và chưa nhận', u);
    await assertCanManage(ctx, tx, u);
    await tx.updateTable('users').set({ is_active: false }).where('id', '=', u.id).execute();
    await tx.updateTable('user_tokens').set({ revoked_at: sql`now()` }).where('user_id', '=', u.id).where('kind', '=', 'invite').where('used_at', 'is', null).where('revoked_at', 'is', null).execute();
    forgetSession(u.id, ctx);
    return { user: viewOf({ ...u, is_active: false }) };
  },
});

/* ── core.users.create (mật khẩu tạm) ── */

const CreateOut = z.object({ user: UserView, temporaryPassword: z.string() }).strict();
/**
 * Action `core.users.create`: create a user immediately with a core-generated temporary password returned once (must change at first login); requires step-up re-auth.
 * @bizcity-role GRD DAT
 */
export const usersCreateAction = defineAction({
  id: 'core.users.create', title: 'Tạo người dùng với mật khẩu tạm', description: 'Tạo ngay, không thư: lõi sinh mật khẩu tạm (qua chính sách mật khẩu), trả MỘT lần, người dùng phải đổi khi đăng nhập lần đầu. Đòi xác thực lại (10 phút). Không cấp vai có quyền mình không có.', ...Meta,
  effect: 'write', idempotency: 'required', sideEffects: ['settings'], secretInput: true,
  input: z.object({
    email: z.string().min(3).max(254), fullName: z.string().trim().min(1).max(160), role: z.string().regex(ROLE_KEY_RE).describe('Vai chính (có trong sổ vai — registerRoles)'), confirmPassword: ConfirmPassword,
  }),
  output: CreateOut,
  expose: { http: { method: 'POST', path: '/api/v1/users', status: 201 }, ...NO_AI },
  errors: [ERROR_CODES.VALIDATION, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'user', objectId: (_i, o) => o.user.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    const email = P.normEmail(input.email);
    if (!/^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) throw Errors.validation('Email không hợp lệ', { field: 'email' });
    assertCanGrantRole(ctx, input.role);
    await assertApprovalCap(tx, tenantId, me.userId, rolePermissions(input.role), null, `Vai ${input.role}`); // [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 — trần hạn mức của người cấp
    const taken = await emailTaken(tx, tenantId, email);
    if (taken) throw taken;
    await requireStepUp(tx, me, input.confirmPassword);
    const tenantName = await tenantNameOf(tx, tenantId);
    const min = await minLengthOf(tx, tenantId);
    const pw = generateTemporaryPassword({ email, tenantName, minLength: min });
    const row = await tx.insertInto('users').values({
      tenant_id: tenantId, email, full_name: input.fullName, password_hash: await hashPassword(pw), role: input.role, password_set_at: new Date(), must_change_password: true, invited_by: me.actor,
    }).onConflict((oc) => oc.columns(['tenant_id', 'email']).doNothing()).returning('id').executeTakeFirst();
    if (!row) throw (await emailTaken(tx, tenantId, email)) ?? Errors.conflict('Email này đã có trong đơn vị', { reason: 'USER_EMAIL_TAKEN', status: 'must_change_password' });
    const userId = String(row.id);
    await ctx.events.emit('core.user.activated', { userId, role: input.role, via: 'create' }, { subject: `user:${userId}` });
    const u = await loadUser(tx, tenantId, userId);
    return { user: viewOf(u), temporaryPassword: pw };
  },
});

/* ── core.users.update ── */

/**
 * Action `core.users.update`: change a user's full name and / or primary role; a role change bumps the session version and revokes their sessions.
 * @bizcity-role GRD DAT
 */
export const usersUpdateAction = defineAction({
  id: 'core.users.update', title: 'Sửa người dùng', description: 'Sửa họ tên và / hoặc vai chính. Đổi vai chính có hiệu lực ngay: session_version++ và thu hồi mọi phiên của người đó (R-USER-21). Không tự đổi vai của mình, không cấp vai có quyền mình không có.', ...Meta,
  effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({ id: IdParam, fullName: z.string().trim().min(1).max(160).optional(), role: z.string().regex(ROLE_KEY_RE).optional() }),
  output: UserOut,
  expose: { http: { method: 'PATCH', path: '/api/v1/users/:id' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT, ERROR_CODES.VALIDATION],
  evidence: { objectType: 'user', objectId: (i) => i.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    if (input.fullName === undefined && input.role === undefined) throw Errors.validation('Không có gì để sửa — gửi fullName và / hoặc role');
    const u = await loadUser(tx, ctx.tenant.id, input.id);
    const changeRole = input.role !== undefined && input.role !== u.role;
    if (changeRole) notSelf(me, u, 'đổi vai');
    if (me.userId !== u.id) await assertCanManage(ctx, tx, u);
    if (changeRole) {
      assertCanGrantRole(ctx, input.role!);
      await assertApprovalCap(tx, ctx.tenant.id, me.userId, rolePermissions(input.role!), null, `Vai ${input.role}`); // [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 — trần hạn mức của người cấp
      if (!ADMIN_ROLES.has(input.role!)) await assertNotLastAdmin(tx, ctx.tenant.id, u);
    }
    await tx.updateTable('users').set({ ...(input.fullName !== undefined ? { full_name: input.fullName } : {}), ...(changeRole ? { role: input.role! } : {}) }).where('id', '=', u.id).execute();
    if (changeRole) {
      await bumpSession(tx, u.id, ctx);
      await revokeSessions(tx, { userId: u.id }, 'admin');
      ctx.evidence.note('roleChange', { userId: u.id, from: u.role, to: input.role });
      await ctx.events.emit('core.user.role-changed', { userId: u.id, from: u.role, to: input.role! }, { subject: `user:${u.id}` });
    }
    return { user: viewOf({ ...u, ...(input.fullName !== undefined ? { full_name: input.fullName } : {}), ...(changeRole ? { role: input.role! } : {}) }) };
  },
});

/* ── core.users.lock / unlock ── */

/**
 * Action `core.users.lock`: deactivate a user and revoke all sessions; needs a reason and re-auth, can be vetoed by `user.beforeDeactivate` hooks, never self or last admin.
 * @bizcity-role GRD DAT
 */
export const usersLockAction = defineAction({
  id: 'core.users.lock', title: 'Khoá người dùng', description: 'Khoá tài khoản (is_active = false), thu hồi mọi phiên ngay. Lý do bắt buộc; hook user.beforeDeactivate của app có thể chặn. Không tự khoá mình, không khoá quản trị cuối cùng. Đòi xác thực lại.', ...Meta,
  effect: 'write', idempotency: 'natural', sideEffects: ['settings'], secretInput: true,
  input: z.object({ id: IdParam, reason: Reason, confirmPassword: ConfirmPassword }), output: UserOut,
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/lock' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'user', objectId: (i) => i.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const u = await loadUser(tx, ctx.tenant.id, input.id);
    notSelf(me, u, 'khoá tài khoản');
    if (!u.is_active) throw stateConflict('Người này đã bị khoá hoặc đang chờ duyệt', u);
    await assertCanManage(ctx, tx, u);
    await assertNotLastAdmin(tx, ctx.tenant.id, u);
    const blocks = await deactivationBlocks(tx, ctx.tenant.id, { userId: u.id, role: u.role, reason: input.reason });
    if (blocks.length) throw Errors.conflict(`Chưa khoá được: ${blocks.join('; ')}`, { blockedBy: blocks.slice(0, 10) });
    await requireStepUp(tx, me, input.confirmPassword);
    await tx.updateTable('users').set({ is_active: false }).where('id', '=', u.id).execute();
    await bumpSession(tx, u.id, ctx);
    const n = await revokeSessions(tx, { userId: u.id }, 'admin');
    forgetSession(u.id, ctx);
    ctx.evidence.note('revokedSessions', n);
    await ctx.events.emit('core.user.locked', { userId: u.id, reason: input.reason }, { subject: `user:${u.id}` });
    return { user: viewOf({ ...u, is_active: false }) };
  },
});

/**
 * Action `core.users.unlock`: reactivate a user (also approves pending self-signups) and clear any temporary lockout; reason required.
 * @bizcity-role GRD DAT
 */
export const usersUnlockAction = defineAction({
  id: 'core.users.unlock', title: 'Mở khoá người dùng', description: 'Mở khoá tài khoản (is_active = true); với người tự đăng ký chờ duyệt thì đây là bước duyệt. Lý do bắt buộc. Gỡ luôn tạm khoá.', ...Meta,
  effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ id: IdParam, reason: Reason }), output: UserOut,
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/unlock' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT],
  evidence: { objectType: 'user', objectId: (i) => i.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const u = await loadUser(tx, ctx.tenant.id, input.id);
    notSelf(me, u, 'mở khoá tài khoản');
    if (u.is_active) throw stateConflict('Người này đang hoạt động — không cần mở khoá', u);
    await assertCanManage(ctx, tx, u);
    const approving = u.signup_pending;
    await tx.updateTable('users').set({ is_active: true, signup_pending: false, failed_login_count: 0, locked_until: null }).where('id', '=', u.id).execute();
    forgetSession(u.id, ctx);
    await ctx.events.emit('core.user.unlocked', { userId: u.id, reason: input.reason }, { subject: `user:${u.id}` });
    if (approving) await ctx.events.emit('core.user.activated', { userId: u.id, role: u.role, via: 'approval' }, { subject: `user:${u.id}` });
    return { user: viewOf({ ...u, is_active: true, signup_pending: false, locked_until: null }) };
  },
});

/* ── core.users.clear-lockout ── */

/**
 * Action `core.users.clear-lockout`: reset a user's failed-login counter and temporary lockout without changing the active flag.
 * @bizcity-role GRD DAT
 */
export const usersClearLockoutAction = defineAction({
  id: 'core.users.clear-lockout', title: 'Gỡ tạm khoá', description: 'Gỡ tạm khoá do sai mật khẩu nhiều lần (failed_login_count = 0, locked_until = null). Không đổi is_active.', ...Meta,
  effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ id: IdParam }), output: UserOut,
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/clear-lockout' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN],
  evidence: { objectType: 'user', objectId: (i) => i.id },
  async handler(ctx, { id }) {
    const tx = ctx.data.tx as unknown as Db;
    const u = await loadUser(tx, ctx.tenant.id, id);
    await assertCanManage(ctx, tx, u);
    await tx.updateTable('users').set({ failed_login_count: 0, locked_until: null }).where('id', '=', u.id).execute();
    return { user: viewOf({ ...u, locked_until: null }) };
  },
});

/* ── core.users.reset-password ── */

const ResetOut = z.object({ ok: z.literal(true), mode: z.enum(['email', 'temporary']), expiresAt: TIME.optional(), temporaryPassword: z.string().optional(), mustChangePassword: z.boolean().optional() }).strict();
/**
 * Action `core.users.reset-password`: send a 30-minute reset link (`email`) or issue a one-time temporary password (`temporary`); revokes all sessions, requires re-auth.
 * @bizcity-role GRD DAT
 */
export const usersResetPasswordAction = defineAction({
  id: 'core.users.reset-password', title: 'Đặt lại mật khẩu người dùng', description: "mode 'email': gửi liên kết đặt lại 30 phút (như quên mật khẩu); mode 'temporary': mật khẩu tạm hiện MỘT lần, người dùng phải đổi. Cả hai thu hồi mọi phiên (R-USER-21). Đòi xác thực lại; không tự đặt lại mật khẩu của mình.", ...Meta,
  effect: 'write', idempotency: 'required', sideEffects: ['settings', 'external'], secretInput: true,
  input: z.object({ id: IdParam, mode: z.enum(['email', 'temporary']), confirmPassword: ConfirmPassword }), output: ResetOut,
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/reset-password' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT, ERROR_CODES.VALIDATION, ERROR_CODES.RATE_LIMITED],
  evidence: { objectType: 'user', objectId: (i) => i.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    const u = await loadUser(tx, tenantId, input.id);
    notSelf(me, u, 'đặt lại mật khẩu');
    if (!u.is_active || u.password_set_at === null) throw stateConflict('Chỉ đặt lại mật khẩu cho tài khoản đang hoạt động và đã có mật khẩu (lời mời chưa nhận: gửi lại lời mời)', u);
    await assertCanManage(ctx, tx, u);
    const mailer = input.mode === 'email' ? currentMailer() : null;
    if (input.mode === 'email' && (!mailer || !(await mailer.configured(tx, tenantId)))) throw emailChannelMissing();
    await requireStepUp(tx, me, input.confirmPassword);
    const tenantName = await tenantNameOf(tx, tenantId);
    let out: z.infer<typeof ResetOut>;
    if (input.mode === 'temporary') {
      const pw = generateTemporaryPassword({ email: u.email, tenantName, minLength: await minLengthOf(tx, tenantId) });
      await tx.updateTable('users').set({ password_hash: await hashPassword(pw), password_set_at: new Date(), must_change_password: true, failed_login_count: 0, locked_until: null }).where('id', '=', u.id).execute();
      await tx.updateTable('user_tokens').set({ revoked_at: sql`now()` }).where('user_id', '=', u.id).where('kind', '=', 'password_reset').where('used_at', 'is', null).where('revoked_at', 'is', null).execute();
      out = { ok: true, mode: 'temporary', temporaryPassword: pw, mustChangePassword: true };
    } else {
      const ttl = P.AUTH_POLICY.tokenTtlSeconds.password_reset;
      const tok = await issueToken(tx, tenantId, u.id, 'password_reset', me.actor, ttl);
      if (!tok) throw Errors.conflict('Yêu cầu đặt lại đang được tạo ở yêu cầu khác — thử lại');
      await mailer!.send(tx, await buildMail(tx, 'password_reset', { tenantId, tenantName, userId: u.id, email: u.email, name: u.full_name }, tok.id, tok.raw, ttl));
      out = { ok: true, mode: 'email', expiresAt: new Date(tok.expiresSec * 1000).toISOString() };
    }
    await bumpSession(tx, u.id, ctx);
    ctx.evidence.note('revokedSessions', await revokeSessions(tx, { userId: u.id }, 'password_changed'));
    ctx.evidence.note('mode', input.mode);
    return out;
  },
});

/* ── core.users.sessions.revoke ── */

/**
 * Action `core.users.sessions.revoke`: revoke one session of another user, or all of them (bumping `session_version`); returns the count revoked.
 * @bizcity-role GRD DAT
 */
export const usersSessionsRevokeAction = defineAction({
  id: 'core.users.sessions.revoke', title: 'Thu hồi phiên đăng nhập của người dùng', description: 'Thu hồi một phiên (sessionId) hoặc tất cả phiên (và tăng session_version để vé cũ không phiên cũng hết) của một người dùng. Phiên của chính mình: dùng core.auth.logout.', ...Meta,
  effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ id: IdParam, sessionId: z.string().uuid().optional() }), output: z.object({ revoked: z.number().int().min(0) }).strict(),
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/sessions/revoke' }, ...NO_AI },
  errors: [ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN],
  evidence: { objectType: 'user', objectId: (i) => i.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const u = await loadUser(tx, ctx.tenant.id, input.id);
    notSelf(me, u, 'thu hồi phiên (dùng đăng xuất)');
    await assertCanManage(ctx, tx, u);
    if (input.sessionId) {
      const own = await tx.selectFrom('user_sessions').select('id').where('id', '=', input.sessionId).where('user_id', '=', u.id).executeTakeFirst();
      if (!own) throw Errors.notFound('phiên đăng nhập');
      return { revoked: await revokeSessions(tx, { userId: u.id, id: input.sessionId }, 'admin') };
    }
    await bumpSession(tx, u.id, ctx);
    return { revoked: await revokeSessions(tx, { userId: u.id }, 'admin') };
  },
});

/**
 * `core.users.*` còn lại của lát 3b (gộp vào USER_ACTIONS cùng `core.users.invite` của lát 2).
 * @bizcity-role GRD DAT
 */
export const USER_ADMIN_ACTIONS: readonly AnyActionDef[] = [
  usersListAction, usersExportAction, usersExportStartAction, usersGetAction, usersEffectivePermissionsAction,
  usersInviteResendAction, usersInviteRevokeAction, usersCreateAction, usersUpdateAction, usersLockAction, usersUnlockAction,
  usersClearLockoutAction, usersResetPasswordAction, usersSessionsRevokeAction,
] as AnyActionDef[];
