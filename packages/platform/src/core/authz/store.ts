// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-06 01:29 PM Johnny Chu - Chu Hoàng Anh] PHASE-028 — W2 đợt 1 (ADR-0027 Phụ lục A bước 2): lớp đọc cho bộ tính — vai trò hệ thống + vai trò của đơn vị + lần gán của một người, kèm authz_version
/**
 * Nạp dữ liệu cho bộ tính thuần (engine.ts) từ CSDL, theo `bizcity_authorization@1`:
 *   vai trò  = 6 vai trò hệ thống (legacy.ts, từ code) + vai trò của đơn vị `tenant:<id>` (luật = Cho của vai trò nền + Cho / Cấm riêng)
 *   lần gán  = users.role (legacyAssignment) + các dòng còn mở của user_role_assignments (vai trò hệ thống hoặc vai trò của đơn vị)
 *   phiên bản = tenants.authz_version (trigger 0075 tăng ở mọi lần ghi vai trò / luật / lần gán)
 * Đợt này CHƯA nối vào đường yêu cầu (bước 4): auth.ts vẫn tính quyền như W1. Hàm chuyển đổi tách riêng, thuần, test không cần CSDL.
 * Không xuất qua index.ts để bộ tính thuần không kéo theo kết nối CSDL.
 */
import { decimalFromDb } from '@bizcity/contracts';
import { sql } from 'kysely';
import type { Role } from '../roles.js';
import type { Db } from '../../db/client.js';
import { ADMIN_ROLES, impliedBy } from '../auth.js';
import { legacyAssignment, systemRole, systemRoles, SYSTEM_ROLE_PREFIX } from './legacy.js';
import type { AuthzAssignment, AuthzPurpose, AuthzRole, AuthzRule, AuthzScope } from './types.js';
import { masterdataFor } from '../masterdata-port.js';

/**
 * Id prefix (`'tenant:'`) for authz roles defined per tenant.
 * @bizcity-role CTR GRD
 */
export const TENANT_ROLE_PREFIX = 'tenant:';

/**
 * Row of a tenant-defined role: id, code, label, kind (`job` / `privilege` / `restriction`), optional base system role and active flag.
 * @bizcity-role CTR DAT GRD
 */
export interface TenantRoleRow { id: string; code: string; label: string; kind: 'job' | 'privilege' | 'restriction'; base_role: Role | null; is_active: boolean }
/**
 * Row of a tenant role rule: role id, permission pattern and `allow` / `deny` effect.
 * @bizcity-role CTR DAT GRD
 */
export interface TenantRuleRow { id: string; tenant_role_id: string; permission: string; effect: 'allow' | 'deny' }
// [2026-11-17 04:40 PM khanhtd] NT-HT-003 — GĐ5: lần gán tại nút sơ đồ tổ chức (org_unit) — path của nút + các chi nhánh thuộc cây con
/**
 * Row of `user_role_assignments`: system or tenant role, scope (tenant / branch / warehouse / org unit), purpose, validity window and, for org units, path and branch ids.
 * @bizcity-role CTR DAT GRD
 */
export interface RoleAssignmentRow {
  id: string; role: Role | null; tenant_role_id: string | null; scope_type: 'tenant' | 'branch' | 'warehouse' | 'org_unit'; scope_id: string | null;
  purpose: AuthzPurpose; valid_from: string; valid_to: string | null; revoked_at: Date | string | null;
  // [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — giờ phút thu hẹp cửa sổ ngày.
  valid_from_at?: Date | string | null; valid_until?: Date | string | null;
  // [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3)
  amount_max?: string | number | null;
  /** org_unit: đường dẫn đơn vị gán (branches.unit_path nối bằng \, 0174) — so cây con với tài nguyên mang orgPath. */
  org_path?: string | null;
  /** org_unit: id các chi nhánh thuộc nút và cây con lúc nạp — tài nguyên chỉ mang branchId (cửa nạp) vẫn khớp được. */
  org_branch_ids?: readonly string[];
}

/**
 * Vai trò của đơn vị → AuthzRole: Cho của vai trò nền (tính từ code, kế thừa một cấp) + luật riêng chưa gỡ. Vai trò nền thuộc
 * ADMIN_ROLES không kế thừa gì (D-AUTH-14: không lách D-AUTH-03 bằng nền owner) — CSDL đã chặn, đây là lớp thứ hai.
 * @bizcity-role GRD
 */
export function tenantRoleToAuthz(row: TenantRoleRow, rules: readonly TenantRuleRow[]): AuthzRole {
  const id = `${TENANT_ROLE_PREFIX}${row.id}`;
  const base: AuthzRule[] = row.base_role && !ADMIN_ROLES.has(row.base_role)
    ? systemRole(row.base_role).rules.map((r) => ({ ...r, id: `${id}:base:${r.pattern}` }))
    : [];
  // [2026-11-09 04:30 PM kiennt] PHASE-028 — giai đoạn 3.1: luật Cho documents:write của vai trò đơn vị cũng kéo theo quyền chứng từ chi tiết (cùng luật với auth.ts)
  const own: AuthzRule[] = rules.filter((r) => String(r.tenant_role_id) === String(row.id))
    .flatMap((r) => [{ id: `rule:${r.id}`, pattern: r.permission, effect: r.effect },
      ...(r.effect === 'allow' ? impliedBy(r.permission).map((p) => ({ id: `rule:${r.id}:${p}`, pattern: p, effect: 'allow' as const })) : [])]);
  return { id, code: row.code, label: row.label, kind: row.kind, isActive: row.is_active, rules: [...base, ...own] };
}

/** Ngày (giờ Việt Nam) → mốc bắt đầu ngày đó; valid_to gồm cả ngày cuối nên hết hiệu lực từ 00:00 ngày kế tiếp. */
const vnDayStart = (d: string, plusDays = 0): string => new Date(new Date(`${d}T00:00:00+07:00`).getTime() + plusDays * 86_400_000).toISOString();

// [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — mốc muộn hơn của (đầu ngày, valid_from_at); mốc sớm hơn của (hết ngày, valid_until).
const instant = (day: string | null, at: Date | string | null | undefined, pick: (a: number, b: number) => number): string | null => {
  if (at == null) return day;
  const t = new Date(at).getTime();
  return new Date(day === null ? t : pick(new Date(day).getTime(), t)).toISOString();
};

/**
 * Một dòng user_role_assignments → AuthzAssignment (phạm vi tenant = all; một mục đích mỗi dòng).
 * @bizcity-role GRD
 */
export function roleAssignmentToAuthz(userId: string, row: RoleAssignmentRow): AuthzAssignment {
  // [2026-11-17 04:40 PM khanhtd] NT-HT-003 — GĐ5: nút sơ đồ tổ chức = phạm vi org_unit (cây con) + từng chi nhánh thuộc cây con
  const scopes: AuthzScope[] = row.scope_type === 'tenant' ? [{ kind: 'all' }]
    : row.scope_type === 'org_unit'
      // [2026-11-29 12:55 AM Johnny Chu - Chu Hoàng Anh] S004-W2-9 — nút chưa tra được (không có nhà cấp / nút đã mất) ⇒ KHÔNG có phạm vi (trước: path '' lọt vào orgPaths của scopeOf)
      ? (row.org_path ? [{ kind: 'org_unit' as const, id: String(row.scope_id), path: row.org_path, subtree: true }, ...(row.org_branch_ids ?? []).map((id): AuthzScope => ({ kind: 'branch', id: String(id) }))] : [])
      : [{ kind: row.scope_type, id: String(row.scope_id) }];
  return {
    id: `ura:${row.id}`, principalKind: 'user', principalId: String(userId),
    roleId: row.role ? `${SYSTEM_ROLE_PREFIX}${row.role}` : `${TENANT_ROLE_PREFIX}${row.tenant_role_id}`,
    scopes, purposes: [row.purpose],
    validFrom: instant(vnDayStart(row.valid_from), row.valid_from_at, Math.max), validTo: instant(row.valid_to ? vnDayStart(row.valid_to, 1) : null, row.valid_until, Math.min),
    revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
    ...(row.amount_max != null ? { amountMax: decimalFromDb(row.amount_max)! } : {}),
  };
}

/**
 * Input for the authorization engine for one user: tenant `authzVersion`, roles by id and the user's active assignments.
 * @bizcity-role CTR GRD
 */
export interface AuthzSnapshot { authzVersion: number; roles: Map<string, AuthzRole>; assignments: AuthzAssignment[] }

/**
 * Dữ liệu bộ tính cần để quyết định cho một người dùng của đơn vị. Người không thuộc đơn vị → không lần gán nào.
 * @bizcity-role GRD DAT
 */
// [2026-12-21 07:30 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — `ask` lets a caller survive a failing unit tree and report it; default: the error goes through as before
export async function loadAuthzSnapshot(conn: Db, tenantId: string, userId: string, ask: <T>(fn: () => Promise<T>) => Promise<T | undefined> = (fn) => fn()): Promise<AuthzSnapshot> {
  return (await loadAuthzSnapshots(conn, tenantId, [userId], ask)).get(String(userId))!;
}
/**
 * `loadAuthzSnapshot` for several people at once: the number of queries does not grow with the number of people.
 * @bizcity-role DAT GRD
 */
export async function loadAuthzSnapshots(conn: Db, tenantId: string, userIds: readonly string[], ask: <T>(fn: () => Promise<T>) => Promise<T | undefined> = (fn) => fn()): Promise<Map<string, AuthzSnapshot>> {
  const [ver, user, rows] = await Promise.all([
    sql<{ v: string }>`SELECT authz_version::text AS v FROM tenants WHERE id = ${tenantId}`.execute(conn),
    sql<{ id: string; role: Role }>`SELECT id::text, role FROM users WHERE tenant_id = ${tenantId} AND id = ANY(${[...userIds]}::bigint[])`.execute(conn),
    sql<RoleAssignmentRow & { user_id: string }>`
      SELECT id::text, user_id::text, role, tenant_role_id::text, scope_type, scope_id::text, purpose, valid_from::text, valid_to::text, valid_from_at, valid_until, amount_max::text, revoked_at
        FROM user_role_assignments WHERE tenant_id = ${tenantId} AND user_id = ANY(${[...userIds]}::bigint[]) AND revoked_at IS NULL ORDER BY id`.execute(conn),
  ]);
  // [2026-11-17 04:40 PM khanhtd] NT-HT-003 — GĐ5: nạp path + chi nhánh của nút cho lần gán org_unit (một truy vấn)
  const primary = new Map(user.rows.map((u) => [u.id, u.role])), mine = rows.rows.filter((r) => primary.has(r.user_id));
  const nodeIds = [...new Set(mine.filter((r) => r.scope_type === 'org_unit' && r.scope_id).map((r) => String(r.scope_id)))];
  // [2026-11-29 12:55 AM Johnny Chu - Chu Hoàng Anh] S004-W2-9 (B-15) — đường dẫn + chi nhánh của nút hỏi CHỦ qua cổng MASTERDATA (trước: SQL đọc branches). Không có nhà cấp / nút không có ⇒ lần gán org_unit không có phạm vi (đóng)
  if (nodeIds.length) {
    const info = await ask(async () => masterdataFor(conn, tenantId, 'core.authz.snapshot')?.orgScopes({ branch: [], warehouse: [], orgUnit: nodeIds }));
    for (const r of mine) {
      const n = r.scope_type === 'org_unit' ? info?.orgUnit[String(r.scope_id)] : undefined;
      if (n) { r.org_path = n.path; r.org_branch_ids = n.branchIds; }
    }
  }
  const all = await loadRoles(conn, tenantId, [...new Set(mine.map((r) => r.tenant_role_id).filter((x): x is string => !!x))]);
  return new Map(userIds.map((x): [string, AuthzSnapshot] => {
    const id = String(x), role = primary.get(id), own = mine.filter((r) => r.user_id === id), keep = new Set(own.map((r) => `${TENANT_ROLE_PREFIX}${r.tenant_role_id}`));
    return [id, { authzVersion: Number(ver.rows[0]?.v ?? 0), roles: new Map([...all].filter(([k]) => !k.startsWith(TENANT_ROLE_PREFIX) || keep.has(k))), assignments: role ? [legacyAssignment(id, role), ...own.map((r) => roleAssignmentToAuthz(id, r))] : [] }];
  }));
}

// [2026-12-21 07:38 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — split out of loadAuthzSnapshot so a role can be read without a person (desk preview)
/**
 * System roles plus the named roles of this tenant, with their rules.
 * @bizcity-role DAT GRD
 */
export async function loadRoles(conn: Db, tenantId: string, tenantRoleIds: readonly string[]): Promise<Map<string, AuthzRole>> {
  const roles = systemRoles();
  if (!tenantRoleIds.length) return roles;
  const [tr, rules] = await Promise.all([
    sql<TenantRoleRow>`SELECT id::text, code, label, kind, base_role, is_active FROM tenant_roles
                        WHERE tenant_id = ${tenantId} AND id = ANY(${[...tenantRoleIds]}::bigint[])`.execute(conn),
    sql<TenantRuleRow>`SELECT id::text, tenant_role_id::text, permission, effect FROM tenant_role_rules
                        WHERE tenant_id = ${tenantId} AND tenant_role_id = ANY(${[...tenantRoleIds]}::bigint[]) AND removed_at IS NULL`.execute(conn),
  ]);
  for (const r of tr.rows) roles.set(`${TENANT_ROLE_PREFIX}${r.id}`, tenantRoleToAuthz(r, rules.rows));
  return roles;
}
