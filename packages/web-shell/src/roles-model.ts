// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:53 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — mô hình thuần của màn "Vai & quyền" (mockup u5, chủ duyệt 2026-12-07), phần CHỈ XEM:
//   danh sách vai (Chủ sở hữu · vai hệ thống · vai riêng · ngừng dùng) đọc core.roles.list; ma trận quyền của một vai đọc core.roles.get, nhóm theo module,
//   ba cột Từ vai gốc / Cho / Cấm, lọc "tất cả · chỉ khác vai gốc · rủi ro cao" + tìm; vị trí (vai đang xem, bộ lọc, chữ tìm) nằm trên URL. Không React.
import type { ShellT } from './i18n-core.js';

export interface RoleSummary {
  key: string; label: string; type: 'system' | 'tenant'; kind: 'system' | 'job' | 'privilege' | 'restriction';
  app?: string; admin: boolean; baseRole: string | null; isActive: boolean; version: number | null; holders: number; assignments: number;
}
export interface MatrixRow { key: string; label: string; module: string; risk: 'low' | 'high'; granted: boolean; from: 'role' | 'base' | 'allow' | null; deniedBy: string | null }
export interface RoleRule { id: string; permission: string; effect: 'allow' | 'deny'; note: string | null; createdBy: string; createdAt: string }
export interface RoleDetail extends RoleSummary { rules: RoleRule[]; permissions: MatrixRow[] }

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
/** Đọc an toàn core.roles.get (thiếu ⇒ rỗng). */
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

export type RoleGroup = 'owner' | 'system' | 'tenant' | 'archived';
/** Nhóm của vai ở danh sách (mockup u5): Chủ sở hữu → vai hệ thống → vai riêng → đã ngừng. */
export const roleGroup = (r: Pick<RoleSummary, 'key' | 'type' | 'isActive'>): RoleGroup =>
  r.key === 'owner' ? 'owner' : r.type === 'system' ? 'system' : r.isActive ? 'tenant' : 'archived';
const ORDER: Record<RoleGroup, number> = { owner: 0, system: 1, tenant: 2, archived: 3 };
/** Danh sách vai theo thứ tự hiện: nhóm, rồi tên. */
export const sortRoles = <R extends RoleSummary>(roles: readonly R[]): R[] =>
  [...roles].sort((a, b) => ORDER[roleGroup(a)] - ORDER[roleGroup(b)] || a.label.localeCompare(b.label, 'vi'));
/** Dòng phụ dưới tên vai: "nền · mọi quyền · không sửa" · "vai hệ thống (app)" · "vai riêng · gốc X" · "vai riêng · ngừng dùng". */
export function roleTag(r: RoleSummary, t: ShellT, labelOf: (key: string) => string = (k) => k): string {
  switch (roleGroup(r)) {
    case 'owner': return t('roles.tag_owner');
    case 'system': return r.app ? t('roles.tag_system_app', { app: r.app }) : t('roles.tag_system');
    case 'archived': return t('roles.tag_archived');
    default: return r.baseRole ? t('roles.tag_tenant_base', { base: labelOf(r.baseRole) }) : t(`roles.kind_${r.kind}`);
  }
}

export type MatrixView = 'all' | 'diff' | 'high';
export const MATRIX_VIEWS: readonly MatrixView[] = ['all', 'diff', 'high'];
/** Ô của một quyền: từ vai (gốc / hệ thống) · Cho · Cấm (luật nào). */
export interface MatrixCells { fromRole: boolean; allow: boolean; deny: string | null }
export const matrixCells = (r: MatrixRow): MatrixCells => ({ fromRole: r.from === 'role' || r.from === 'base', allow: r.from === 'allow', deny: r.deniedBy });
/** "Chỉ khác vai gốc": quyền do luật Cho thêm, hoặc bị luật Cấm bỏ. */
export const isDiff = (r: MatrixRow): boolean => r.from === 'allow' || !!r.deniedBy;
/** Lọc ma trận theo cách xem + chữ tìm (khoá hoặc tên quyền, không phân biệt hoa / dấu). */
export function filterMatrix(rows: readonly MatrixRow[], view: MatrixView, q: string): MatrixRow[] {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  const needle = fold(q.trim());
  return rows.filter((r) => (view === 'all' || (view === 'diff' ? isDiff(r) : r.risk === 'high')) && (!needle || fold(`${r.key} ${r.label}`).includes(needle)));
}
/** Nhóm theo module, giữ thứ tự xuất hiện của sổ quyền. */
export function groupByModule(rows: readonly MatrixRow[]): { module: string; rows: MatrixRow[] }[] {
  const out: { module: string; rows: MatrixRow[] }[] = [];
  for (const r of rows) {
    const g = out.find((x) => x.module === r.module);
    if (g) g.rows.push(r); else out.push({ module: r.module, rows: [r] });
  }
  return out;
}

/** Vị trí trên URL: `role` (vai đang xem) · `view` (all|diff|high) · `q` (tìm quyền). Giá trị lạ ⇒ mặc định. */
export interface RolesUrl { role: string | null; view: MatrixView; q: string }
export function parseRolesUrl(search: string): RolesUrl {
  const p = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const role = p.get('role');
  const view = p.get('view');
  return { role: role && /^[a-z][a-z0-9_-]{0,63}$/.test(role) ? role : null, view: (MATRIX_VIEWS as readonly string[]).includes(view ?? '') ? (view as MatrixView) : 'all', q: (p.get('q') ?? '').slice(0, 80) };
}
export function rolesUrl(u: RolesUrl): string {
  const p = new URLSearchParams();
  if (u.role) p.set('role', u.role);
  if (u.view !== 'all') p.set('view', u.view);
  if (u.q.trim()) p.set('q', u.q.trim());
  const s = p.toString();
  return s ? `?${s}` : '';
}
