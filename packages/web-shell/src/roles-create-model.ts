// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:17 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5c — mô hình thuần của "Tạo vai…" và "Ngừng dùng…" ở màn Vai & quyền (mockup u5):
//   tạo vai riêng `r-<slug>` (mã tự gợi ý từ tên, sửa được; loại Công việc · Đặc quyền · Hạn chế; vai gốc là vai hệ thống không quản trị, Hạn chế thì không có gốc; lý do);
//   ngừng dùng vai riêng (lần gán còn để tra cứu, không cấp gì; lý do). Lỗi lõi ⇒ câu + cách sửa riêng. Không React.
import type { ShellT } from './i18n-core.js';
import { problemOf, reasonProblem, type LockProblem } from './lock-model.js';
import type { RoleSummary } from './roles-model.js';

/**
 * Mã vai riêng của lõi: `r-` + chữ thường không dấu / số / gạch, tổng ≤ 40 ký tự.
 * @bizcity-role GRD CTR
 */
export const ROLE_CODE_RE = /^r-[a-z0-9][a-z0-9-]{0,37}$/;
/**
 * Kinds of tenant roles: `job`, `privilege` and `restriction`.
 * @bizcity-role CTR GRD
 */
export const ROLE_KINDS = ['job', 'privilege', 'restriction'] as const;
/**
 * Tenant role kind, one of `ROLE_KINDS`.
 * @bizcity-role CTR GRD
 */
export type RoleKind = (typeof ROLE_KINDS)[number];

/**
 * Tên vai ⇒ mã gợi ý `r-<slug>`: bỏ dấu (cả đ / Đ), chữ thường, ký tự khác ⇒ gạch, không gạch thừa, cắt cho vừa 40 ký tự. Tên rỗng ⇒ ''.
 * @bizcity-role GRD FND
 */
export function slugCode(label: string): string {
  const s = label.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 38).replace(/-+$/, '');
  return s ? `r-${s}` : '';
}

/**
 * Vai gốc chọn được: vai hệ thống còn dùng, không phải vai quản trị, không phải Chủ sở hữu (lõi: checkBaseRole).
 * @bizcity-role GRD UIX
 */
export const baseChoices = (roles: readonly RoleSummary[]): RoleSummary[] =>
  roles.filter((r) => r.type === 'system' && r.isActive && !r.admin && r.key !== 'owner');

/**
 * State of the create-role form: label, code and whether it was edited by hand, role kind, base role and reason.
 * @bizcity-role CTR UIX GRD
 */
export interface CreateForm { label: string; code: string; codeTouched: boolean; kind: RoleKind; baseRole: string; reason: string }
/**
 * Initial empty `CreateForm` with kind `job` and no base role.
 * @bizcity-role UIX
 */
export const EMPTY_CREATE_FORM: CreateForm = { label: '', code: '', codeTouched: false, kind: 'job', baseRole: '', reason: '' };

/**
 * Đổi tên ⇒ mã theo tên cho tới khi người dùng tự sửa mã. Đổi sang Hạn chế ⇒ bỏ vai gốc.
 * @bizcity-role UIX
 */
export function editCreate(f: CreateForm, k: keyof CreateForm, v: string): CreateForm {
  if (k === 'label') return { ...f, label: v, code: f.codeTouched ? f.code : slugCode(v) };
  if (k === 'code') return { ...f, code: v.trim().toLowerCase(), codeTouched: true };
  if (k === 'kind') return { ...f, kind: v as RoleKind, baseRole: v === 'restriction' ? '' : f.baseRole };
  return { ...f, [k]: v };
}
/**
 * Return true when the create-role form differs from its empty defaults.
 * @bizcity-role UIX
 */
export const isCreateDirty = (f: CreateForm): boolean => !!(f.label.trim() || f.code || f.baseRole || f.reason.trim() || f.kind !== 'job');

/**
 * Lỗi theo ô (khoá chữ). Mã trùng vai đã có (kể cả vai hệ thống) ⇒ báo ngay, không đợi lõi.
 * @bizcity-role GRD UIX
 */
export function createProblems(f: CreateForm, roles: readonly RoleSummary[]): Record<string, string> {
  const p: Record<string, string> = {};
  const n = f.label.trim().length;
  if (n < 1 || n > 120) p.label = 'roles.err_label';
  if (!ROLE_CODE_RE.test(f.code)) p.code = 'rolecreate.err_code';
  else if (roles.some((r) => r.key === f.code)) p.code = 'rolecreate.err_code_taken';
  if (f.kind !== 'restriction' && !f.baseRole) p.baseRole = 'rolecreate.err_base';
  const r = reasonProblem(f.reason);
  if (r) p.reason = r;
  return p;
}

/**
 * Đầu vào core.roles.create. Hạn chế ⇒ không gửi vai gốc.
 * @bizcity-role GRD CTR
 */
export function createInput(f: CreateForm): Record<string, unknown> {
  return { code: f.code, label: f.label.trim(), kind: f.kind, ...(f.kind !== 'restriction' && f.baseRole ? { baseRole: f.baseRole } : {}), reason: f.reason.trim() };
}

type CallFn = (id: string, input: Record<string, unknown>) => Promise<any>;
/**
 * Create a tenant role via `core.roles.create`; return `{ ok, role }` or `{ ok: false, problem }` on failure.
 * @bizcity-role UIX GRD
 */
export async function runCreate(call: CallFn, input: Record<string, unknown>, t: ShellT): Promise<{ ok: true; role: unknown } | { ok: false; problem: LockProblem }> {
  try { return { ok: true, role: await call('core.roles.create', input) }; }
  catch (e) { return { ok: false, problem: problemOf(e, t, 'rolecreate') }; }
}

/**
 * Ngừng dùng được khi: vai riêng còn dùng. Trả khoá chữ lý do khi không được, null khi được.
 * @bizcity-role GRD UIX
 */
export const archiveLock = (r: Pick<RoleSummary, 'type' | 'isActive'>): string | null =>
  r.type !== 'tenant' ? 'roles.lock_system' : !r.isActive ? 'roles.lock_archived' : null;
/**
 * Archive a tenant role via `core.roles.archive` with a reason; return `{ ok, role }` or `{ ok: false, problem }` on failure.
 * @bizcity-role UIX GRD
 */
export async function runArchive(call: CallFn, key: string, reason: string, t: ShellT): Promise<{ ok: true; role: unknown } | { ok: false; problem: LockProblem }> {
  try { return { ok: true, role: await call('core.roles.archive', { key, reason: reason.trim() }) }; }
  catch (e) { return { ok: false, problem: problemOf(e, t, 'roleedit') }; }
}
