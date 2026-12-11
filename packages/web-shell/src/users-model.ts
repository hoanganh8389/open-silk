// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 — mô hình thuần của màn "Người dùng" (mockup u2, chủ duyệt 2026-12-07): đọc dòng của `core.users.list`,
//   trạng thái suy ra (lõi tính) ⇒ chữ + sắc thái, nút theo trạng thái, vai theo đơn vị + phạm vi, meta danh sách để dùng lại URL / chip / bộ lọc đã lưu của ListScreen.
//   Không React — test được bằng node:test.
import type { ScreenMeta } from './model.js';
import type { ShellT } from './i18n-core.js';
import { date } from './format.js';

/**
 * Trạng thái lõi suy ra (users-admin-actions.ts STATUS_SQL).
 * @bizcity-role CTR GRD
 */
export const USER_STATUSES = ['active', 'invited', 'must_change_password', 'temporarily_locked', 'locked', 'pending_approval'] as const;
/**
 * Derived user account status: active, invited, must change password, temporarily locked, locked or pending approval.
 * @bizcity-role CTR GRD
 */
export type UserStatus = (typeof USER_STATUSES)[number];
/**
 * Colour tone of a status badge: `success`, `info`, `warning` or `danger`.
 * @bizcity-role CTR UIX
 */
export type StatusTone = 'success' | 'info' | 'warning' | 'danger';
/**
 * Badge tone for each `UserStatus` (active green, locked red, temporary lock and password change amber, invited / pending blue).
 * @bizcity-role UIX
 */
export const STATUS_TONE: Record<UserStatus, StatusTone> = {
  active: 'success', invited: 'info', must_change_password: 'warning', temporarily_locked: 'warning', locked: 'danger', pending_approval: 'info',
};

/**
 * Role assignment of a user: id, system / tenant kind, role key and label, scope type and id, purpose, and validity dates.
 * @bizcity-role CTR GRD
 */
export interface UserAssignment { id: string; kind: 'system' | 'tenant'; role: string; label: string; scopeType: string; scopeId: string | null; purpose: string; validFrom: string; validTo: string | null }
/**
 * Row of the users list: id, full name, email, primary role, status, last login, creation time, open session count and optional assignments.
 * @bizcity-role CTR UIX
 */
export interface UserRow {
  id: string; full_name: string; email: string; role: string; status: string;
  last_login_at: string | null; created_at: string; sessions: number | string | null; assignments?: UserAssignment[];
}

/**
 * Đọc một dòng thô của lõi (thiếu / sai kiểu ⇒ giá trị trống, không vỡ màn).
 * @bizcity-role UIX DAT
 */
export function toUserRow(r: Record<string, unknown>): UserRow {
  const s = (v: unknown) => (typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v));
  return {
    id: s(r.id), full_name: s(r.full_name), email: s(r.email), role: s(r.role), status: s(r.status),
    last_login_at: r.last_login_at ? s(r.last_login_at) : null, created_at: s(r.created_at),
    sessions: (r.sessions as number | string | null) ?? null, assignments: Array.isArray(r.assignments) ? (r.assignments as UserAssignment[]) : [],
  };
}
/**
 * Type guard returning whether a string is a known `UserStatus`.
 * @bizcity-role GRD
 */
export const isUserStatus = (s: string): s is UserStatus => (USER_STATUSES as readonly string[]).includes(s);
/**
 * Return the badge tone for a status string, or `undefined` when the status is unknown.
 * @bizcity-role UIX
 */
export const statusTone = (s: string): StatusTone | undefined => (isUserStatus(s) ? STATUS_TONE[s] : undefined);
/**
 * Số phiên đang mở (lõi trả count dạng chuỗi bigint); không đọc được ⇒ 0.
 * @bizcity-role UIX
 */
export const sessionCount = (r: Pick<UserRow, 'sessions'>): number => { const n = Number(r.sessions ?? 0); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };

/**
 * Row action in the users list: open, lock, unlock, clear lockout, resend invite or revoke invite.
 * @bizcity-role CTR GRD UIX
 */
export type UserVerb = 'open' | 'lock' | 'unlock' | 'clear_lockout' | 'resend_invite' | 'revoke_invite';
/**
 * Nút của một dòng theo trạng thái (mockup u2). Chính mình ⇒ không nút sửa (lõi cũng chặn AUTHZ_SELF_ASSIGN), chỉ "Mở".
 * @bizcity-role UIX GRD
 */
export function rowVerbs(r: Pick<UserRow, 'id' | 'status'>, meId?: string): UserVerb[] {
  if (meId && r.id === meId) return ['open'];
  switch (r.status) {
    case 'invited': return ['resend_invite', 'revoke_invite'];
    case 'temporarily_locked': return ['open', 'clear_lockout'];
    case 'locked': return ['open', 'unlock'];
    case 'active': case 'must_change_password': return ['open', 'lock'];
    // [2026-12-08 06:12 PM Johnny Chu - Chu Hoàng Anh] S003-21 u7 — người tự đăng ký chờ duyệt: "Duyệt…" = core.users.unlock (lõi gọi đó là bước duyệt)
    case 'pending_approval': return ['open', 'unlock'];
    default: return ['open'];
  }
}
/**
 * Nút ghi (mọi nút trừ "Mở") cần quyền users:write.
 * @bizcity-role GRD
 */
export const isWriteVerb = (v: UserVerb): boolean => v !== 'open';
/**
 * Action của lõi mà màn tự gọi (các nút còn lại cần sheet có lý do / xác thực lại — app mở).
 * @bizcity-role CTR GRD
 */
export const VERB_ACTION: Partial<Record<UserVerb, string>> = {
  clear_lockout: 'core.users.clear-lockout', resend_invite: 'core.users.invite.resend', revoke_invite: 'core.users.invite.revoke',
};
/**
 * Nút cần hỏi lại trước khi gọi (hậu quả không tự hoàn tác).
 * @bizcity-role UIX GRD
 */
export const CONFIRM_VERBS: ReadonlySet<UserVerb> = new Set(['revoke_invite', 'clear_lockout']);

/**
 * Vai theo đơn vị hiện ở cột riêng: bỏ lần gán trùng vai chính ở cả đơn vị (đã có ở cột "Vai chính").
 * @bizcity-role UIX GRD
 */
export function extraAssignments(r: Pick<UserRow, 'role' | 'assignments'>): UserAssignment[] {
  return (r.assignments ?? []).filter((a) => !(a.kind === 'system' && a.role === r.role && a.scopeType === 'tenant' && a.purpose === 'operate'));
}
/**
 * Phạm vi của một lần gán: "Cả đơn vị" / "Chi nhánh #12" · mục đích khác vận hành · "đến 31/12/2026".
 * @bizcity-role UIX
 */
export function scopeText(a: UserAssignment, t: ShellT): string {
  const where = a.scopeType === 'tenant' || !a.scopeId ? t('users.scope_tenant') : t(`users.scope_${a.scopeType === 'branch' || a.scopeType === 'warehouse' || a.scopeType === 'org_unit' ? a.scopeType : 'other'}`, { id: a.scopeId });
  const parts = [where];
  if (a.purpose && a.purpose !== 'operate') parts.push(t('users.purpose', { purpose: t(`users.purpose_${['approve', 'report', 'export'].includes(a.purpose) ? a.purpose : 'other'}`, { purpose: a.purpose }) }));
  if (a.validTo) parts.push(t('users.valid_to', { date: date(a.validTo) }));
  return parts.join(' · ');
}

/**
 * Meta danh sách (dạng ScreenMeta) để dùng lại đọc / ghi URL, chip lọc, sheet bộ lọc, bộ lọc đã lưu của lõi. Vai lấy từ `core.roles.list`.
 * @bizcity-role UIX CTR
 */
export function usersMeta(t: ShellT, roles: { key: string; label: string }[] = []): ScreenMeta {
  const statusLabels = Object.fromEntries(USER_STATUSES.map((s) => [s, t(`users.status_${s}`)]));
  const roleLabels = Object.fromEntries(roles.map((r) => [r.key, r.label]));
  return {
    key: 'core.users', entity: 'user', class: 'core', label: t('users.title'), views: ['list'],
    list: {
      action: 'core.users.list',
      columns: [
        { name: 'full_name', label: t('users.col_user'), type: 'text', sort: true },
        { name: 'role', label: t('users.col_role'), type: 'enum', sort: true, valueLabels: roleLabels },
        { name: 'assignments', label: t('users.col_assignments'), type: 'text' },
        { name: 'last_login_at', label: t('users.col_last_login'), type: 'datetime', sort: true },
        { name: 'status', label: t('users.col_status'), type: 'status', valueLabels: statusLabels },
      ],
      search: ['full_name', 'email'],
      filters: [
        { name: 'status', label: t('users.col_status'), type: 'status', ops: ['eq', 'in'], values: [...USER_STATUSES], valueLabels: statusLabels },
        { name: 'role', label: t('users.col_role'), type: 'enum', ops: ['eq', 'in'], values: roles.map((r) => r.key), valueLabels: roleLabels },
        { name: 'last_login_at', label: t('users.col_last_login'), type: 'datetime', ops: ['gte', 'lte', 'null'] },
        { name: 'created_at', label: t('users.col_created'), type: 'datetime', ops: ['gte', 'lte'] },
      ],
      defaultSort: [{ field: 'full_name', dir: 'asc' }],
      archived: false,
    },
    form: null, detail: null, actions: [], bulk: [], import: null,
    export: { action: 'core.users.export', formats: ['csv'] },
  };
}
