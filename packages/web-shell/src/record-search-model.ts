// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 10:15 PM Johnny Chu - Chu Hoàng Anh] S003-20a — mô hình thuần của bảng lệnh Ctrl K phần "bản ghi" (PHASE-005 · 80 §2, S005-F8-1): ngoài màn của menu, ô tìm đầu trang
//   gọi `core.search.query` (GET /api/v1/search, lõi chạy đúng danh sách của từng nguồn với `q` ⇒ cùng quyền, cùng phạm vi, ẩn lưu trữ) và gộp kết quả theo nguồn.
//   Ở đây: khi nào gọi (≥ 2 ký tự, ≤ 100), đường mở một kết quả (route của lõi, không có ⇒ màn chi tiết suy từ metadata màn), danh sách đi được bằng phím, lỗi ⇒ câu.
//   Không React.
import type { ShellT } from './i18n-core.js';
import { loadKind } from './lock-model.js';
import type { ScreenMeta } from './model.js';
import { fold } from './grid-model.js';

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

// [2026-12-08 11:34 PM Johnny Chu - Chu Hoàng Anh] S003-20b — xếp hạng phía màn (lõi trả theo thứ tự mặc định của từng danh sách): so không dấu, không hoa / thường,
//   bỏ khoảng trắng và gạch / chấm (gõ "pt 0012" khớp "PT-0012"). 3 = tên / dòng phụ khớp đúng, 2 = bắt đầu bằng, 1 = còn lại. Trong nhóm: cao trước, bằng nhau giữ thứ tự lõi;
//   nhóm: điểm cao nhất của nhóm trước, bằng nhau giữ thứ tự lõi. Không bỏ kết quả nào.
const squash = (s: string): string => fold(s).replace(/[\s._\-/]+/g, '');
export function matchRank(hit: Pick<RecordHit, 'title' | 'subtitle'>, q: string): 1 | 2 | 3 {
  const k = squash(q);
  if (!k) return 1;
  const fields = [hit.title, hit.subtitle ?? ''].map(squash).filter(Boolean);
  if (fields.some((f) => f === k)) return 3;
  if (fields.some((f) => f.startsWith(k))) return 2;
  return 1;
}
// Array.prototype.sort ổn định (ES2019) ⇒ bằng điểm giữ thứ tự lõi, không cần so chỉ số
const stable = <T>(xs: readonly T[], score: (x: T) => number): T[] => xs.map((x) => ({ x, s: score(x) })).sort((a, b) => b.s - a.s).map((v) => v.x);
export function rankGroups(groups: readonly RecordGroup[], q: string): RecordGroup[] {
  const ranked = groups.map((g) => ({ ...g, hits: stable(g.hits, (h) => matchRank(h, q)) }));
  return stable(ranked, (g) => Math.max(1, ...g.hits.map((h) => matchRank(h, q))));
}

// [2026-12-08 11:57 PM Johnny Chu - Chu Hoàng Anh] S003-20c — mục "Thao tác" trong ô Ctrl K (PHASE-005 · 80 §2 "có cả màn và action: đi tới màn, tạo đơn"): mỗi màn có form và
//   action create (lõi chỉ gửi action người xem được làm ⇒ không có quyền thì không có mục) thành một lệnh "Thêm …" (nhãn của chính action). Tìm theo nhãn + tên màn,
//   không dấu, mọi từ phải có; Enter mở form thêm mới của màn (app dựng đường).
export interface NavCommand { key: string; label: string; href: string; hint?: string }
export function commandsFromScreens(screens: readonly Pick<ScreenMeta, 'key' | 'label' | 'views' | 'actions'>[], toCreate: (screenKey: string) => string): NavCommand[] {
  const out: NavCommand[] = [];
  for (const s of screens) {
    const c = s.views.includes('form') ? s.actions.find((a) => a.verb === 'create') : undefined;
    if (c) out.push({ key: `create:${s.key}`, label: c.label, href: toCreate(s.key), hint: s.label });
  }
  return out;
}
export function searchCommands(commands: readonly NavCommand[], text: string, limit = 5): NavCommand[] {
  const words = fold(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return commands.filter((c) => { const hay = fold(`${c.label} ${c.hint ?? ''}`); return words.every((w) => hay.includes(w)); }).slice(0, limit);
}

/** Các đường đi được bằng phím ↑ ↓ Enter, đúng thứ tự vẽ: màn của menu (và lệnh, gộp sẵn vào `menuHrefs`) trước, rồi bản ghi có đường. */
export const navOrder = (menuHrefs: readonly string[], groups: readonly RecordGroup[]): string[] =>
  [...menuHrefs, ...groups.flatMap((g) => g.hits.filter((h) => h.href).map((h) => h.href!))];

export type RecordState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'done'; groups: RecordGroup[] } | { kind: 'error'; text: string };

/** Gọi lõi (tách khỏi React — test bằng call giả). Không có quyền đọc ⇒ coi như không có bản ghi (ô vẫn tìm màn); phiên hết ⇒ câu đăng nhập lại; lỗi khác ⇒ câu + thử lại. */
export async function runRecordSearch(call: (id: string, input: Record<string, unknown>) => Promise<any>, q: string, t: ShellT, hrefOf?: HrefOf, limit = RECORD_LIMIT): Promise<RecordState> {
  try {
    const r = await call(RECORD_SEARCH_ACTION, { q: q.trim(), limit });
    // [2026-12-08 11:34 PM Johnny Chu - Chu Hoàng Anh] S003-20b — khớp đúng mã / số chứng từ lên đầu (PHASE-005 · 80 §2 "nhận dạng số chứng từ / mã trước")
    return { kind: 'done', groups: rankGroups(recordGroups(r?.groups, hrefOf), q) };
  } catch (e) {
    const k = loadKind(e);
    if (k === 'denied') return { kind: 'done', groups: [] };
    if (k === 'session') return { kind: 'error', text: t('nav.records_session') };
    const msg = (e as { message?: string } | null)?.message;
    return { kind: 'error', text: t('nav.records_error', { message: msg || t('state.error') }) };
  }
}
