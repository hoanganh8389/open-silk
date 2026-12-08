// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-02 06:42 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — "★ Bộ lọc của tôi" / "💾 Lưu bộ lọc" (mockup f1, f16 chủ duyệt 2026-11-28): phần THUẦN.
//   Lưu theo NGƯỜI qua tuỳ chọn cá nhân của lõi (core.me.meta.*, S003-2). Một khoá JSON do app khai (registerUserMetaKeys, kiểu 'json'), mọi màn chung:
//   { "<khoá màn>": { "views": [{ "name", "search" }] } }. `search` là chuỗi query chuẩn của danh sách (listUrl, không "?", không con trỏ trang).
//   Đọc - sửa - ghi cả khoá: hai thẻ cùng lưu thì lần ghi sau thắng (chấp nhận cho tuỳ chọn cá nhân). Bộ lọc theo đơn vị: phần "dùng chung" cuối tệp (G4).
import { listUrl, parseListUrl, type ScreenMeta } from './model.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — câu lỗi tên / trần bộ lọc qua khoá `shell` (tham số `t` tuỳ chọn, mặc định tiếng Việt)
import { shellT, type ShellT } from './i18n-core.js';

export interface SavedView { name: string; search: string }
export type SavedViewsValue = Record<string, { views: SavedView[] }>;
export const SAVED_VIEW_MAX = 20;
export const SAVED_VIEW_NAME_MAX = 60;

const isView = (x: unknown): x is SavedView => !!x && typeof x === 'object' && typeof (x as SavedView).name === 'string' && typeof (x as SavedView).search === 'string';
/** Bộ lọc đã lưu của một màn; giá trị hỏng / lạ ⇒ danh sách rỗng (không vỡ màn). */
export function savedViewsOf(value: unknown, screen: string): SavedView[] {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>)[screen] : undefined;
  const list = v && typeof v === 'object' ? (v as { views?: unknown }).views : undefined;
  return Array.isArray(list) ? list.filter(isView) : [];
}

/** Chuỗi so sánh: bỏ "?", bỏ con trỏ trang, sắp khoá theo chuẩn listUrl (cùng bộ lọc khác thứ tự ⇒ bằng nhau). */
export function normSearch(search: string, meta: ScreenMeta): string {
  const st = parseListUrl(search, meta);
  // [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — bộ lọc đã lưu giữ cả phạm vi "Đã lưu trữ"
  return listUrl({ q: st.q, filters: st.filters, sort: st.sort, cursor: '', ...(st.archived ? { archived: true as const } : {}) }).replace(/^\?/, '');
}

/** Lỗi tên (rỗng, quá dài) hoặc null. */
export function viewNameError(name: string, t: ShellT = shellT): string | null {
  const n = name.trim();
  if (!n) return t('views.name_missing');
  if (n.length > SAVED_VIEW_NAME_MAX) return t('views.name_too_long', { max: SAVED_VIEW_NAME_MAX });
  return null;
}

/** Thêm / thay (cùng tên ⇒ thay, không phân biệt hoa thường) bộ lọc đang xem; quá trần ⇒ lỗi, không bỏ âm thầm bộ lọc cũ. */
export function withView(value: unknown, screen: string, name: string, search: string, t: ShellT = shellT): { value: SavedViewsValue } | { error: string } {
  const bad = viewNameError(name, t); if (bad) return { error: bad };
  const n = name.trim();
  const base: SavedViewsValue = value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as SavedViewsValue) } : {};
  const cur = savedViewsOf(base, screen);
  const same = cur.findIndex((x) => x.name.toLowerCase() === n.toLowerCase());
  if (same < 0 && cur.length >= SAVED_VIEW_MAX) return { error: t('views.too_many', { max: SAVED_VIEW_MAX }) };
  const views = same < 0 ? [...cur, { name: n, search }] : cur.map((x, i) => (i === same ? { name: n, search } : x));
  return { value: { ...base, [screen]: { views } } };
}

/** Bỏ một bộ lọc theo tên. */
export function withoutView(value: unknown, screen: string, name: string): SavedViewsValue {
  const base: SavedViewsValue = value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as SavedViewsValue) } : {};
  return { ...base, [screen]: { views: savedViewsOf(base, screen).filter((x) => x.name !== name) } };
}

/** Bộ lọc đã lưu trùng với trạng thái đang xem (để hiện "★ Bộ lọc của tôi: <tên>"). */
export function currentView(views: SavedView[], search: string, meta: ScreenMeta): SavedView | undefined {
  const now = normSearch(search, meta);
  return views.find((x) => normSearch(x.search, meta) === now);
}

// [2026-12-03 07:19 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — bộ lọc DÙNG CHUNG theo đơn vị (mockup bo-loc-dung-chung v1…v4, chủ duyệt 2026-12-03; Q-V-1…3 theo đề xuất).
//   Lõi: core.views.shared.list { screen } ⇒ { items: [{ name, search, scope: tenant|branch, branchId, branchCode, by, at }], canWrite };
//   .save / .delete (settings:write; ≤ 20 mỗi màn; trùng tên ⇒ thay). Bậc chi nhánh: hiện để dùng, sửa / xoá / lưu khoá tới khi có danh sách chi nhánh (Q-V-3).
export interface SharedView { name: string; search: string; scope: 'tenant' | 'branch'; branchId: string | null; branchCode: string | null; by: string | null; at: string | null }
export interface SharedViews { items: SharedView[]; canWrite: boolean }
/** Ai thấy bộ lọc sắp lưu (Q-V-1: một nút, chọn ở khung lưu). */
export type ViewAudience = 'me' | 'tenant';
// [2026-12-03 08:12 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — hai câu khoá dựng từ khoá `shell` (giá trị tiếng Việt giữ nguyên); màn dùng t('views.branch_lock' | 'views.write_lock') để theo ngôn ngữ
export const BRANCH_LOCK = shellT('views.branch_lock');
export const SHARED_WRITE_LOCK = shellT('views.write_lock');

const str = (x: unknown) => (typeof x === 'string' ? x : null);
/** Kết quả core.views.shared.list ⇒ danh sách sạch (mục hỏng bị bỏ, không vỡ menu). */
export function sharedViewsOfResult(r: unknown): SharedViews {
  const o = (r && typeof r === 'object' ? r : {}) as { items?: unknown; canWrite?: unknown };
  const items = (Array.isArray(o.items) ? o.items : []).flatMap((x): SharedView[] => {
    const v = (x ?? {}) as Record<string, unknown>;
    if (typeof v.name !== 'string' || typeof v.search !== 'string') return [];
    return [{ name: v.name, search: v.search, scope: v.scope === 'branch' ? 'branch' : 'tenant', branchId: str(v.branchId), branchCode: str(v.branchCode), by: str(v.by), at: str(v.at) }];
  });
  return { items, canWrite: o.canWrite === true };
}

/** Người lưu dễ đọc: lõi hiện trả mã người ("user:12") — chờ lõi trả tên (LANES §9.4). */
// [2026-12-03 08:12 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — các hàm chữ của phần dùng chung nhận `t` tuỳ chọn (mặc định tiếng Việt ⇒ lời gọi cũ ra đúng câu cũ)
export function sharedViewBy(by: string | null, t: ShellT = shellT): string {
  if (!by) return t('views.by_unknown');
  const m = /^user:(\d+)$/.exec(by);
  return m ? t('views.by_user', { id: m[1]! }) : by;
}
/** Ngày lưu dd/mm theo giờ Việt Nam. */
export function sharedViewDay(at: string | null): string {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  // ICU vi-VN in ngày-tháng bằng "-" (28-11) ⇒ ghép phần để luôn ra 28/11 như mockup
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}`;
}
/** Dòng phụ dưới tên (mockup v1: "Lan · 02/12"). */
export function sharedViewLine(v: Pick<SharedView, 'by' | 'at'>, t: ShellT = shellT): string {
  return [sharedViewBy(v.by, t), sharedViewDay(v.at)].filter(Boolean).join(' · ');
}
/** Nút ✕ của một bộ lọc dùng chung: 'del' (xoá được) · lý do khoá · null (không có quyền ⇒ không vẽ). */
export function sharedDeleteState(v: Pick<SharedView, 'scope'>, canWrite: boolean, t: ShellT = shellT): 'del' | string | null {
  if (!canWrite) return null;
  return v.scope === 'branch' ? t('views.branch_delete_lock') : 'del';
}
/** Bộ lọc dùng chung của ĐƠN VỊ cùng tên (không phân biệt hoa thường) ⇒ lưu sẽ thay nó (Q-V-2). */
export function sharedSameName(items: SharedView[], name: string): SharedView | undefined {
  const n = name.trim().toLowerCase();
  return n ? items.find((x) => x.scope === 'tenant' && x.name.toLowerCase() === n) : undefined;
}
export function sharedOverwriteWarning(v: SharedView, t: ShellT = shellT): string {
  const line = sharedViewLine(v, t);
  return t('views.overwrite', { name: v.name, line: line ? ` (${line})` : '' });
}
// [2026-12-03 08:12 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — `doing` giữ giá trị cũ ('đọc' | 'lưu' | 'xoá') làm mã việc; chữ động từ lấy từ views.doing.*; câu của máy chủ (message) giữ nguyên
const DOING_KEY = { 'đọc': 'views.doing.read', 'lưu': 'views.doing.save', 'xoá': 'views.doing.delete' } as const;
/** Lỗi ghi / đọc của lõi ⇒ một câu có cách sửa + mã (R-ERROR-UX). */
export function sharedViewsError(e: unknown, doing: 'đọc' | 'lưu' | 'xoá', t: ShellT = shellT): string {
  const x = (e ?? {}) as { code?: string; message?: string; requestId?: string };
  const tail = `${x.code ?? 'INTERNAL_ERROR'}${x.requestId ? ` · ${x.requestId}` : ''}`;
  const verb = t(DOING_KEY[doing]);
  if (x.code === 'FORBIDDEN') return t('views.shared_err_forbidden', { doing: verb, tail });
  if (x.code === 'VALIDATION_ERROR' && x.message) return t('views.shared_err_validation', { message: x.message, tail });
  const fix = doing === 'đọc' ? t('views.shared_err_fix_read') : t('views.shared_err_fix');
  return t('views.shared_err', { message: x.message ?? t('views.shared_err_failed', { doing: verb }), fix, tail });
}
/** App chưa gắn core.views.shared.* (không có trong bảng tuyến / máy chủ 404 không phải JSON) ⇒ không vẽ phần dùng chung. */
export function sharedViewsOff(e: unknown): boolean {
  const x = (e ?? {}) as { code?: string; status?: number };
  return x.code === 'NOT_FOUND' && !x.status;
}
