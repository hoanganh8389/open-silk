// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 10:15 PM Johnny Chu - Chu Hoàng Anh] S003-20a — mô hình thuần của bảng lệnh Ctrl K phần "bản ghi" (PHASE-005 · 80 §2, S005-F8-1): ngoài màn của menu, ô tìm đầu trang
//   gọi `core.search.query` (GET /api/v1/search, lõi chạy đúng danh sách của từng nguồn với `q` ⇒ cùng quyền, cùng phạm vi, ẩn lưu trữ) và gộp kết quả theo nguồn.
//   Ở đây: khi nào gọi (≥ 2 ký tự, ≤ 100), đường mở một kết quả (route của lõi, không có ⇒ màn chi tiết suy từ metadata màn), danh sách đi được bằng phím, lỗi ⇒ câu.
//   Không React.
import type { ShellT } from './i18n-core.js';
import { loadKind } from './lock-model.js';
import type { ScreenMeta } from './model.js';

export const RECORD_SEARCH_ACTION = 'core.search.query';
/** Lõi đòi q 2–100 ký tự (sau trim). */
export const RECORD_MIN = 2;
export const RECORD_MAX = 100;
/** Gõ liên tục ⇒ chỉ gọi sau khi ngừng gõ chừng này (ms). */
export const RECORD_DEBOUNCE_MS = 250;
/** Mỗi nguồn tối đa (lõi: 1–20, mặc định 5). */
export const RECORD_LIMIT = 5;

export const wantsRecords = (text: string): boolean => { const n = text.trim().length; return n >= RECORD_MIN && n <= RECORD_MAX; };

export interface SearchItem { id: string; title: string; subtitle: string | null; route: string | null }
export interface SearchGroup { source: string; label: string; items: SearchItem[]; more: boolean }
export interface RecordHit { key: string; source: string; id: string; title: string; subtitle: string | null; href: string | null }
export interface RecordGroup { source: string; label: string; more: boolean; hits: RecordHit[] }
/** Đường mở một kết quả khi lõi không gửi `route` (app tự dựng, hoặc `hrefFromScreens`). */
export type HrefOf = (source: string, item: SearchItem) => string | null;

/** Kết quả lõi ⇒ nhóm để vẽ: đường = route của lõi, không có ⇒ `hrefOf`, không có nữa ⇒ null (hiện nhưng không bấm được). Bỏ nhóm rỗng. */
export function recordGroups(groups: readonly SearchGroup[] | null | undefined, hrefOf?: HrefOf): RecordGroup[] {
  return (groups ?? []).filter((g) => g.items.length > 0).map((g) => ({
    source: g.source, label: g.label, more: g.more === true,
    hits: g.items.map((it) => ({ key: `${g.source}#${it.id}`, source: g.source, id: it.id, title: it.title || it.id, subtitle: it.subtitle || null, href: it.route || hrefOf?.(g.source, it) || null })),
  }));
}

/** Nguồn tìm của thực thể = action danh sách của một màn (`list.action`) ⇒ mở màn chi tiết của màn đó. Màn không có chi tiết ⇒ không đường. */
export function hrefFromScreens(screens: readonly Pick<ScreenMeta, 'key' | 'list' | 'detail'>[], toDetail: (screenKey: string, id: string) => string): HrefOf {
  const by = new Map<string, string>();
  for (const s of screens) if (s.list?.action && s.detail && !by.has(s.list.action)) by.set(s.list.action, s.key);
  return (source, item) => { const k = by.get(source); return k && item.id ? toDetail(k, item.id) : null; };
}

/** Các đường đi được bằng phím ↑ ↓ Enter, đúng thứ tự vẽ: màn của menu trước, rồi bản ghi có đường. */
export const navOrder = (menuHrefs: readonly string[], groups: readonly RecordGroup[]): string[] =>
  [...menuHrefs, ...groups.flatMap((g) => g.hits.filter((h) => h.href).map((h) => h.href!))];

export type RecordState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'done'; groups: RecordGroup[] } | { kind: 'error'; text: string };

/** Gọi lõi (tách khỏi React — test bằng call giả). Không có quyền đọc ⇒ coi như không có bản ghi (ô vẫn tìm màn); phiên hết ⇒ câu đăng nhập lại; lỗi khác ⇒ câu + thử lại. */
export async function runRecordSearch(call: (id: string, input: Record<string, unknown>) => Promise<any>, q: string, t: ShellT, hrefOf?: HrefOf, limit = RECORD_LIMIT): Promise<RecordState> {
  try {
    const r = await call(RECORD_SEARCH_ACTION, { q: q.trim(), limit });
    return { kind: 'done', groups: recordGroups(r?.groups, hrefOf) };
  } catch (e) {
    const k = loadKind(e);
    if (k === 'denied') return { kind: 'done', groups: [] };
    if (k === 'session') return { kind: 'error', text: t('nav.records_session') };
    const msg = (e as { message?: string } | null)?.message;
    return { kind: 'error', text: t('nav.records_error', { message: msg || t('state.error') }) };
  }
}
