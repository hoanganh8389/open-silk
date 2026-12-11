// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:02 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3 — mô hình thuần của sheet "Mời / tạo người dùng" (mockup u3, chủ duyệt 2026-12-07): hai cách thêm
//   (thư mời 72 giờ · tạo ngay với mật khẩu tạm), vai chính chọn được, vai theo đơn vị tuỳ chọn (gán sau khi tạo bằng core.roles.assign, có lý do),
//   kiểm ô trước khi gửi, lỗi của lõi ⇒ câu + cách sửa + nút sửa nhanh (chuyển sang mật khẩu tạm, nhập lại mật khẩu). Không React.
import type { ShellT } from './i18n-core.js';

/**
 * How a user is added: `'invite'` (email invitation) or `'create'` (account with temporary password).
 * @bizcity-role CTR UIX
 */
export type AddMode = 'invite' | 'create';
/**
 * Role choice from `core.roles.list`: `key`, `label`, optional `type` (`system` / `tenant`), `isActive` and `admin` flags.
 * @bizcity-role CTR GRD
 */
export interface RoleOption { key: string; label: string; type?: 'system' | 'tenant'; isActive?: boolean; admin?: boolean }
/**
 * Scope a role can be assigned to: whole tenant, branch, warehouse or org unit (`type` plus optional `id`) with a display label.
 * @bizcity-role CTR GRD
 */
export interface ScopeOption { type: 'tenant' | 'branch' | 'warehouse' | 'org_unit'; id?: string; label: string }
/**
 * Form of the add-user sheet: mode, email, full name, primary role, optional extra tenant role with scope, end date, purpose and reason.
 * @bizcity-role CTR UIX
 */
export interface AddForm {
  mode: AddMode; email: string; fullName: string; role: string;
  /** Vai theo đơn vị (không bắt buộc). Rỗng ⇒ không gán thêm. */
  extraRole: string; scope: string; validTo: string; purpose: string; reason: string;
}
/**
 * Initial `AddForm`: invite mode, empty fields, tenant scope and purpose `operate`.
 * @bizcity-role UIX
 */
export const EMPTY_ADD_FORM: AddForm = { mode: 'invite', email: '', fullName: '', role: '', extraRole: '', scope: 'tenant', validTo: '', purpose: 'operate', reason: '' };
/**
 * Allowed purposes of an extra role assignment: `operate`, `approve`, `report`, `export`.
 * @bizcity-role CTR GRD
 */
export const PURPOSES = ['operate', 'approve', 'report', 'export'] as const;

/**
 * Vai chính chọn được: vai hệ thống đang dùng, không phải "Chủ sở hữu" (mockup u3). Lõi vẫn từ chối vai có quyền người mời không có (AUTHZ_ROLE_EXCEEDS_GRANTOR).
 * @bizcity-role GRD UIX
 */
export const primaryRoles = (roles: RoleOption[]): RoleOption[] => roles.filter((r) => (r.type ?? 'system') === 'system' && r.isActive !== false && r.key !== 'owner');
/**
 * Vai theo đơn vị chọn được: mọi vai đang dùng (hệ thống + riêng), trừ "Chủ sở hữu".
 * @bizcity-role GRD UIX
 */
export const extraRoles = (roles: RoleOption[]): RoleOption[] => roles.filter((r) => r.isActive !== false && r.key !== 'owner');
/**
 * Khoá của một phạm vi trong ô chọn ("tenant", "branch:3").
 * @bizcity-role UIX
 */
export const scopeKey = (s: Pick<ScopeOption, 'type' | 'id'>): string => (s.type === 'tenant' || !s.id ? 'tenant' : `${s.type}:${s.id}`);
/**
 * Parse a scope select key (`tenant`, `branch:3`) into `{ type, id }`, falling back to the tenant scope for unknown types or invalid ids.
 * @bizcity-role GRD UIX
 */
export function scopeOf(key: string): { type: ScopeOption['type']; id?: string } {
  const [type, id] = key.split(':');
  return type === 'branch' || type === 'warehouse' || type === 'org_unit' ? (id && /^[1-9][0-9]{0,17}$/.test(id) ? { type, id } : { type: 'tenant' }) : { type: 'tenant' };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/**
 * Ô sai (khoá ô ⇒ khoá chữ). Rỗng ⇒ gửi được. `today` = yyyy-mm-dd.
 * @bizcity-role GRD UIX
 */
export function addProblems(f: AddForm, today: string): Record<string, string> {
  const p: Record<string, string> = {};
  if (!EMAIL_RE.test(f.email.trim())) p.email = f.email.trim() ? 'invite.err_email' : 'invite.err_required';
  if (!f.fullName.trim()) p.fullName = 'invite.err_required';
  if (!f.role) p.role = 'invite.err_role';
  if (f.extraRole) {
    if (f.reason.trim().length < 3) p.reason = 'invite.err_reason';
    if (f.validTo && (!/^\d{4}-\d{2}-\d{2}$/.test(f.validTo) || f.validTo < today)) p.validTo = 'invite.err_valid_to';
  }
  return p;
}
/**
 * Đầu vào của core.users.invite / core.users.create (mật khẩu xác thực lại chỉ khi có).
 * @bizcity-role UIX
 */
export function addInput(f: AddForm, confirmPassword?: string): Record<string, unknown> {
  return { email: f.email.trim(), fullName: f.fullName.trim(), role: f.role, ...(f.mode === 'create' && confirmPassword ? { confirmPassword } : {}) };
}
/**
 * Đầu vào của core.roles.assign cho vai theo đơn vị; không chọn vai ⇒ null.
 * @bizcity-role UIX GRD
 */
export function assignInput(f: AddForm, userId: string, confirmPassword?: string): Record<string, unknown> | null {
  if (!f.extraRole) return null;
  const scope = scopeOf(f.scope);
  return {
    id: userId, role: f.extraRole, ...(scope.type === 'tenant' ? {} : { scope }), ...(f.purpose && f.purpose !== 'operate' ? { purpose: f.purpose } : {}),
    ...(f.validTo ? { validTo: f.validTo } : {}), reason: f.reason.trim(), ...(confirmPassword ? { confirmPassword } : {}),
  };
}
/**
 * Đã nhập gì chưa (đóng sheet thì hỏi lại).
 * @bizcity-role UIX
 */
export const isDirty = (f: AddForm): boolean => !!(f.email.trim() || f.fullName.trim() || f.role || f.extraRole || f.reason.trim() || f.validTo);

/**
 * Quick fix offered for an add-user error: switch to create mode, step-up password, or open the existing user.
 * @bizcity-role CTR UIX
 */
export type Fix = 'switch_create' | 'step_up' | 'open_existing';
/**
 * User-facing add-user error: reason, message, optional hint, error code, request id, related field, quick `fix` and user status.
 * @bizcity-role CTR UIX TRS
 */
export interface AddProblem { reason: string; message: string; hint?: string; code?: string; requestId?: string; field?: string; fix?: Fix; status?: string }
/**
 * Lỗi của lõi ⇒ câu cho người dùng (lý do đã biết có câu riêng), ô gắn lỗi, nút sửa nhanh.
 * @bizcity-role UIX TRS
 */
export function addProblem(e: unknown, t: ShellT): AddProblem {
  const x = (e ?? {}) as { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string };
  const reason = String(x.details?.reason ?? x.code ?? 'INTERNAL_ERROR');
  const status = typeof x.details?.status === 'string' ? x.details.status : undefined;
  const k = `invite.reason.${reason.toLowerCase()}`;
  const own = t(k, { status: status ? t(`users.status_${status}`) : '' });
  const hk = `invite.fix.${reason.toLowerCase()}`;
  const hint = t(hk) !== hk ? t(hk) : undefined;
  const fix: Fix | undefined = reason === 'EMAIL_CHANNEL_MISSING' ? 'switch_create' : reason === 'AUTH_STEP_UP_REQUIRED' ? 'step_up' : reason === 'USER_EMAIL_TAKEN' ? 'open_existing' : undefined;
  const field = reason === 'USER_EMAIL_TAKEN' ? 'email' : reason === 'AUTHZ_ROLE_EXCEEDS_GRANTOR' ? 'role' : typeof x.details?.field === 'string' ? x.details.field : undefined;
  return { reason, message: own !== k ? own : (x.message || t('invite.reason.other')), ...(hint ? { hint } : {}), code: x.code, requestId: x.requestId, ...(field ? { field } : {}), ...(fix ? { fix } : {}), ...(status ? { status } : {}) };
}

// [2026-12-08 06:02 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3 — luồng gửi tách khỏi React (test bằng call giả): mời / tạo ⇒ (nếu có) gán vai theo đơn vị.
//   Thêm hỏng ⇒ lỗi, chưa có gì được tạo. Thêm xong mà gán hỏng ⇒ VẪN là xong (người dùng đã có) + lỗi gán; không bao giờ gửi lại lời thêm.
/**
 * User returned after invite / create: id, email, full name, role and status.
 * @bizcity-role CTR UIX
 */
export interface AddedUser { id: string; email: string; fullName: string; role: string; status: string }
/**
 * Successful add-user outcome: the user, optional one-time temporary password, invite expiry and an `assignProblem` if the extra role assignment failed.
 * @bizcity-role CTR UIX
 */
export interface AddDone { user: AddedUser; temporaryPassword?: string; inviteExpiresAt?: string; assignProblem?: AddProblem }
/**
 * Result of `runAdd`: `{ ok: true, done, assigned }` or `{ ok: false, problem }`.
 * @bizcity-role CTR UIX
 */
export type AddResult = { ok: true; done: AddDone; assigned: boolean } | { ok: false; problem: AddProblem };
/**
 * Invite or create a user, then assign the optional extra role via `core.roles.assign`; an assignment failure still returns `ok: true` with `assignProblem`.
 * @bizcity-role DOM UIX
 */
export async function runAdd(call: (id: string, input: Record<string, unknown>) => Promise<any>, f: AddForm, t: ShellT, confirmPassword?: string): Promise<AddResult> {
  let r: any;
  try { r = await call(f.mode === 'invite' ? 'core.users.invite' : 'core.users.create', addInput(f, confirmPassword)); } catch (e) { return { ok: false, problem: addProblem(e, t) }; }
  const u = r?.user ?? {};
  const done: AddDone = {
    user: { id: String(u.id ?? ''), email: String(u.email ?? f.email.trim()), fullName: String(u.fullName ?? u.full_name ?? f.fullName.trim()), role: String(u.role ?? f.role), status: String(u.status ?? '') },
    ...(r?.temporaryPassword ? { temporaryPassword: String(r.temporaryPassword) } : {}), ...(r?.inviteExpiresAt ? { inviteExpiresAt: String(r.inviteExpiresAt) } : {}),
  };
  const a = done.user.id ? assignInput(f, done.user.id, confirmPassword) : null;
  if (!a) return { ok: true, done, assigned: false };
  try { await call('core.roles.assign', a); return { ok: true, done, assigned: true }; } catch (e) { return { ok: true, done: { ...done, assignProblem: addProblem(e, t) }, assigned: false }; }
}
