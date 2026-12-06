// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — màn Hành trình mặt hàng (mockup j0…j11 chủ DUYỆT 2026-12-06, docs/ui/HANH-TRINH-ITEM.md): phần THUẦN.
/**
 * Hàm thuần cho màn Hành trình; thành phần React (journey.tsx) không tự suy gì — chỉ gọi các hàm ở đây.
 * Nguồn: action `core.item.journey` (`GET /api/v1/item-journey`) + hồ sơ vàng (nhãn trạng thái, vai liên kết của chuyển).
 *
 * Luật (HANH-TRINH-ITEM §3):
 *   - `coverage` luôn hiện; `docs-only` KHÔNG vẽ dòng thời gian (không có mục nào để vẽ);
 *   - không tiền: mục chỉ có khoá định danh + số lượng (UIF-R07); bước lạ (`known = false`) và chuỗi trạng thái đứt đánh dấu bằng chữ, không chỉ màu;
 *   - `partial` CHỈ lấy từ máy chủ (Q-UIF-16) — không suy từ số mục, không nói "chưa thanh lý", không đếm mục bị ẩn;
 *   - lọc ở máy khách chỉ thấy các mục ĐÃ TẢI — màn nói rõ khi còn trang chưa tải;
 *   - vị trí nằm trong URL (R-ROUTE): `?nhom=a,b&tu=&den=&giu=&noi=&ct=&dao=1&la=1&chon=<doc_ref>&chuoi=1`.
 */

export interface JourneyEntry {
  doc_ref: string; transition: string; from?: string; to?: string; qty: string; uom: string; at: string;
  purpose?: string; actor?: string; stateVerified?: boolean; typeKey?: string; typeVersion?: number;
  location?: string; lot?: string; serial?: string; holder?: string; asset_id?: string;
  known: boolean | null;
}
export interface JourneyResult { item_id: string; coverage: 'by-item' | 'docs-only'; entries: JourneyEntry[]; nextCursor: string | null; partial?: boolean; note?: string }
export interface JourneyTransition { id: string; from: string; to: string; capability: string; optional?: boolean; link?: string }
export interface JourneyProfile {
  id: string; label?: { vi: string; en?: string }; states: string[]; state_labels?: Record<string, { vi: string; en?: string }>;
  initial: string; terminal: string[]; transitions: JourneyTransition[];
}

export type JourneyViewKind = 'loading' | 'error' | 'denied' | 'docs-only' | 'empty' | 'timeline';

/** Một khối màn ở đúng MỘT trong các trạng thái (R-UX-5). `error.code = FORBIDDEN` ⇒ không quyền. */
export function journeyViewKind(r: JourneyResult | null | undefined, error?: { code?: string } | null): JourneyViewKind {
  if (error) return error.code === 'FORBIDDEN' ? 'denied' : 'error';
  if (!r) return 'loading';
  if (r.coverage === 'docs-only') return 'docs-only';
  return r.entries.length ? 'timeline' : 'empty';
}

// ─────────────────────────────── nhãn ───────────────────────────────
/** Nhãn tiếng Việt của trạng thái theo hồ sơ vàng; thiếu nhãn ⇒ chính mã (không bịa nhãn). */
export function stateLabel(p: JourneyProfile | null | undefined, state: string | undefined): string {
  if (!state) return '—';
  return p?.state_labels?.[state]?.vi ?? state;
}
export const LINK_ROLE_LABEL: Record<string, string> = {
  source: 'lập từ', reverses: 'đảo', replaces: 'thay thế', settles: 'thanh toán', attachesTo: 'đính kèm', ledger: 'ghi sổ', applies: 'áp dụng', uses: 'dùng', adjusts: 'điều chỉnh',
};
export const linkRoleLabel = (role: string | undefined): string => (role ? LINK_ROLE_LABEL[role] ?? role : '');
/** Vai liên kết của một bước, suy từ hồ sơ vàng (chuyển có `link`). Không có ⇒ undefined (màn không đoán). */
export function entryLinkRole(p: JourneyProfile | null | undefined, e: JourneyEntry): string | undefined {
  return p?.transitions.find((t) => t.id === e.transition)?.link;
}
/** Bước đảo / điều chỉnh (vẽ ký hiệu riêng, lọc riêng). */
export const isReversal = (p: JourneyProfile | null | undefined, e: JourneyEntry): boolean => {
  const r = entryLinkRole(p, e); return r === 'reverses' || r === 'adjusts';
};
/** Giờ hiển thị GIỮ NGUYÊN múi giờ của dữ liệu: `2026-11-03T09:05:00+07:00` → `2026-11-03 09:05`. Không đổi sang múi giờ máy. */
export const atLabel = (iso: string): string => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso);
export const dayOf = (iso: string): string => iso.slice(0, 10);

// ─────────────────────────────── lọc + URL ───────────────────────────────
export interface JourneyFilter {
  groups: string[]; from?: string; to?: string; holder?: string; place?: string; doc?: string;
  reversalOnly: boolean; unknownOnly: boolean; select?: string; chain: boolean;
}
export const EMPTY_FILTER: JourneyFilter = { groups: [], reversalOnly: false, unknownOnly: false, chain: false };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TOKEN = /^[A-Za-z0-9_./:-]{1,64}$/;
const DOC = /^[A-Za-z0-9_./:#-]{1,260}$/;

/** Đọc bộ lọc từ chuỗi truy vấn của URL. Giá trị sai khuôn bị BỎ (không lỗi, không giữ rác trong URL). */
export function parseJourneyQuery(search: string): JourneyFilter {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const one = (k: string, re: RegExp) => { const v = q.get(k); return v && re.test(v) ? v : undefined; };
  const groups = (q.get('nhom') ?? '').split(',').filter((g) => /^[a-z][a-z0-9_]{1,39}$/.test(g));
  const from = one('tu', DAY), to = one('den', DAY);
  const f: JourneyFilter = { ...EMPTY_FILTER, groups: [...new Set(groups)], reversalOnly: q.get('dao') === '1', unknownOnly: q.get('la') === '1', chain: q.get('chuoi') === '1' };
  if (from) f.from = from; if (to) f.to = to;
  const holder = one('giu', TOKEN), place = one('noi', TOKEN), doc = one('ct', DOC), select = one('chon', DOC);
  if (holder) f.holder = holder; if (place) f.place = place; if (doc) f.doc = doc; if (select) f.select = select;
  return f;
}
/** Ghi bộ lọc ra chuỗi truy vấn (khoá cố định, thứ tự cố định — cùng bộ lọc ⇒ cùng URL). Rỗng ⇒ ''. */
export function formatJourneyQuery(f: JourneyFilter): string {
  const p: string[] = [];
  const add = (k: string, v: string | undefined) => { if (v) p.push(`${k}=${encodeURIComponent(v).replace(/%2C/gi, ',').replace(/%3A/gi, ':').replace(/%2F/gi, '/')}`); };
  add('nhom', f.groups.length ? [...f.groups].join(',') : undefined); add('tu', f.from); add('den', f.to); add('giu', f.holder); add('noi', f.place); add('ct', f.doc);
  if (f.reversalOnly) p.push('dao=1'); if (f.unknownOnly) p.push('la=1');
  add('chon', f.select); if (f.chain) p.push('chuoi=1');
  return p.length ? `?${p.join('&')}` : '';
}
/** Số bộ lọc đang bật (không tính `chon` / `chuoi` — đó là vị trí xem, không phải lọc). */
export function activeFilterCount(f: JourneyFilter): number {
  return [f.groups.length > 0, !!(f.from || f.to), !!f.holder, !!f.place, !!f.doc, f.reversalOnly, f.unknownOnly].filter(Boolean).length;
}
/** Lọc các mục ĐÃ TẢI (ở máy khách). Thứ tự giữ nguyên. */
export function applyJourneyFilter(entries: readonly JourneyEntry[], f: JourneyFilter, p?: JourneyProfile | null): JourneyEntry[] {
  const g = new Set(f.groups);
  return entries.filter((e) => {
    if (g.size && !g.has(e.transition)) return false;
    const d = dayOf(e.at);
    if (f.from && d < f.from) return false;
    if (f.to && d > f.to) return false;
    if (f.holder && e.holder !== f.holder) return false;
    if (f.place && e.location !== f.place) return false;
    if (f.doc && !e.doc_ref.toLowerCase().includes(f.doc.toLowerCase())) return false;
    if (f.reversalOnly && !isReversal(p, e)) return false;
    if (f.unknownOnly && e.known !== false) return false;
    return true;
  });
}

// ─────────────────────────────── dòng thời gian ───────────────────────────────
export interface JourneyGroup { docRef: string; entries: JourneyEntry[]; from: string; to: string }
/** Gộp các mục LIỀN NHAU cùng chứng từ (12 dòng nhập kho cùng một phiếu ⇒ một nhóm). Không gộp mục cách quãng. */
export function groupByDocument(entries: readonly JourneyEntry[]): JourneyGroup[] {
  const out: JourneyGroup[] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last && last.docRef === e.doc_ref) { last.entries.push(e); last.to = e.at; } else out.push({ docRef: e.doc_ref, entries: [e], from: e.at, to: e.at });
  }
  return out;
}
/**
 * Vị trí chuỗi trạng thái ĐỨT: mục có `from` khác `to` của mục ngay trước (cả hai có khai). Chỉ tính trên chuỗi LIỀN NHAU đã tải
 * (đầu trang không có "mục trước" ⇒ không đứt). Trả tập chỉ số trong `entries`.
 */
export function brokenChainAt(entries: readonly JourneyEntry[]): Set<number> {
  const s = new Set<number>();
  for (let i = 1; i < entries.length; i++) { const a = entries[i - 1]!.to, b = entries[i]!.from; if (a && b && a !== b) s.add(i); }
  return s;
}
/** Trạng thái hiện tại = `to` của mục MỚI NHẤT có `to`. Còn trang chưa tải ⇒ `final = false`: màn nói "theo các mục đã tải". */
export function currentState(entries: readonly JourneyEntry[], hasMore: boolean): { state: string | null; final: boolean } {
  for (let i = entries.length - 1; i >= 0; i--) if (entries[i]!.to) return { state: entries[i]!.to!, final: !hasMore };
  return { state: null, final: !hasMore };
}

export interface JourneySummary {
  steps: number; documents: number; current: { state: string | null; label: string; final: boolean; terminal: boolean };
  firstAt: string | null; lastAt: string | null; verified: number; unverifiedKnown: number; unknown: number; broken: number;
}
/** Sáu ô tóm tắt đầu màn. "đã kiểm / chưa kiểm" chỉ đếm mục máy chủ KHAI `stateVerified`; mục không khai không tính vào đâu. */
export function summarizeJourney(r: Pick<JourneyResult, 'entries' | 'nextCursor'>, p?: JourneyProfile | null): JourneySummary {
  const e = r.entries, more = r.nextCursor !== null;
  const cur = currentState(e, more);
  return {
    steps: e.length, documents: new Set(e.map((x) => x.doc_ref)).size,
    current: { state: cur.state, label: stateLabel(p, cur.state ?? undefined), final: cur.final, terminal: !!(cur.state && p?.terminal.includes(cur.state)) },
    firstAt: e[0]?.at ?? null, lastAt: e[e.length - 1]?.at ?? null,
    verified: e.filter((x) => x.stateVerified === true).length, unverifiedKnown: e.filter((x) => x.stateVerified === false).length,
    unknown: e.filter((x) => x.known === false).length, broken: brokenChainAt(e).size,
  };
}

// ─────────────────────────────── chuỗi chứng từ ───────────────────────────────
export interface ChainNode { docRef: string; visibility: 'shown' | 'hidden' | 'outside' }
/**
 * Một nút của `core.trace.lookup`: có trong `nodes` ⇒ hiện được; `hidden` (ngoài phạm vi chi nhánh / quyền) và ngoài app ⇒ chỉ ghi
 * "Không xem được" — KHÔNG nói vì sao, KHÔNG đếm (j9). Mục `nodes` lạ khuôn bị bỏ.
 */
export function chainNodes(nodes: readonly Record<string, unknown>[]): ChainNode[] {
  const out: ChainNode[] = [];
  for (const n of nodes) {
    const ref = typeof n.docRef === 'string' ? n.docRef : typeof n.id === 'string' ? n.id : null; if (!ref) continue;
    out.push({ docRef: ref, visibility: n.hidden === true ? 'hidden' : n.outside === true || n.external === true ? 'outside' : 'shown' });
  }
  return out;
}

// ─────────────────────────────── bản đồ vòng đời (j8) ───────────────────────────────
export interface MapState { state: string; label: string; visited: boolean; current: boolean; initial: boolean; terminal: boolean }
/** Bản đồ theo hồ sơ vàng: trạng thái đã qua / hiện tại; chuyển tuỳ chọn (`optional`) vẽ mờ ở màn. */
export function lifecycleMap(p: JourneyProfile, entries: readonly JourneyEntry[], hasMore: boolean): { states: MapState[]; transitions: (JourneyTransition & { taken: boolean })[] } {
  const seen = new Set<string>([p.initial]); for (const e of entries) { if (e.from) seen.add(e.from); if (e.to) seen.add(e.to); }
  const cur = currentState(entries, hasMore).state;
  const taken = new Set(entries.map((e) => e.transition));
  return {
    states: p.states.map((s) => ({ state: s, label: stateLabel(p, s), visited: seen.has(s), current: cur === s, initial: p.initial === s, terminal: p.terminal.includes(s) })),
    transitions: p.transitions.map((t) => ({ ...t, taken: taken.has(t.id) })),
  };
}

/** Câu nói về phạm vi: có `partial` từ máy chủ mới nói; không thì không nói gì (không đoán). */
export const partialNote = (r: Pick<JourneyResult, 'partial'>): string | null =>
  r.partial === true ? 'Danh sách đã được lọc theo phạm vi chi nhánh của bạn — có thể chưa đủ các bước của mặt hàng.' : null;
