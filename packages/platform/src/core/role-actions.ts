// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 03:25 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3 — B8 lát 3a (PHASE-003 · 50, chủ duyệt 2026-12-04): bộ action chuẩn core.roles.* của lõi —
//   danh sách / xem / sổ quyền / tạo / sửa / ngừng vai riêng của đơn vị, gán / thu hồi vai theo phạm vi, lịch sử hợp nhất. bizcity_users@1 1.2.0 §16.2–§16.4.
// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5d-2c (open-silk #577) — core.roles.matrix (ma trận quyền × vai, cùng bộ tính với core.roles.get) và core.roles.restore (dùng lại vai riêng đã ngừng) cho open-ketoan S046-5d-2c.
/**
 * VAI THEO ĐƠN VỊ — `ROLE_ACTIONS` (bizcity_users@1 1.2.0 §16.2). App gắn: `mountActions(app, [...ROLE_ACTIONS])` và gỡ route tự làm cùng đường dẫn (R-USER-33).
 * Lõi không tự mở đường. Không action nào mở cho trợ lý (expose.mcp false, ai 'deny' — R-USER-18, Q-U-10); action ghi chỉ cho người đăng nhập (AUTHZ_USER_ONLY).
 *
 *   core.roles.list         GET   /api/v1/roles                                   vai hệ thống (sổ code) + vai riêng (kể cả ngừng dùng) + số người giữ
 *   core.roles.get          GET   /api/v1/roles/:key                              vai + ma trận quyền (vai gốc / Cho / Cấm, rủi ro) + luật đang áp dụng
 *   core.roles.permissions  GET   /api/v1/roles/permissions                       sổ quyền đang chạy (khoá, nhãn, module, rủi ro, impliedBy)
 *   core.roles.create       POST  /api/v1/roles                                   vai riêng `r-<slug>` (job · privilege · restriction), vai gốc ≠ quản trị, luật ban đầu
 *   core.roles.update       PATCH /api/v1/roles/:key                              đổi tên; thêm / gỡ luật (gỡ: lý do); mỗi lần lưu version++ ⇒ authz_version++ (trigger 0001)
 *   core.roles.archive      POST  /api/v1/roles/:key/archive                      ngừng dùng (is_active = false; lần gán còn, không cấp gì; không xoá)
 *   core.roles.restore      POST  /api/v1/roles/:key/restore                      dùng lại vai riêng đã ngừng (is_active = true; lý do bắt buộc; lịch sử: role_updated)
 *   core.roles.matrix       GET   /api/v1/roles/matrix                            ma trận quyền × vai (vai hệ thống + vai riêng): Có / Cấm / — và nguồn từng ô
 *   core.roles.assign       POST  /api/v1/users/:id/roles                         người × vai × phạm vi × mục đích × hiệu lực × lý do; quyền rủi ro cao ⇒ xác thực lại
 *   core.roles.revoke       POST  /api/v1/users/:id/roles/:assignmentId/revoke    revoked_* + lý do ≥ 3 ký tự; không sửa dòng cũ
 *   core.roles.history      GET   /api/v1/roles/history                           hợp nhất user_role_assignments · tenant_role_rules · audit_logs, con trỏ keyset
 *
 * Quyền gác (thời kỳ chuyển, §16.5 + PHASE-003 · 50 §3.3 "tạm users:write"): mọi action gác bằng `users:write`. Ba quyền nền mới `users:read`,
 * `roles:read`, `roles:write` chưa vào PERMISSIONS ở lát này (KETOAN_PERMISSIONS của lane R phải có cùng lúc — bàn giao ở LANES §8).
 * Luật máy chủ (R-USER-34, gom một chỗ): không tự gán / thu hồi vai của mình (AUTHZ_SELF_ASSIGN) · không cấp vai / luật có quyền mình không có, không đụng người
 * đang giữ quyền mình không có (AUTHZ_ROLE_EXCEEDS_GRANTOR) · còn ≥ 1 người quản trị hoạt động ở phạm vi cả đơn vị (AUTHZ_LAST_OWNER) · vai hệ thống chỉ đổi
 * bằng PR · vai được gán phải có trong sổ (isKnownRole) hoặc là vai riêng đang dùng. Gán vai có quyền rủi ro cao ⇒ R-USER-29 (step_up_at của phiên ≤ 10 phút,
 * hoặc `confirmPassword` của người gán trong cùng lời gọi — ghi step_up_at cho phiên).
 * Hiệu lực ngay: mọi ghi vào tenant_roles / tenant_role_rules / user_role_assignments tăng tenants.authz_version (trigger) ⇒ yêu cầu kế tiếp tính lại quyền ở mọi
 * bản API (checkSession không đệm); đệm trong tiến trình xoá ngay và xoá lại sau commit (forgetRoles / forgetAllRoles với ctx). Gán / thu hồi không đăng xuất ai.
 * Bằng chứng: runtime ghi một dòng audit_logs cho mỗi lời gọi ghi (objectType role / role-assignment, objectId = khoá vai / id dòng gán) ⇒ lịch sử nối biên nhận
 * theo (đơn vị, object_id, created_at) — cùng giao dịch nên cùng now(). Không bảng mới.
 */
import { assertApprovalCap } from './security/approval-cap.js';
import { sql } from 'kysely';
import { assignmentInWindow, assignmentNotEnded } from './security/assignment-window.js';
import { z } from 'zod';
import { ERROR_CODES, type ErrorReason, decimalFromDb } from '@bizcity/contracts';
import type { Db } from '../db/client.js';
import { defineAction, type ActionContext, type AnyActionDef } from './actions.js';
import { effectivePermissionsWithTenantRoles, isHighRiskPermission, isKnownPermission, listModulePermissions, PERMISSIONS, rolePermissions, withImplied, type AuthContext, type Permission } from './auth.js';
import { CORE_PERMISSION_META, codePermissions } from './authz/catalog.js';
import { matchPattern } from './authz/engine.js';
import { AppError, Errors } from './errors.js';
import { queryBool } from './http.js';
import { ADMIN_ROLES, isKnownRole, listRoles, roleDef } from './roles.js';
import * as P from './security/auth-policy.js';
import { verifyPassword } from './security/password.js';
import { forgetAllRoles, forgetRoles, loadExtraAuthz } from './security/role-assignments.js';

/* ── lỗi chuẩn (BIZCITY-ERRORS §4c / §4d) ── */

const forbid = (reason: ErrorReason, message: string, extra?: Record<string, unknown>): AppError => new AppError(ERROR_CODES.FORBIDDEN, message, 403, { reason, ...extra });
const stepUpRequired = (message = 'Vai này có quyền rủi ro cao — nhập lại mật khẩu của bạn (trong 10 phút) rồi gán lại'): AppError => forbid('AUTH_STEP_UP_REQUIRED', message);

/** Người gọi là người dùng đăng nhập (khoá API ⇒ FORBIDDEN AUTHZ_USER_ONLY — R-USER-18). */
function caller(ctx: ActionContext): AuthContext & { userId: string } {
  const a = ctx.legacyAuth;
  if (a.kind !== 'user' || !a.actor.startsWith('user:')) throw forbid('AUTHZ_USER_ONLY', 'Chỉ người dùng đăng nhập mới quản trị vai, không dùng bằng khoá API');
  return { ...a, userId: a.actor.slice('user:'.length) };
}

/**
 * Quyền rủi ro cao: Core theo sổ quyền của bộ tính (CORE_PERMISSION_META), module theo manifest (risk: high).
 * @bizcity-role GRD
 */
export const isHighPermission = (p: string): boolean => (CORE_PERMISSION_META as Record<string, { risk?: string }>)[p]?.risk === 'high' || isHighRiskPermission(p);
/** Mọi khoá quyền đang biết: Core + module đã đăng ký. */
const knownPermissions = (): string[] => [...(PERMISSIONS as readonly string[]), ...listModulePermissions().map((p) => p.key)];

/** Người thao tác phải tự có mọi quyền trong danh sách (chống leo thang, R-USER-4). */
function assertHolds(auth: AuthContext, permissions: Iterable<string>, what: string): void {
  const missing = [...permissions].filter((p) => !auth.permissions.has(p as Permission));
  if (missing.length) throw forbid('AUTHZ_ROLE_EXCEEDS_GRANTOR', `${what} có quyền bạn không có (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}) — không làm được`, { missing: missing.slice(0, 20) });
}

/* ── vai: hệ thống (sổ code) hoặc riêng của đơn vị (tenant_roles) ── */

/**
 * Mã vai riêng tạo mới: `r-<slug>` (roleKey của chuẩn ∩ tenant_roles_code_check ≤ 40 ký tự).
 * @bizcity-role GRD
 */
export const TENANT_ROLE_CODE_RE = /^r-[a-z0-9][a-z0-9-]{0,37}$/;
/** Khoá vai nhận ở đường dẫn: khoá vai hệ thống, `r-<slug>`, hoặc mã vai riêng cũ của app (open-ketoan, trước 1.2.0). */
const ROLE_KEY_PARAM = z.string().regex(/^[a-z][a-z0-9_-]{1,59}$/).describe('Khoá vai: vai hệ thống (vd manager) hoặc vai riêng của đơn vị (r-<slug>)');
const userOf = (actor: string): string => actor.slice(actor.indexOf(':') + 1);
const todayVn = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

interface TenantRoleRow { id: string; code: string; label: string; kind: 'job' | 'privilege' | 'restriction'; base_role: string | null; is_active: boolean; version: number; created_by: string; created_at: Date }
interface RuleRow { id: string; permission: string; effect: 'allow' | 'deny'; note: string | null; created_by: string; created_at: Date }

async function findTenantRole(tx: Db, tenantId: string, code: string, lock = false): Promise<TenantRoleRow | undefined> {
  const q = lock
    ? sql<TenantRoleRow>`SELECT id::text, code, label, kind, base_role, is_active, version, created_by, created_at FROM tenant_roles WHERE tenant_id = ${tenantId} AND code = ${code} FOR UPDATE`
    : sql<TenantRoleRow>`SELECT id::text, code, label, kind, base_role, is_active, version, created_by, created_at FROM tenant_roles WHERE tenant_id = ${tenantId} AND code = ${code}`;
  return (await q.execute(tx)).rows[0];
}
async function activeRules(tx: Db, tenantId: string, roleId: string): Promise<RuleRow[]> {
  return (await sql<RuleRow>`SELECT id::text, permission, effect, note, created_by, created_at FROM tenant_role_rules
    WHERE tenant_id = ${tenantId} AND tenant_role_id = ${roleId} AND removed_at IS NULL ORDER BY id`.execute(tx)).rows;
}

type Resolved =
  | { type: 'system'; key: string; label: string; app: string; admin: boolean }
  | { type: 'tenant'; key: string; row: TenantRoleRow };

/** Vai hệ thống trước (sổ code), không có thì vai riêng của đơn vị theo mã. */
async function resolveRole(tx: Db, tenantId: string, key: string, lock = false): Promise<Resolved | undefined> {
  const def = isKnownRole(key) ? roleDef(key) : undefined;
  if (def) return { type: 'system', key, label: def.label, app: def.app, admin: ADMIN_ROLES.has(key) };
  const row = await findTenantRole(tx, tenantId, key, lock);
  return row ? { type: 'tenant', key, row } : undefined;
}

/** Quyền vai cấp (trước Cấm của chính nó): hệ thống = rolePermissions; riêng = vai gốc + Cho đích danh có trong sổ (kéo theo). Cấm = mẫu luật Cấm. */
async function grantsOf(tx: Db, tenantId: string, r: Resolved): Promise<{ grants: Set<string>; allow: string[]; deny: string[]; base: Set<string> }> {
  if (r.type === 'system') return { grants: new Set(rolePermissions(r.key)), allow: [], deny: [], base: new Set(rolePermissions(r.key)) };
  const rules = await activeRules(tx, tenantId, r.row.id);
  const base = new Set<string>(r.row.base_role ? rolePermissions(r.row.base_role) : []);
  const allow = rules.filter((x) => x.effect === 'allow').map((x) => x.permission);
  const grants = withImplied(new Set<Permission>([...base, ...allow.filter(isKnownPermission)] as Permission[])) as Set<string>;
  return { grants, allow, deny: rules.filter((x) => x.effect === 'deny').map((x) => x.permission), base };
}

/** Quyền hiệu lực hiện tại của một người (vai chính ∪ vai bổ sung ∪ vai riêng − Cấm), đọc thẳng CSDL, không đệm. */
async function userPermissions(tx: Db, primaryRole: string, userId: string): Promise<Set<string>> {
  const extra = await loadExtraAuthz(userId, tx);
  return effectivePermissionsWithTenantRoles([...new Set([primaryRole, ...extra.roles])], extra) as Set<string>;
}

interface TargetUser { id: string; role: string; is_active: boolean; full_name: string }
/** Người được gán / thu hồi: cùng đơn vị (RLS + điều kiện tenant_id), không phải chính người gọi. */
async function targetUser(tx: Db, tenantId: string, me: { userId: string }, userId: string): Promise<TargetUser> {
  if (me.userId === userId) throw forbid('AUTHZ_SELF_ASSIGN', 'Không tự gán / thu hồi vai của chính mình — nhờ một quản trị khác');
  const u = await tx.selectFrom('users').select(['id', 'role', 'is_active', 'full_name']).where('tenant_id', '=', tenantId).where('id', '=', userId).executeTakeFirst();
  if (!u) throw Errors.notFound('người dùng');
  return { id: String(u.id), role: u.role, is_active: u.is_active, full_name: u.full_name };
}

/* ── phạm vi (đơn vị / chi nhánh / kho / tổ chức) ── */

/**
 * Scope a role assignment applies to: whole `tenant`, a `branch`, a `warehouse` or an `org_unit`.
 * @bizcity-role CTR GRD
 */
export type RoleScopeType = 'tenant' | 'branch' | 'warehouse' | 'org_unit';
/**
 * Bộ kiểm phạm vi của app (bảng chi nhánh / kho nằm ở app): trả true nếu `id` thuộc đơn vị. Không đăng ký ⇒ nhận mọi id số dương.
 * @bizcity-role CTR GRD
 */
export type RoleScopeCheck = (tx: Db, tenantId: string, type: Exclude<RoleScopeType, 'tenant'>, id: string) => Promise<boolean>;
let scopeCheck: RoleScopeCheck | null = null;
/**
 * App đăng ký bộ kiểm "chi nhánh / kho / tổ chức này có thuộc đơn vị không" cho core.roles.assign.
 * @bizcity-role GRD
 */
export function registerRoleScopeCheck(fn: RoleScopeCheck | null): void { scopeCheck = fn; }

/* ── xác thực lại (R-USER-29) ── */

async function stepUp(tx: Db, me: AuthContext & { userId: string }, confirmPassword: string | undefined): Promise<void> {
  const now = P.unixSec();
  if (me.sessionId) {
    const s = await tx.selectFrom('user_sessions').select('step_up_at').where('id', '=', me.sessionId).where('user_id', '=', me.userId).executeTakeFirst();
    if (P.stepUpValid(s?.step_up_at ? P.unixSec(new Date(s.step_up_at)) : null, now)) return;
  }
  if (!confirmPassword) throw stepUpRequired();
  const u = await tx.selectFrom('users').select(['password_hash', 'password_set_at']).where('id', '=', me.userId).executeTakeFirst();
  if (!u || u.password_set_at === null || !(await verifyPassword(confirmPassword, u.password_hash))) throw stepUpRequired('Mật khẩu xác nhận không đúng — nhập lại mật khẩu của bạn');
  // Lần xác nhận gắn vào phiên (ssn), không vào người (R-USER-29). Vé cũ không ssn: xác nhận chỉ cho lời gọi này.
  if (me.sessionId) await tx.updateTable('user_sessions').set({ step_up_at: sql`now()` }).where('id', '=', me.sessionId).execute();
}

/* ── khuôn ra ── */

const RuleIn = z.object({
  permission: z.string().regex(/^[a-z*][a-z0-9*-]*:[a-z*][a-z0-9*-]*$/).describe('Cho: quyền đích danh; Cấm: được dùng * (vd kho:*)'),
  effect: z.enum(['allow', 'deny']),
  note: z.string().max(500).optional(),
});
const RuleOut = z.object({ id: z.string(), permission: z.string(), effect: z.enum(['allow', 'deny']), note: z.string().nullable(), createdBy: z.string(), createdAt: z.string() }).strict();
const RoleSummary = z.object({
  key: z.string(), label: z.string(), type: z.enum(['system', 'tenant']), kind: z.enum(['system', 'job', 'privilege', 'restriction']),
  app: z.string().optional(), admin: z.boolean(), baseRole: z.string().nullable(), isActive: z.boolean(), version: z.number().int().nullable(),
  holders: z.number().int().min(0), assignments: z.number().int().min(0),
}).strict();
/**
 * Summary of a system or tenant role: key, label, type and kind, app, admin flag, base role, active flag, version, holder and assignment counts.
 * @bizcity-role CTR GRD
 */
export type RoleSummary = z.infer<typeof RoleSummary>;
const MatrixRow = z.object({
  key: z.string(), label: z.string(), module: z.string(), risk: z.enum(['low', 'high']),
  granted: z.boolean(), from: z.enum(['role', 'base', 'allow']).nullable(), deniedBy: z.string().nullable(),
}).strict();
const RoleDetail = RoleSummary.extend({ rules: z.array(RuleOut), permissions: z.array(MatrixRow) }).strict();
const AssignmentOut = z.object({
  id: z.string(), userId: z.string(), role: z.string(), roleType: z.enum(['system', 'tenant']),
  scope: z.object({ type: z.enum(['tenant', 'branch', 'warehouse', 'org_unit']), id: z.string().optional() }).strict(),
  purpose: z.enum(['operate', 'approve', 'report', 'export']), validFrom: z.string(), validTo: z.string().nullable(), reason: z.string(),
  grantedBy: z.string(), grantedAt: z.string(), revokedBy: z.string().nullable(), revokedAt: z.string().nullable(), revokeReason: z.string().nullable(),
  validFromAt: z.string().optional(), validUntil: z.string().optional(),
  amountMax: z.number().optional(),
  active: z.boolean(), created: z.boolean().optional(), alreadyRevoked: z.boolean().optional(),
}).strict();
/**
 * Role assignment as returned by role actions: user, role and type, scope, purpose, validity, grant / revoke details and `active` flag.
 * @bizcity-role CTR GRD
 */
export type RoleAssignment = z.infer<typeof AssignmentOut>;

const iso = (d: Date | string): string => new Date(d).toISOString();
const isoN = (d: Date | string | null): string | null => (d == null ? null : iso(d));

interface AssignmentRow {
  id: string; user_id: string; role: string | null; tenant_role_id: string | null; code: string | null; scope_type: RoleScopeType; scope_id: string | null; purpose: RoleAssignment['purpose'];
  valid_from: string; valid_to: string | null; reason: string; granted_by: string; granted_at: Date; revoked_by: string | null; revoked_at: Date | null; revoke_reason: string | null; active: boolean;
  valid_from_at: Date | null; valid_until: Date | null;
  amount_max: string | null;
}
const ASSIGNMENT_COLS = sql`a.id::text, a.user_id::text, a.role, a.tenant_role_id::text, tr.code, a.scope_type, a.scope_id::text, a.purpose, a.valid_from::text, a.valid_to::text,
  a.reason, a.granted_by, a.granted_at, a.revoked_by, a.revoked_at, a.revoke_reason,
  a.valid_from_at, a.valid_until, a.amount_max::text,
  (a.revoked_at IS NULL AND ${assignmentInWindow}) AS active`;
const assignmentOut = (r: AssignmentRow): RoleAssignment => ({
  id: r.id, userId: r.user_id, role: r.role ?? r.code ?? '', roleType: r.role ? 'system' : 'tenant',
  scope: r.scope_type === 'tenant' ? { type: 'tenant' } : { type: r.scope_type, id: r.scope_id ?? '' }, purpose: r.purpose,
  validFrom: r.valid_from, validTo: r.valid_to, reason: r.reason, grantedBy: r.granted_by, grantedAt: iso(r.granted_at),
  revokedBy: r.revoked_by, revokedAt: isoN(r.revoked_at), revokeReason: r.revoke_reason, active: r.active,
  ...(r.valid_from_at ? { validFromAt: iso(r.valid_from_at) } : {}), ...(r.valid_until ? { validUntil: iso(r.valid_until) } : {}),
  ...(r.amount_max != null ? { amountMax: decimalFromDb(r.amount_max)! } : {}), // [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3)
});
async function loadAssignment(tx: Db, tenantId: string, id: string, lock = false): Promise<AssignmentRow | undefined> {
  const q = lock
    ? sql<AssignmentRow>`SELECT ${ASSIGNMENT_COLS} FROM user_role_assignments a LEFT JOIN tenant_roles tr ON tr.id = a.tenant_role_id WHERE a.tenant_id = ${tenantId} AND a.id = ${id} FOR UPDATE OF a`
    : sql<AssignmentRow>`SELECT ${ASSIGNMENT_COLS} FROM user_role_assignments a LEFT JOIN tenant_roles tr ON tr.id = a.tenant_role_id WHERE a.tenant_id = ${tenantId} AND a.id = ${id}`;
  return (await q.execute(tx)).rows[0];
}

/** Số người giữ (người đang hoạt động có vai chính hoặc lần gán còn hiệu lực) và số lần gán còn hiệu lực, theo khoá vai. */
async function holderCounts(tx: Db, tenantId: string): Promise<Map<string, { holders: number; assignments: number }>> {
  const { rows } = await sql<{ key: string; holders: number; assignments: number }>`
    WITH a AS (
      SELECT coalesce(a.role, tr.code) AS key, a.user_id FROM user_role_assignments a LEFT JOIN tenant_roles tr ON tr.id = a.tenant_role_id
       WHERE a.tenant_id = ${tenantId} AND a.revoked_at IS NULL AND ${assignmentNotEnded}
    ), h AS (
      SELECT key, user_id FROM a UNION SELECT role, id FROM users WHERE tenant_id = ${tenantId} AND is_active
    )
    SELECT h.key, count(DISTINCT h.user_id)::int AS holders, (SELECT count(*)::int FROM a WHERE a.key = h.key) AS assignments FROM h GROUP BY h.key`.execute(tx);
  return new Map(rows.map((r) => [r.key, { holders: r.holders, assignments: r.assignments }]));
}

function summarize(r: Resolved, counts: Map<string, { holders: number; assignments: number }>): RoleSummary {
  const c = counts.get(r.key) ?? { holders: 0, assignments: 0 };
  return r.type === 'system'
    ? { key: r.key, label: r.label, type: 'system', kind: 'system', app: r.app, admin: r.admin, baseRole: null, isActive: true, version: null, ...c }
    : { key: r.key, label: r.row.label, type: 'tenant', kind: r.row.kind, admin: false, baseRole: r.row.base_role, isActive: r.row.is_active, version: Number(r.row.version), ...c };
}

/* ── kiểm luật (tạo / sửa) ── */

/** Một luật thêm vào vai riêng: Cho đích danh có trong sổ + người thêm tự có; Cấm khớp ≥ 1 quyền đã biết; vai restriction chỉ Cấm. */
function checkRule(auth: AuthContext, kind: TenantRoleRow['kind'], rule: z.infer<typeof RuleIn>): void {
  if (kind === 'restriction' && rule.effect !== 'deny') throw Errors.validation('Vai loại restriction chỉ nhận luật Cấm', { field: 'rules' });
  if (rule.effect === 'allow') {
    if (rule.permission.includes('*')) throw Errors.validation('Luật Cho phải ghi đích danh một quyền (không dùng *)', { field: 'rules', permission: rule.permission });
    if (!isKnownPermission(rule.permission)) throw Errors.validation(`Quyền ${rule.permission} không có trong sổ quyền`, { reason: 'AUTHZ_PERM_UNKNOWN', permission: rule.permission });
    assertHolds(auth, [rule.permission], `Luật Cho ${rule.permission}`);
  } else if (!knownPermissions().some((p) => matchPattern(rule.permission, p))) {
    throw Errors.validation(`Mẫu ${rule.permission} không khớp quyền nào trong sổ quyền`, { reason: 'AUTHZ_PERM_UNKNOWN', permission: rule.permission });
  }
}

/** Vai gốc của vai riêng: có trong sổ, không phải vai quản trị (Cấm không áp cho vai quản trị — D-AUTH-14), người tạo giữ mọi quyền của nó. */
function checkBaseRole(auth: AuthContext, baseRole: string): void {
  if (!isKnownRole(baseRole)) throw Errors.validation(`Vai gốc ${baseRole} không có trong sổ vai`, { field: 'baseRole' });
  if (ADMIN_ROLES.has(baseRole)) throw Errors.validation(`Vai gốc không được là vai quản trị (${baseRole})`, { field: 'baseRole' });
  assertHolds(auth, rolePermissions(baseRole), `Vai gốc ${baseRole}`);
}

async function insertRules(tx: Db, tenantId: string, roleId: string, actor: string, rules: readonly z.infer<typeof RuleIn>[]): Promise<string[]> {
  // [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 — trần hạn mức của người cấp: luật Cho không mang hạn mức ⇒ cấp không giới hạn
  await assertApprovalCap(tx, tenantId, userOf(actor), rules.filter((r) => r.effect === 'allow').map((r) => r.permission), null, 'Luật Cho');
  const ids: string[] = [];
  for (const r of rules) {
    const dup = await sql<{ id: string }>`SELECT id::text FROM tenant_role_rules WHERE tenant_role_id = ${roleId} AND permission = ${r.permission} AND effect = ${r.effect} AND removed_at IS NULL`.execute(tx);
    if (dup.rows.length) throw Errors.conflict(`Luật ${r.effect} ${r.permission} đã có (luật ${dup.rows[0]!.id})`, { reason: 'DB_UNIQUE_VIOLATION', permission: r.permission, effect: r.effect });
    const row = await sql<{ id: string }>`INSERT INTO tenant_role_rules (tenant_id, tenant_role_id, permission, effect, note, created_by)
      VALUES (${tenantId}, ${roleId}, ${r.permission}, ${r.effect}, ${r.note ?? null}, ${actor}) RETURNING id::text`.execute(tx);
    ids.push(row.rows[0]!.id);
  }
  return ids;
}

/** Một ô của ma trận: vai có quyền không, từ đâu (vai hệ thống / vai gốc / luật Cho), bị luật Cấm nào chặn. Dùng chung cho core.roles.get và core.roles.matrix. */
// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5d-2c (open-silk #577) — tách từ roleDetail để core.roles.matrix tính cùng một cách
function matrixCell(r: Resolved, g: Awaited<ReturnType<typeof grantsOf>>, key: string): { granted: boolean; from: 'role' | 'base' | 'allow' | null; deniedBy: string | null } {
  const deniedBy = g.grants.has(key) ? g.deny.find((p) => matchPattern(p, key)) ?? null : null;
  const from = !g.grants.has(key) ? null : r.type === 'system' ? 'role' as const : g.base.has(key) ? 'base' as const : 'allow' as const;
  return { granted: g.grants.has(key) && !deniedBy, from, deniedBy };
}

async function roleDetail(tx: Db, tenantId: string, r: Resolved): Promise<z.infer<typeof RoleDetail>> {
  const counts = await holderCounts(tx, tenantId);
  const rules = r.type === 'tenant' ? await activeRules(tx, tenantId, r.row.id) : [];
  const g = await grantsOf(tx, tenantId, r);
  const matrix = codePermissions().map((d) => ({ key: d.key, label: d.label, module: d.module, risk: d.risk === 'high' ? 'high' as const : 'low' as const, ...matrixCell(r, g, d.key) }));
  return {
    ...summarize(r, counts),
    rules: rules.map((x) => ({ id: x.id, permission: x.permission, effect: x.effect, note: x.note, createdBy: x.created_by, createdAt: iso(x.created_at) })),
    permissions: matrix,
  };
}

/* ── core.roles.list / get / permissions ── */

/**
 * Action `core.roles.list`: list system roles and the tenant's own roles (including archived) with holder and active assignment counts.
 * @bizcity-role GRD
 */
export const rolesListAction = defineAction({
  id: 'core.roles.list', title: 'Danh sách vai', tags: ['roles'],
  description: 'Vai hệ thống (sổ code, kèm app) và vai riêng của đơn vị (kể cả đã ngừng dùng), kèm số người giữ và số lần gán còn hiệu lực (bizcity_users@1 §16.2).',
  permission: 'users:write', effect: 'read', idempotency: 'natural',
  input: z.object({}),
  output: z.object({ roles: z.array(RoleSummary) }),
  expose: { http: { method: 'GET', path: '/api/v1/roles' }, mcp: false, ai: 'deny' },
  async handler(ctx) {
    const tx = ctx.data.tx as unknown as Db;
    const counts = await holderCounts(tx, ctx.tenant.id);
    const tenant = (await sql<TenantRoleRow>`SELECT id::text, code, label, kind, base_role, is_active, version, created_by, created_at FROM tenant_roles
      WHERE tenant_id = ${ctx.tenant.id} ORDER BY is_active DESC, code`.execute(tx)).rows;
    const system = listRoles().sort((a, b) => a.key.localeCompare(b.key)).map((d) => summarize({ type: 'system', key: d.key, label: d.label, app: d.app, admin: ADMIN_ROLES.has(d.key) }, counts));
    return { roles: [...system, ...tenant.filter((t) => !isKnownRole(t.code)).map((row) => summarize({ type: 'tenant', key: row.code, row }, counts))] };
  },
});

/**
 * Action `core.roles.get`: return one role with its active rules and permission matrix (source and risk per permission); NOT_FOUND if unknown.
 * @bizcity-role GRD
 */
export const rolesGetAction = defineAction({
  id: 'core.roles.get', title: 'Xem vai', tags: ['roles'],
  description: 'Một vai kèm ma trận quyền (từ vai gốc / Cho / Cấm, rủi ro) và luật đang áp dụng.',
  permission: 'users:write', effect: 'read', idempotency: 'natural',
  input: z.object({ key: ROLE_KEY_PARAM }),
  output: RoleDetail,
  expose: { http: { method: 'GET', path: '/api/v1/roles/:key' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.NOT_FOUND],
  async handler(ctx, { key }) {
    const tx = ctx.data.tx as unknown as Db;
    const r = await resolveRole(tx, ctx.tenant.id, key);
    if (!r) throw Errors.notFound(`vai ${key}`);
    return roleDetail(tx, ctx.tenant.id, r);
  },
});

/**
 * Action `core.roles.permissions`: list the running permission registry (core and module permissions) with label, module, risk and implying permissions.
 * @bizcity-role GRD
 */
export const rolesPermissionsAction = defineAction({
  id: 'core.roles.permissions', title: 'Sổ quyền', tags: ['roles'],
  description: 'Sổ quyền đang chạy: quyền nền + quyền module đã đăng ký (khoá, nhãn, module, rủi ro, quyền gốc kéo theo).',
  permission: 'users:write', effect: 'read', idempotency: 'natural',
  input: z.object({}),
  output: z.object({ permissions: z.array(z.object({ key: z.string(), label: z.string(), module: z.string(), risk: z.enum(['low', 'high']), impliedBy: z.array(z.string()) }).strict()) }),
  expose: { http: { method: 'GET', path: '/api/v1/roles/permissions' }, mcp: false, ai: 'deny' },
  async handler() {
    return { permissions: codePermissions().map((d) => ({ key: d.key, label: d.label, module: d.module, risk: d.risk === 'high' ? 'high' as const : 'low' as const, impliedBy: [...(d.impliedBy ?? [])] })) };
  },
});

// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5d-2c (open-silk #577) — ma trận quyền × vai cho Role Editor (thay GET /api/v1/roles/matrix của app)
const MatrixCell = z.object({ granted: z.boolean(), from: z.enum(['role', 'base', 'allow']).nullable(), deniedBy: z.string().nullable() }).strict();
/**
 * Action `core.roles.matrix`: every registered permission against every role, with whether it is granted, its source and any denying rule.
 * @bizcity-role GRD
 */
export const rolesMatrixAction = defineAction({
  id: 'core.roles.matrix', title: 'Ma trận quyền × vai', tags: ['roles'],
  description: 'Mọi quyền trong sổ × mọi vai (vai hệ thống + vai riêng của đơn vị): ô = có quyền không, nguồn (role = vai hệ thống, base = vai gốc, allow = luật Cho), luật Cấm chặn nó. '
    + 'Cùng bộ tính với core.roles.get. Vai riêng đã ngừng dùng chỉ có khi includeArchived = 1 (ô vẫn tính theo luật, vai đó không cấp gì khi còn ngừng).',
  permission: 'users:write', effect: 'read', idempotency: 'natural',
  input: z.object({ includeArchived: queryBool.describe('1 = kèm vai riêng đã ngừng dùng') }),
  output: z.object({
    roles: z.array(RoleSummary),
    permissions: z.array(z.object({ key: z.string(), label: z.string(), module: z.string(), risk: z.enum(['low', 'high']), cells: z.record(z.string(), MatrixCell) }).strict()),
  }),
  expose: { http: { method: 'GET', path: '/api/v1/roles/matrix' }, mcp: false, ai: 'deny' },
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    const t = ctx.tenant.id;
    const archived = input.includeArchived === true;
    const counts = await holderCounts(tx, t);
    const tenantRows = (await sql<TenantRoleRow>`SELECT id::text, code, label, kind, base_role, is_active, version, created_by, created_at FROM tenant_roles
      WHERE tenant_id = ${t} AND (is_active OR ${archived}) ORDER BY is_active DESC, code`.execute(tx)).rows.filter((row) => !isKnownRole(row.code));
    const resolved: Resolved[] = [
      ...listRoles().sort((a, b) => a.key.localeCompare(b.key)).map((d): Resolved => ({ type: 'system', key: d.key, label: d.label, app: d.app, admin: ADMIN_ROLES.has(d.key) })),
      ...tenantRows.map((row): Resolved => ({ type: 'tenant', key: row.code, row })),
    ];
    const grants = await Promise.all(resolved.map((r) => grantsOf(tx, t, r)));
    return {
      roles: resolved.map((r) => summarize(r, counts)),
      permissions: codePermissions().map((d) => ({
        key: d.key, label: d.label, module: d.module, risk: d.risk === 'high' ? 'high' as const : 'low' as const,
        cells: Object.fromEntries(resolved.map((r, i) => [r.key, matrixCell(r, grants[i]!, d.key)])),
      })),
    };
  },
});

/* ── core.roles.create / update / archive ── */

const Reason = z.string().trim().min(3).max(500);

/**
 * Action `core.roles.create`: create a tenant role `r-<slug>` of kind job / privilege / restriction with optional non-admin base role and allow / deny rules.
 * @bizcity-role GRD DAT
 */
export const rolesCreateAction = defineAction({
  id: 'core.roles.create', title: 'Tạo vai', tags: ['roles'],
  description: 'Tạo vai riêng của đơn vị `r-<slug>`: loại job · privilege · restriction, vai gốc (không phải vai quản trị), luật Cho / Cấm ban đầu. Không cấp được quyền mình không có.',
  permission: 'users:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({
    code: z.string().regex(TENANT_ROLE_CODE_RE).describe('Mã vai riêng r-<slug>, chữ thường không dấu, ≤ 40 ký tự'),
    label: z.string().trim().min(1).max(120),
    kind: z.enum(['job', 'privilege', 'restriction']),
    baseRole: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/).optional().describe('Vai hệ thống làm gốc (không phải vai quản trị); restriction không có gốc'),
    rules: z.array(RuleIn).max(200).optional(),
    reason: Reason.optional(),
  }),
  output: RoleDetail,
  expose: { http: { method: 'POST', path: '/api/v1/roles', status: 201 }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.VALIDATION, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT],
  evidence: { objectType: 'role', objectId: (_i, o) => o.key },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    if (isKnownRole(input.code)) throw Errors.conflict(`Mã ${input.code} trùng vai hệ thống`, { field: 'code' });
    if (input.kind === 'restriction' && input.baseRole) throw Errors.validation('Vai loại restriction chỉ để Cấm — không có vai gốc', { field: 'baseRole' });
    if (input.baseRole) checkBaseRole(me, input.baseRole);
    if (input.baseRole) await assertApprovalCap(tx, tenantId, me.userId, rolePermissions(input.baseRole), null, `Vai gốc ${input.baseRole}`); // [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 — trần hạn mức của người cấp
    for (const r of input.rules ?? []) checkRule(me, input.kind, r);
    if (await findTenantRole(tx, tenantId, input.code)) throw Errors.conflict(`Mã vai ${input.code} đã có trong đơn vị`, { reason: 'DB_UNIQUE_VIOLATION', field: 'code' });
    const row = await sql<{ id: string }>`INSERT INTO tenant_roles (tenant_id, code, label, kind, base_role, created_by)
      VALUES (${tenantId}, ${input.code}, ${input.label}, ${input.kind}, ${input.baseRole ?? null}, ${me.actor}) RETURNING id::text`.execute(tx);
    const ruleIds = await insertRules(tx, tenantId, row.rows[0]!.id, me.actor, input.rules ?? []);
    ctx.evidence.note('ruleIds', ruleIds);
    forgetAllRoles(ctx);
    await ctx.events.emit('core.role.changed', { key: input.code, change: 'created', version: 1 }, { subject: `role:${input.code}` });
    const r = await resolveRole(tx, tenantId, input.code);
    return roleDetail(tx, tenantId, r!);
  },
});

/** Vai sửa được: vai riêng còn dùng; vai hệ thống chỉ đổi bằng PR (R-USER-15). */
async function editableRole(tx: Db, tenantId: string, key: string, what: string): Promise<TenantRoleRow> {
  const r = await resolveRole(tx, tenantId, key, true);
  if (!r) throw Errors.notFound(`vai ${key}`);
  if (r.type === 'system') throw Errors.conflict(`${r.label} (${key}) là vai hệ thống của app — chỉ đổi bằng bản phát hành, không ${what} ở đơn vị`, { field: 'key', system: true });
  return r.row;
}

/**
 * Action `core.roles.update`: rename a tenant role and add or remove allow / deny rules, bumping its version; stale `version` yields CONFLICT.
 * @bizcity-role GRD DAT
 */
export const rolesUpdateAction = defineAction({
  id: 'core.roles.update', title: 'Sửa vai', tags: ['roles'],
  description: 'Đổi tên vai riêng; thêm / gỡ luật Cho / Cấm (gỡ ghi người + lý do). Mỗi lần lưu version + 1 ⇒ phân quyền của đơn vị tính lại ở yêu cầu kế tiếp.',
  permission: 'users:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({
    key: ROLE_KEY_PARAM,
    version: z.number().int().min(1).optional().describe('Phiên bản đang xem; khác bản hiện tại ⇒ CONFLICT VERSION_STALE'),
    label: z.string().trim().min(1).max(120).optional(),
    addRules: z.array(RuleIn).max(200).optional(),
    removeRules: z.array(z.object({ ruleId: z.string().regex(/^[0-9]{1,18}$/), reason: Reason })).max(200).optional(),
    reason: Reason.optional(),
  }),
  output: RoleDetail,
  expose: { http: { method: 'PATCH', path: '/api/v1/roles/:key' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.VALIDATION, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT, ERROR_CODES.NOT_FOUND],
  evidence: { objectType: 'role', objectId: (i) => i.key },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    const role = await editableRole(tx, tenantId, input.key, 'sửa');
    if (!role.is_active) throw Errors.conflict(`Vai ${role.code} đã ngừng dùng — không sửa được`, { field: 'key' });
    if (input.version !== undefined && input.version !== Number(role.version)) throw Errors.conflict(`Vai đã đổi (phiên bản ${role.version}, bạn gửi ${input.version}) — tải lại rồi sửa`, { reason: 'VERSION_STALE', version: Number(role.version) });
    if (input.label === undefined && !input.addRules?.length && !input.removeRules?.length) throw Errors.validation('Không có gì để sửa (label, addRules hoặc removeRules)');
    const removed: string[] = [];
    for (const rm of input.removeRules ?? []) {
      const rule = (await sql<{ id: string; permission: string; effect: string; removed_at: Date | null }>`SELECT id::text, permission, effect, removed_at FROM tenant_role_rules
        WHERE tenant_id = ${tenantId} AND tenant_role_id = ${role.id} AND id = ${rm.ruleId} FOR UPDATE`.execute(tx)).rows[0];
      if (!rule) throw Errors.notFound(`luật ${rm.ruleId} của vai ${role.code}`);
      if (rule.removed_at) throw Errors.conflict(`Luật ${rm.ruleId} đã gỡ`, { ruleId: rm.ruleId });
      // Gỡ Cho = thu bớt; gỡ Cấm = mở lại quyền ⇒ người gỡ phải tự có các quyền mẫu Cấm đang chặn (không dùng gỡ Cấm để cấp cái mình không có).
      if (rule.effect === 'deny') assertHolds(me, knownPermissions().filter((p) => matchPattern(rule.permission, p)), `Gỡ luật Cấm ${rule.permission}`);
      if (rule.effect === 'deny') await assertApprovalCap(tx, tenantId, me.userId, knownPermissions().filter((p) => matchPattern(rule.permission, p)), null, `Gỡ luật Cấm ${rule.permission}`); // [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 — trần hạn mức của người cấp
      await sql`UPDATE tenant_role_rules SET removed_by = ${me.actor}, removed_at = now(), remove_reason = ${rm.reason} WHERE tenant_id = ${tenantId} AND id = ${rm.ruleId}`.execute(tx);
      removed.push(rm.ruleId);
    }
    for (const r of input.addRules ?? []) checkRule(me, role.kind, r);
    const added = await insertRules(tx, tenantId, role.id, me.actor, input.addRules ?? []);
    await sql`UPDATE tenant_roles SET label = ${input.label ?? role.label}, version = version + 1, updated_by = ${me.actor}, updated_at = now()
      WHERE tenant_id = ${tenantId} AND id = ${role.id}`.execute(tx);
    ctx.evidence.note('ruleIds', added); ctx.evidence.note('removedRuleIds', removed); ctx.evidence.note('version', Number(role.version) + 1);
    forgetAllRoles(ctx);
    await ctx.events.emit('core.role.changed', { key: role.code, change: 'updated', version: Number(role.version) + 1, added: added.length, removed: removed.length }, { subject: `role:${role.code}` });
    return roleDetail(tx, tenantId, { type: 'tenant', key: role.code, row: (await findTenantRole(tx, tenantId, role.code))! });
  },
});

/**
 * Action `core.roles.archive`: deactivate a tenant role (assignments kept but grant nothing), never delete; idempotent when already archived.
 * @bizcity-role GRD DAT
 */
export const rolesArchiveAction = defineAction({
  id: 'core.roles.archive', title: 'Ngừng dùng vai', tags: ['roles'],
  description: 'Ngừng dùng vai riêng (is_active = false): lần gán còn giữ để tra cứu nhưng không cấp quyền nào; không xoá. Gọi lại khi đã ngừng: không đổi gì.',
  permission: 'users:write', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ key: ROLE_KEY_PARAM, reason: Reason }),
  output: RoleDetail,
  expose: { http: { method: 'POST', path: '/api/v1/roles/:key/archive' }, mcp: false, ai: 'deny', destructive: true },
  errors: [ERROR_CODES.CONFLICT, ERROR_CODES.NOT_FOUND],
  evidence: { objectType: 'role', objectId: (i) => i.key },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    const role = await editableRole(tx, tenantId, input.key, 'ngừng dùng');
    if (role.is_active) {
      await sql`UPDATE tenant_roles SET is_active = false, version = version + 1, updated_by = ${me.actor}, updated_at = now() WHERE tenant_id = ${tenantId} AND id = ${role.id}`.execute(tx);
      forgetAllRoles(ctx);
      await ctx.events.emit('core.role.changed', { key: role.code, change: 'archived', version: Number(role.version) + 1 }, { subject: `role:${role.code}` });
    } else {
      ctx.evidence.note('alreadyArchived', true);
    }
    return roleDetail(tx, tenantId, { type: 'tenant', key: role.code, row: (await findTenantRole(tx, tenantId, role.code))! });
  },
});

// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5d-2c (open-silk #577) — dùng lại vai riêng đã ngừng (app bỏ công tắc isActive riêng). Lý do bắt buộc; bằng chứng như archive; người dùng lại phải giữ mọi quyền vai cấp (chống leo thang).
/**
 * Action `core.roles.restore`: reactivate an archived tenant role; the caller must hold every permission it grants and give a reason.
 * @bizcity-role GRD DAT
 */
export const rolesRestoreAction = defineAction({
  id: 'core.roles.restore', title: 'Dùng lại vai', tags: ['roles'],
  description: 'Dùng lại vai riêng đã ngừng (is_active = true): lần gán còn giữ lại cấp quyền ngay. Người thao tác phải tự có mọi quyền vai cấp. Gọi lại khi vai đang dùng: không đổi gì.',
  permission: 'users:write', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ key: ROLE_KEY_PARAM, reason: Reason }),
  output: RoleDetail,
  expose: { http: { method: 'POST', path: '/api/v1/roles/:key/restore' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.CONFLICT, ERROR_CODES.NOT_FOUND, ERROR_CODES.FORBIDDEN],
  evidence: { objectType: 'role', objectId: (i) => i.key },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    const role = await editableRole(tx, tenantId, input.key, 'dùng lại');
    if (!role.is_active) {
      const g = await grantsOf(tx, tenantId, { type: 'tenant', key: role.code, row: role });
      assertHolds(me, g.grants, `Vai ${role.code}`);
      await assertApprovalCap(tx, tenantId, me.userId, g.grants, null, `Vai ${role.code}`); // [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 — trần hạn mức của người cấp
      await sql`UPDATE tenant_roles SET is_active = true, version = version + 1, updated_by = ${me.actor}, updated_at = now() WHERE tenant_id = ${tenantId} AND id = ${role.id}`.execute(tx);
      forgetAllRoles(ctx);
      await ctx.events.emit('core.role.changed', { key: role.code, change: 'restored', version: Number(role.version) + 1 }, { subject: `role:${role.code}` });
    } else {
      ctx.evidence.note('alreadyActive', true);
    }
    return roleDetail(tx, tenantId, { type: 'tenant', key: role.code, row: (await findTenantRole(tx, tenantId, role.code))! });
  },
});

/* ── core.roles.assign / revoke ── */

const PURPOSE = z.enum(['operate', 'approve', 'report', 'export']);
const DATE = z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);

/**
 * Action `core.roles.assign`: assign a system or tenant role to a user for a scope, purpose, validity window and reason; high-risk roles require password step-up.
 * @bizcity-role GRD DAT
 */
export const rolesAssignAction = defineAction({
  id: 'core.roles.assign', title: 'Gán vai', tags: ['roles'],
  description: 'Gán vai hệ thống hoặc vai riêng cho một người × phạm vi (đơn vị / chi nhánh / kho / tổ chức) × mục đích × hiệu lực × lý do. Vai có quyền rủi ro cao ⇒ xác thực lại (R-USER-29). Gán lại đúng dòng đang mở: trả dòng cũ, không thêm.',
  permission: 'users:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'], secretInput: true,
  input: z.object({
    id: z.string().regex(/^[0-9]{1,18}$/).describe('Người được gán'),
    role: ROLE_KEY_PARAM,
    scope: z.object({ type: z.enum(['tenant', 'branch', 'warehouse', 'org_unit']), id: z.string().regex(/^[1-9][0-9]{0,17}$/).optional() }).optional()
      .describe('Mặc định cả đơn vị. Chi nhánh / kho / tổ chức: lưu và hiện đúng; cấp quyền ở đâu do bộ giải phạm vi quyết định (Q-U-11)'),
    purpose: PURPOSE.optional(),
    validFrom: DATE.optional().describe('Mặc định hôm nay (giờ Việt Nam)'),
    validTo: DATE.optional(),
    // [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — giờ phút (ISO 8601 có múi giờ); không đi cùng ngày cùng đầu mút.
    validFromAt: z.string().datetime({ offset: true }).optional().describe('Bắt đầu đúng giờ phút — không gửi kèm validFrom'),
    validUntil: z.string().datetime({ offset: true }).optional().describe('Hết hiệu lực đúng giờ phút (17:00 thì 17:00 đã hết) — không gửi kèm validTo'),
    // [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3)
    amountMax: z.number().positive().max(1e15).optional().describe('Hạn mức duyệt của lần gán này (chỉ quyền duyệt chứng từ); bỏ trống = không giới hạn thêm'),
    reason: Reason,
    confirmPassword: z.string().max(1024).optional().describe('Mật khẩu của người gán — chỉ cần khi vai có quyền rủi ro cao và phiên chưa xác thực lại trong 10 phút'),
  }),
  output: AssignmentOut,
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/roles', status: 201 }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.VALIDATION, ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT, ERROR_CODES.NOT_FOUND],
  evidence: { objectType: 'role-assignment', objectId: (_i, o) => o.id },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    const target = await targetUser(tx, tenantId, me, input.id);
    const r = await resolveRole(tx, tenantId, input.role);
    if (!r) throw Errors.notFound(`vai ${input.role}`);
    if (r.type === 'tenant' && !r.row.is_active) throw Errors.conflict(`Vai ${r.key} đã ngừng dùng — không gán mới được`, { field: 'role' });
    const scopeType = input.scope?.type ?? 'tenant';
    const scopeId = scopeType === 'tenant' ? null : input.scope?.id ?? null;
    if (scopeType === 'tenant' && input.scope?.id) throw Errors.validation('Phạm vi cả đơn vị không có id', { field: 'scope.id' });
    if (scopeType !== 'tenant' && !scopeId) throw Errors.validation(`Phạm vi ${scopeType} cần id`, { field: 'scope.id' });
    if (scopeId && scopeCheck && !(await scopeCheck(tx, tenantId, scopeType as Exclude<RoleScopeType, 'tenant'>, scopeId))) throw Errors.notFound(`${scopeType} ${scopeId} của đơn vị`);
    const purpose = input.purpose ?? 'operate';
    // [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — cột ngày suy từ giờ phút (cửa sổ ngoài, giờ Việt Nam).
    if (input.validFromAt && input.validFrom) throw Errors.validation('Chỉ gửi validFrom hoặc validFromAt', { field: 'validFromAt' });
    if (input.validUntil && input.validTo) throw Errors.validation('Chỉ gửi validTo hoặc validUntil', { field: 'validUntil' });
    const fromAt = input.validFromAt ? new Date(input.validFromAt) : null;
    const until = input.validUntil ? new Date(input.validUntil) : null;
    if (until && until.getTime() <= Math.max(Date.now(), fromAt?.getTime() ?? 0)) throw Errors.validation('validUntil phải sau bây giờ và sau validFromAt', { field: 'validUntil' });
    const vnDay = (d: Date): string => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
    const from = fromAt ? vnDay(fromAt) : input.validFrom ?? todayVn();
    const to = until ? vnDay(new Date(until.getTime() - 1)) : input.validTo ?? null;
    if (to && to < from) throw Errors.validation('Ngày hết hiệu lực phải từ ngày bắt đầu (mặc định hôm nay) trở đi', { field: until ? 'validUntil' : 'validTo' });
    // Chống leo thang: người gán giữ mọi quyền vai cấp, và mọi quyền người được gán đang có (R-USER-34).
    const g = await grantsOf(tx, tenantId, r);
    assertHolds(me, g.grants, `Vai ${r.key}`);
    assertHolds(me, await userPermissions(tx, target.role, target.id), 'Người được gán');
    await assertApprovalCap(tx, tenantId, me.userId, g.grants, input.amountMax ?? null, `Vai ${r.key}`); // [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 — trần hạn mức của người cấp
    const roleCol = r.type === 'system' ? r.key : null;
    const tenantRoleId = r.type === 'tenant' ? r.row.id : null;
    const open = (await sql<{ id: string; ended: boolean; amount_max: string | null }>`SELECT a.id::text, a.amount_max::text, NOT ${assignmentNotEnded} AS ended FROM user_role_assignments a
      WHERE a.tenant_id = ${tenantId} AND a.user_id = ${target.id} AND a.role IS NOT DISTINCT FROM ${roleCol} AND a.tenant_role_id IS NOT DISTINCT FROM ${tenantRoleId}::bigint
        AND a.scope_type = ${scopeType} AND a.scope_id IS NOT DISTINCT FROM ${scopeId}::bigint AND a.purpose = ${purpose} AND a.revoked_at IS NULL FOR UPDATE`.execute(tx)).rows[0];
    if (open && !open.ended) {
      // [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3) — không im lặng giữ hạn mức cũ khi người gán gửi số khác
      if ((decimalFromDb(open.amount_max) ?? null) !== (input.amountMax ?? null)) throw Errors.conflict('Đang có lần gán này với hạn mức khác — thu hồi rồi gán lại', { field: 'amountMax' });
      ctx.evidence.note('existing', open.id);
      return { ...assignmentOut((await loadAssignment(tx, tenantId, open.id))!), created: false };
    }
    if (r.type === 'system' && target.role === r.key && scopeType === 'tenant' && purpose === 'operate') throw Errors.conflict(`${r.key} đã là vai chính của người này`, { field: 'role' });
    if ([...g.grants].some(isHighPermission)) await stepUp(tx, me, input.confirmPassword);
    // [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — dòng đã hết hạn không được chặn lần gán mới: thu hồi nó (chỉ mục user_role_assignments_open_uq) rồi thêm dòng.
    if (open) {
      await sql`UPDATE user_role_assignments SET revoked_by = ${me.actor}, revoked_at = now(), revoke_reason = 'Hết hạn, gán lại' WHERE tenant_id = ${tenantId} AND id = ${open.id}`.execute(tx);
      ctx.evidence.note('expiredRevoked', open.id);
    }
    const row = await sql<{ id: string }>`INSERT INTO user_role_assignments (tenant_id, user_id, role, tenant_role_id, scope_type, scope_id, purpose, valid_from, valid_to, reason, granted_by, valid_from_at, valid_until, amount_max)
      VALUES (${tenantId}, ${target.id}, ${roleCol}, ${tenantRoleId}::bigint, ${scopeType}, ${scopeId}::bigint, ${purpose}, ${from}::date, ${to}::date, ${input.reason}, ${me.actor}, ${fromAt}, ${until}, ${input.amountMax ?? null})
      RETURNING id::text`.execute(tx);
    const id = row.rows[0]!.id;
    forgetRoles(target.id, ctx);
    await ctx.events.emit('core.role.assigned', { assignmentId: id, userId: target.id, role: r.key, scope: { type: scopeType, ...(scopeId ? { id: scopeId } : {}) }, purpose, validFrom: from, validTo: to, ...(fromAt ? { validFromAt: fromAt.toISOString() } : {}), ...(until ? { validUntil: until.toISOString() } : {}) }, { subject: `user:${target.id}` });
    return { ...assignmentOut((await loadAssignment(tx, tenantId, id))!), created: true };
  },
});

/** Còn ít nhất một người quản trị hoạt động ở phạm vi cả đơn vị (vai chính quản trị, hoặc lần gán quản trị tenant · operate còn hiệu lực) nếu bỏ dòng `exceptAssignment`. */
async function otherAdminsExist(tx: Db, tenantId: string, exceptAssignment: string): Promise<boolean> {
  const admins = [...ADMIN_ROLES];
  // Hai lời gọi thu hồi song song (mỗi lời gọi bỏ một quản trị cuối) không cùng qua được: khoá giao dịch theo đơn vị.
  await sql`SELECT pg_advisory_xact_lock(hashtext(${`core.roles.admins:${tenantId}`}))`.execute(tx);
  const r = await sql<{ n: number }>`SELECT count(*)::int AS n FROM users u WHERE u.tenant_id = ${tenantId} AND u.is_active AND (
      u.role = ANY(${admins}::text[]) OR EXISTS (SELECT 1 FROM user_role_assignments a WHERE a.tenant_id = u.tenant_id AND a.user_id = u.id AND a.id <> ${exceptAssignment}::bigint
        AND a.revoked_at IS NULL AND a.role = ANY(${admins}::text[]) AND a.scope_type = 'tenant' AND a.purpose = 'operate'
        AND ${assignmentInWindow}))`.execute(tx);
  return Number(r.rows[0]?.n ?? 0) > 0;
}

/**
 * Action `core.roles.revoke`: revoke one role assignment with a reason without editing the old row; refuses to remove the tenant's last administrator.
 * @bizcity-role GRD DAT
 */
export const rolesRevokeAction = defineAction({
  id: 'core.roles.revoke', title: 'Thu hồi vai', tags: ['roles'],
  description: 'Thu hồi một lần gán (revoked_* + lý do ≥ 3 ký tự; không sửa dòng cũ). Không thu hồi được người quản trị cuối cùng của đơn vị. Gọi lại khi đã thu hồi: không đổi gì.',
  permission: 'users:write', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ id: z.string().regex(/^[0-9]{1,18}$/), assignmentId: z.string().regex(/^[0-9]{1,18}$/), reason: Reason }),
  output: AssignmentOut,
  expose: { http: { method: 'POST', path: '/api/v1/users/:id/roles/:assignmentId/revoke' }, mcp: false, ai: 'deny', destructive: true },
  errors: [ERROR_CODES.FORBIDDEN, ERROR_CODES.CONFLICT, ERROR_CODES.NOT_FOUND],
  evidence: { objectType: 'role-assignment', objectId: (i) => i.assignmentId },
  async handler(ctx, input) {
    const me = caller(ctx);
    const tx = ctx.data.tx as unknown as Db;
    const tenantId = ctx.tenant.id;
    const target = await targetUser(tx, tenantId, me, input.id);
    const row = await loadAssignment(tx, tenantId, input.assignmentId, true);
    if (!row || row.user_id !== target.id) throw Errors.notFound(`lần gán ${input.assignmentId} của người dùng ${target.id}`);
    if (row.revoked_at) {
      ctx.evidence.note('alreadyRevoked', true);
      return { ...assignmentOut(row), alreadyRevoked: true };
    }
    const r: Resolved | undefined = row.role
      ? (isKnownRole(row.role) ? { type: 'system', key: row.role, label: roleDef(row.role)!.label, app: roleDef(row.role)!.app, admin: ADMIN_ROLES.has(row.role) } : undefined)
      : { type: 'tenant', key: row.code!, row: (await findTenantRole(tx, tenantId, row.code!))! };
    // Vai hệ thống đã gỡ khỏi sổ (app bỏ vai): không còn cấp gì ⇒ thu hồi không cần giữ quyền của nó.
    if (r) assertHolds(me, (await grantsOf(tx, tenantId, r)).grants, `Vai ${r.key}`);
    assertHolds(me, await userPermissions(tx, target.role, target.id), 'Người bị thu hồi');
    if (row.role && ADMIN_ROLES.has(row.role) && row.scope_type === 'tenant' && row.purpose === 'operate' && !(await otherAdminsExist(tx, tenantId, row.id))) {
      throw Errors.conflict('Đây là người quản trị cuối cùng của đơn vị — gán quản trị cho người khác trước khi thu hồi', { reason: 'AUTHZ_LAST_OWNER' });
    }
    await sql`UPDATE user_role_assignments SET revoked_by = ${me.actor}, revoked_at = now(), revoke_reason = ${input.reason} WHERE tenant_id = ${tenantId} AND id = ${row.id}`.execute(tx);
    forgetRoles(target.id, ctx);
    await ctx.events.emit('core.role.revoked', { assignmentId: row.id, userId: target.id, role: row.role ?? row.code }, { subject: `user:${target.id}` });
    return assignmentOut((await loadAssignment(tx, tenantId, row.id))!);
  },
});

/* ── core.roles.history ── */

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const TIME = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/;
const HISTORY_KINDS = ['assigned', 'revoked', 'rule_added', 'rule_removed', 'role_created', 'role_updated', 'role_archived', 'primary_role_changed'] as const;
const ROLE_KEY_STD = /^([a-z][a-z0-9_]{1,39}|r-[a-z0-9][a-z0-9-]{0,59})$/;

/**
 * `RoleHistoryItem` của schema/users/auth.schema.json (additionalProperties false + điều kiện theo `kind`). `roleKey` thả lỏng cho mã vai riêng cũ của app
 * (`ke-toan-kho`) ở đầu ra action; vector chuẩn chạy bản chặt (`roleHistoryItemSchema(true)`).
 * @bizcity-role CTR GRD
 */
export function roleHistoryItemSchema(strictRoleKey = false) {
  const roleKey = strictRoleKey ? z.string().regex(ROLE_KEY_STD) : z.string().min(1).max(60);
  return z.object({
    id: z.string().regex(ID), at: z.string().regex(TIME), kind: z.enum(HISTORY_KINDS), source: z.enum(['user_role_assignments', 'tenant_role_rules', 'audit_logs']),
    actor: z.object({ kind: z.enum(['user', 'system']), id: z.string().regex(ID), name: z.string().max(160).optional() }).strict(),
    userId: z.string().regex(ID).optional(), role: roleKey.optional(), previousRole: roleKey.optional(),
    scope: z.object({ type: z.enum(['tenant', 'branch', 'warehouse', 'org_unit']), id: z.string().regex(ID).optional() }).strict().optional(),
    purpose: PURPOSE.optional(), validFrom: z.string().regex(TIME).optional(), validTo: z.string().regex(TIME).optional(),
    permission: z.string().regex(/^[a-z][a-z0-9-]*:([a-z0-9*][a-z0-9-]*|\*)$|^\*$/).optional(), effect: z.enum(['allow', 'deny']).optional(),
    reason: z.string().min(3).max(500).optional(), receipt: z.string().min(1).max(200).optional(),
  }).strict().superRefine((v, c) => {
    const need = (ok: boolean, msg: string) => { if (!ok) c.addIssue({ code: 'custom', message: msg }); };
    if (['assigned', 'revoked', 'rule_removed'].includes(v.kind)) need(v.reason !== undefined, `${v.kind} cần reason`);
    if (['assigned', 'revoked', 'primary_role_changed'].includes(v.kind)) need(v.userId !== undefined && v.role !== undefined, `${v.kind} cần userId + role`);
    if (v.kind === 'assigned') need(v.scope !== undefined && v.purpose !== undefined && v.validFrom !== undefined, 'assigned cần scope + purpose + validFrom');
    if (v.kind === 'rule_added' || v.kind === 'rule_removed') need(v.role !== undefined && v.permission !== undefined && v.effect !== undefined, `${v.kind} cần role + permission + effect`);
  });
}
/**
 * One entry of the unified role history (assignments, revocations, rule changes, role edits), as defined by `roleHistoryItemSchema`.
 * @bizcity-role CTR GRD TRS
 */
export type RoleHistoryItem = z.infer<ReturnType<typeof roleHistoryItemSchema>>;

interface HistoryRow {
  hid: string; at: string; kind: RoleHistoryItem['kind']; source: RoleHistoryItem['source']; actor: string; user_id: string | null; role: string | null; prev_role: string | null;
  scope_type: RoleScopeType | null; scope_id: string | null; purpose: RoleHistoryItem['purpose'] | null; valid_from: string | null; valid_to: string | null;
  permission: string | null; effect: 'allow' | 'deny' | null; reason: string | null; receipt: string | null;
}

/** Con trỏ keyset (at, hid) giảm dần — at giữ đủ micro giây (chuỗi UTC của CSDL), không qua Date của JS. */
const encCursor = (at: string, hid: string): string => Buffer.from(JSON.stringify([at, hid]), 'utf8').toString('base64url');
function decCursor(c: string): [string, string] {
  try {
    const v = JSON.parse(Buffer.from(c, 'base64url').toString('utf8')) as unknown;
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && TIME.test(v[0]) && typeof v[1] === 'string' && ID.test(v[1])) return [v[0], v[1]];
  } catch { /* nuot-loi: con trỏ hỏng ⇒ báo VALIDATION bên dưới */ }
  throw Errors.validation('Con trỏ không hợp lệ — tải lại từ trang đầu', { field: 'cursor' });
}
const actorOf = (a: string): { kind: 'user' | 'system'; id: string } => {
  const m = /^user:([A-Za-z0-9_-]{1,64})$/.exec(a);
  return m ? { kind: 'user', id: m[1]! } : { kind: 'system', id: (a.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64) || 'system') };
};
const goodReason = (s: string | null): string | undefined => (s && s.trim().length >= 3 ? s.trim().slice(0, 500) : undefined);

/**
 * Action `core.roles.history`: paginated unified role history (assignments, revocations, rule and role changes) filtered by user, role, scope, kind and time.
 * @bizcity-role GRD TRS
 */
export const rolesHistoryAction = defineAction({
  id: 'core.roles.history', title: 'Lịch sử vai', tags: ['roles'],
  description: 'Lịch sử hợp nhất (RoleHistoryItem): gán / thu hồi (user_role_assignments), thêm / gỡ luật (tenant_role_rules), tạo / sửa / ngừng vai và đổi vai chính (audit_logs); mỗi dòng kèm biên nhận khi có. Lọc theo người, vai, phạm vi, loại, thời gian; con trỏ keyset mới nhất trước.',
  permission: 'users:write', effect: 'read', idempotency: 'natural',
  input: z.object({
    userId: z.string().regex(/^[0-9]{1,18}$/).optional(),
    role: ROLE_KEY_PARAM.optional(),
    scopeType: z.enum(['tenant', 'branch', 'warehouse', 'org_unit']).optional(),
    scopeId: z.string().regex(/^[1-9][0-9]{0,17}$/).optional(),
    kind: z.enum(HISTORY_KINDS).optional(),
    from: z.string().regex(TIME).optional().describe('Từ lúc (ISO UTC, gồm)'),
    to: z.string().regex(TIME).optional().describe('Tới lúc (ISO UTC, không gồm)'),
    cursor: z.string().max(400).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  }),
  output: z.object({ data: z.array(roleHistoryItemSchema()), meta: z.object({ nextCursor: z.string().nullable() }).strict() }),
  expose: { http: { method: 'GET', path: '/api/v1/roles/history' }, mcp: false, ai: 'deny' },
  errors: [ERROR_CODES.VALIDATION],
  async handler(ctx, input) {
    const tx = ctx.data.tx as unknown as Db;
    const t = ctx.tenant.id;
    const limit = input.limit ?? 50;
    const conds = [sql<boolean>`true`];
    if (input.userId) conds.push(sql<boolean>`h.user_id = ${input.userId}`);
    if (input.role) conds.push(sql<boolean>`h.role = ${input.role}`);
    if (input.scopeType) conds.push(sql<boolean>`h.scope_type = ${input.scopeType}`);
    if (input.scopeId) conds.push(sql<boolean>`h.scope_id = ${input.scopeId}`);
    if (input.kind) conds.push(sql<boolean>`h.kind = ${input.kind}`);
    if (input.from) conds.push(sql<boolean>`h.at >= ${input.from}::timestamptz`);
    if (input.to) conds.push(sql<boolean>`h.at < ${input.to}::timestamptz`);
    if (input.cursor) { const [at, hid] = decCursor(input.cursor); conds.push(sql<boolean>`(h.at, h.hid) < (${at}::timestamptz, ${hid}::text)`); }
    // Biên nhận: bằng chứng của runtime cùng giao dịch ⇒ cùng now() với cột thời điểm của dòng (granted_at / revoked_at / created_at / removed_at), cùng object_id.
    const ev = (obj: RawSql, actions: readonly string[], at: RawSql) => sql`(SELECT coalesce(l.hash, 'evidence-' || l.id) FROM audit_logs l
      WHERE l.tenant_id = ${t} AND l.object_id = ${obj} AND l.action IN (${sql.join([...actions])}) AND l.created_at = ${at} AND l.result_ok ORDER BY l.id LIMIT 1)`;
    const roleEv = ['core.roles.create', 'core.roles.update'] as const;
    const { rows } = await sql<HistoryRow>`
      SELECT to_char(h.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at, h.hid, h.kind, h.source, h.actor, h.user_id, h.role, h.prev_role, h.scope_type, h.scope_id, h.purpose,
             h.valid_from, h.valid_to, h.permission, h.effect, h.reason, h.receipt
        FROM (
          SELECT 'a' || a.id || '-g' AS hid, a.granted_at AS at, 'assigned' AS kind, 'user_role_assignments' AS source, a.granted_by AS actor, a.user_id::text AS user_id,
                 coalesce(a.role, tr.code) AS role, NULL::text AS prev_role, a.scope_type, a.scope_id::text AS scope_id, a.purpose,
                 coalesce(to_char(a.valid_from_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), a.valid_from::text || 'T00:00:00Z') AS valid_from,
                 coalesce(to_char(a.valid_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), a.valid_to::text || 'T00:00:00Z') AS valid_to,
                 NULL::text AS permission, NULL::text AS effect, a.reason, ${ev(sql`a.id::text`, ['core.roles.assign'], sql`a.granted_at`)} AS receipt
            FROM user_role_assignments a LEFT JOIN tenant_roles tr ON tr.id = a.tenant_role_id WHERE a.tenant_id = ${t}
          UNION ALL
          SELECT 'a' || a.id || '-r', a.revoked_at, 'revoked', 'user_role_assignments', a.revoked_by, a.user_id::text, coalesce(a.role, tr.code), NULL, a.scope_type, a.scope_id::text, a.purpose,
                 NULL, NULL, NULL, NULL, a.revoke_reason, ${ev(sql`a.id::text`, ['core.roles.revoke'], sql`a.revoked_at`)}
            FROM user_role_assignments a LEFT JOIN tenant_roles tr ON tr.id = a.tenant_role_id WHERE a.tenant_id = ${t} AND a.revoked_at IS NOT NULL
          UNION ALL
          SELECT 'r' || x.id || '-a', x.created_at, 'rule_added', 'tenant_role_rules', x.created_by, NULL, tr.code, NULL, NULL, NULL, NULL, NULL, NULL, x.permission, x.effect, x.note,
                 ${ev(sql`tr.code`, roleEv, sql`x.created_at`)}
            FROM tenant_role_rules x JOIN tenant_roles tr ON tr.id = x.tenant_role_id WHERE x.tenant_id = ${t}
          UNION ALL
          SELECT 'r' || x.id || '-x', x.removed_at, 'rule_removed', 'tenant_role_rules', x.removed_by, NULL, tr.code, NULL, NULL, NULL, NULL, NULL, NULL, x.permission, x.effect, x.remove_reason,
                 ${ev(sql`tr.code`, ['core.roles.update'], sql`x.removed_at`)}
            FROM tenant_role_rules x JOIN tenant_roles tr ON tr.id = x.tenant_role_id WHERE x.tenant_id = ${t} AND x.removed_at IS NOT NULL
          UNION ALL
          SELECT 'l' || l.id, l.created_at,
                 CASE l.action WHEN 'core.roles.create' THEN 'role_created' WHEN 'core.roles.update' THEN 'role_updated' WHEN 'core.roles.archive' THEN 'role_archived' WHEN 'core.roles.restore' THEN 'role_updated' ELSE 'primary_role_changed' END,
                 'audit_logs', l.actor,
                 CASE WHEN l.action = 'core.users.update' THEN l.after_data #>> '{notes,roleChange,userId}' END,
                 CASE WHEN l.action = 'core.users.update' THEN l.after_data #>> '{notes,roleChange,to}' ELSE l.object_id END,
                 CASE WHEN l.action = 'core.users.update' THEN l.after_data #>> '{notes,roleChange,from}' END,
                 NULL, NULL, NULL, NULL, NULL, NULL, NULL, coalesce(l.after_data #>> '{input,reason}', l.after_data #>> '{notes,roleChange,reason}'), coalesce(l.hash, 'evidence-' || l.id)
            FROM audit_logs l WHERE l.tenant_id = ${t} AND l.result_ok AND NOT l.dry_run
             AND (l.action IN ('core.roles.create', 'core.roles.update', 'core.roles.archive', 'core.roles.restore') OR (l.action = 'core.users.update' AND l.after_data #> '{notes,roleChange}' IS NOT NULL))
             AND NOT (l.action = 'core.roles.archive' AND l.after_data #> '{notes,alreadyArchived}' IS NOT NULL)
             AND NOT (l.action = 'core.roles.restore' AND l.after_data #> '{notes,alreadyActive}' IS NOT NULL)
        ) h
       WHERE ${sql.join(conds, sql` AND `)}
       ORDER BY h.at DESC, h.hid DESC
       LIMIT ${limit + 1}`.execute(tx);
    const page = rows.slice(0, limit);
    const ids = [...new Set(page.map((r) => actorOf(r.actor)).filter((a) => a.kind === 'user' && /^[0-9]{1,18}$/.test(a.id)).map((a) => a.id))];
    const names = new Map(ids.length ? (await tx.selectFrom('users').select(['id', 'full_name']).where('tenant_id', '=', t).where('id', 'in', ids).execute()).map((u) => [String(u.id), u.full_name.slice(0, 160)]) : []);
    const data: RoleHistoryItem[] = page.map((r) => {
      const actor = actorOf(r.actor);
      const name = actor.kind === 'user' ? names.get(actor.id) : undefined;
      const reason = goodReason(r.reason);
      return {
        id: r.hid, at: r.at, kind: r.kind, source: r.source, actor: { ...actor, ...(name ? { name } : {}) },
        ...(r.user_id ? { userId: r.user_id } : {}), ...(r.role ? { role: r.role } : {}), ...(r.prev_role ? { previousRole: r.prev_role } : {}),
        ...(r.scope_type ? { scope: r.scope_type === 'tenant' ? { type: 'tenant' as const } : { type: r.scope_type, id: r.scope_id ?? '' } } : {}),
        ...(r.purpose ? { purpose: r.purpose } : {}),
        ...(r.valid_from ? { validFrom: r.valid_from } : {}), ...(r.valid_to ? { validTo: r.valid_to } : {}),
        ...(r.permission ? { permission: r.permission } : {}), ...(r.effect ? { effect: r.effect } : {}),
        ...(reason ? { reason } : {}), ...(r.receipt ? { receipt: r.receipt.slice(0, 200) } : {}),
      };
    });
    const last = page.at(-1);
    return { data, meta: { nextCursor: rows.length > limit && last ? encCursor(last.at, last.hid) : null } };
  },
});
type RawSql = ReturnType<typeof sql>;

/**
 * Bộ action vai theo đơn vị (lát 3a của §16.2).
 * @bizcity-role GRD
 */
export const ROLE_ACTIONS: readonly AnyActionDef[] = [
  rolesListAction, rolesPermissionsAction, rolesHistoryAction, rolesMatrixAction, rolesGetAction, rolesCreateAction, rolesUpdateAction, rolesArchiveAction, rolesRestoreAction, rolesAssignAction, rolesRevokeAction,
] as AnyActionDef[];
