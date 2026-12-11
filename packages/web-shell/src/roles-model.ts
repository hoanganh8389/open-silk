// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:53 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — mô hình thuần của màn "Vai & quyền" (mockup u5, chủ duyệt 2026-12-07), phần CHỈ XEM:
//   danh sách vai (Chủ sở hữu · vai hệ thống · vai riêng · ngừng dùng) đọc core.roles.list; ma trận quyền của một vai đọc core.roles.get, nhóm theo module,
//   ba cột Từ vai gốc / Cho / Cấm, lọc "tất cả · chỉ khác vai gốc · rủi ro cao" + tìm; vị trí (vai đang xem, bộ lọc, chữ tìm) nằm trên URL. Không React.
import type { ShellT } from './i18n-core.js';

/**
 * Role list entry: key, label, system / tenant type, kind, owning app, admin flag, base role, active flag, version and holder / assignment counts.
 * @bizcity-role CTR GRD
 */
export interface RoleSummary {
  key: string; label: string; type: 'system' | 'tenant'; kind: 'system' | 'job' | 'privilege' | 'restriction';
  app?: string; admin: boolean; baseRole: string | null; isActive: boolean; version: number | null; holders: number; assignments: number;
}
/**
 * Row of a role's permission matrix: permission key, label, module, risk, whether granted, where the grant comes from and the rule that denies it.
 * @bizcity-role CTR GRD
 */
export interface MatrixRow { key: string; label: string; module: string; risk: 'low' | 'high'; granted: boolean; from: 'role' | 'base' | 'allow' | null; deniedBy: string | null }
/**
 * Explicit allow / deny rule on a role for one permission key or pattern, with note, author and creation time.
 * @bizcity-role CTR GRD
 */
export interface RoleRule { id: string; permission: string; effect: 'allow' | 'deny'; note: string | null; createdBy: string; createdAt: string }
/**
 * Full role from `core.roles.get`: the `RoleSummary` plus its rules and permission matrix rows.
 * @bizcity-role CTR GRD
 */
export interface RoleDetail extends RoleSummary { rules: RoleRule[]; permissions: MatrixRow[] }

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
/**
 * Đọc an toàn core.roles.get (thiếu ⇒ rỗng).
 * @bizcity-role GRD DAT
 */
export function toRoleDetail(r: unknown): RoleDetail {
  const x = (r ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    key: String(x.key ?? ''), label: String(x.label ?? x.key ?? ''), type: x.type === 'tenant' ? 'tenant' : 'system',
    kind: (['job', 'privilege', 'restriction'] as const).find((k) => k === x.kind) ?? 'system',
    ...(typeof x.app === 'string' ? { app: x.app } : {}), admin: x.admin === true, baseRole: typeof x.baseRole === 'string' ? x.baseRole : null,
    isActive: x.isActive !== false, version: typeof x.version === 'number' ? x.version : null, holders: n(x.holders), assignments: n(x.assignments),
    rules: arr<RoleRule>(x.rules), permissions: arr<MatrixRow>(x.permissions),
  };
}

/**
 * Display group of a role in the list: `owner`, `system`, `tenant` or `archived`.
 * @bizcity-role CTR UIX
 */
export type RoleGroup = 'owner' | 'system' | 'tenant' | 'archived';
/**
 * Nhóm của vai ở danh sách (mockup u5): Chủ sở hữu → vai hệ thống → vai riêng → đã ngừng.
 * @bizcity-role UIX GRD
 */
export const roleGroup = (r: Pick<RoleSummary, 'key' | 'type' | 'isActive'>): RoleGroup =>
  r.key === 'owner' ? 'owner' : r.type === 'system' ? 'system' : r.isActive ? 'tenant' : 'archived';
const ORDER: Record<RoleGroup, number> = { owner: 0, system: 1, tenant: 2, archived: 3 };
/**
 * Danh sách vai theo thứ tự hiện: nhóm, rồi tên.
 * @bizcity-role UIX
 */
export const sortRoles = <R extends RoleSummary>(roles: readonly R[]): R[] =>
  [...roles].sort((a, b) => ORDER[roleGroup(a)] - ORDER[roleGroup(b)] || a.label.localeCompare(b.label, 'vi'));
/**
 * Dòng phụ dưới tên vai: "nền · mọi quyền · không sửa" · "vai hệ thống (app)" · "vai riêng · gốc X" · "vai riêng · ngừng dùng".
 * @bizcity-role UIX
 */
export function roleTag(r: RoleSummary, t: ShellT, labelOf: (key: string) => string = (k) => k): string {
  switch (roleGroup(r)) {
    case 'owner': return t('roles.tag_owner');
    case 'system': return r.app ? t('roles.tag_system_app', { app: r.app }) : t('roles.tag_system');
    case 'archived': return t('roles.tag_archived');
    default: return r.baseRole ? t('roles.tag_tenant_base', { base: labelOf(r.baseRole) }) : t(`roles.kind_${r.kind}`);
  }
}

/**
 * Permission matrix view mode: `all`, `diff` (differs from the base role) or `high` (high-risk only).
 * @bizcity-role CTR UIX
 */
export type MatrixView = 'all' | 'diff' | 'high';
/**
 * All permission matrix view modes in display order: `all`, `diff`, `high`.
 * @bizcity-role CTR UIX
 */
export const MATRIX_VIEWS: readonly MatrixView[] = ['all', 'diff', 'high'];
/**
 * Ô của một quyền: từ vai (gốc / hệ thống) · Cho · Cấm (luật nào).
 * @bizcity-role CTR UIX
 */
export interface MatrixCells { fromRole: boolean; allow: boolean; deny: string | null }
/**
 * Derive the matrix cells of a permission row: granted by the role or base role, granted by an allow rule, and the denying rule if any.
 * @bizcity-role UIX GRD
 */
export const matrixCells = (r: MatrixRow): MatrixCells => ({ fromRole: r.from === 'role' || r.from === 'base', allow: r.from === 'allow', deny: r.deniedBy });
/**
 * "Chỉ khác vai gốc": quyền do luật Cho thêm, hoặc bị luật Cấm bỏ.
 * @bizcity-role GRD UIX
 */
export const isDiff = (r: MatrixRow): boolean => r.from === 'allow' || !!r.deniedBy;
/**
 * Lọc ma trận theo cách xem + chữ tìm (khoá hoặc tên quyền, không phân biệt hoa / dấu).
 * @bizcity-role UIX
 */
export function filterMatrix(rows: readonly MatrixRow[], view: MatrixView, q: string): MatrixRow[] {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const needle = fold(q.trim());
  return rows.filter((r) => (view === 'all' || (view === 'diff' ? isDiff(r) : r.risk === 'high')) && (!needle || fold(`${r.key} ${r.label}`).includes(needle)));
}
/**
 * Nhóm theo module, giữ thứ tự xuất hiện của sổ quyền.
 * @bizcity-role UIX
 */
export function groupByModule(rows: readonly MatrixRow[]): { module: string; rows: MatrixRow[] }[] {
  const out: { module: string; rows: MatrixRow[] }[] = [];
  for (const r of rows) {
    const g = out.find((x) => x.module === r.module);
    if (g) g.rows.push(r); else out.push({ module: r.module, rows: [r] });
  }
  return out;
}

/**
 * Vị trí trên URL: `role` (vai đang xem) · `view` (all|diff|high) · `q` (tìm quyền). Giá trị lạ ⇒ mặc định.
 * @bizcity-role CTR UIX
 */
export interface RolesUrl { role: string | null; view: MatrixView; q: string }
/**
 * Parse the roles screen URL query into `RolesUrl` (`role`, `view`, `q`), falling back to defaults for invalid values.
 * @bizcity-role UIX
 */
export function parseRolesUrl(search: string): RolesUrl {
  const p = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const role = p.get('role');
  const view = p.get('view');
  return { role: role && /^[a-z][a-z0-9_-]{0,63}$/.test(role) ? role : null, view: (MATRIX_VIEWS as readonly string[]).includes(view ?? '') ? (view as MatrixView) : 'all', q: (p.get('q') ?? '').slice(0, 80) };
}
/**
 * Serialize `RolesUrl` into a query string, omitting default values; returns an empty string when nothing is set.
 * @bizcity-role UIX
 */
export function rolesUrl(u: RolesUrl): string {
  const p = new URLSearchParams();
  if (u.role) p.set('role', u.role);
  if (u.view !== 'all') p.set('view', u.view);
  if (u.q.trim()) p.set('q', u.q.trim());
  const s = p.toString();
  return s ? `?${s}` : '';
}
