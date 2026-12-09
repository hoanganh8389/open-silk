// [2026-11-30 05:47 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — phần THUẦN của thanh Bàn soi (mockup ban-soi.html #i1…#i5, Q-I5-1…4 chủ chấp nhận theo đề xuất)
/**
 * Hàm thuần cho thanh + bảng Bàn soi — không React, không fetch, test được trực tiếp.
 * Dữ liệu vào là đầu ra của `core.inspect.traces` / `core.inspect.trace` / `core.inspect.links` / `core.inspect.caches` (lõi, quyền devtools:read).
 * Không có giá trị khách: lõi đã chuẩn hoá câu SQL (không tham số), đệm chỉ có số đếm + băm khoá.
 */
import type { ViewState } from './model.js';

/** Phần của TraceSummary thanh dùng (lõi trả `Record<string, unknown>` nên đọc phòng thủ). */
export interface TraceSummaryLike {
  traceId: string;
  root?: string;
  durationMs?: number;
  sqlCount?: number;
  sqlMs?: number;
  errors?: number;
  rejected?: number;
  duplicateGroups?: number;
  n1Groups?: number;
  cacheReads?: number;
  cacheHits?: number;
}
export interface SpanLike { spanId: string; parentSpanId?: string; name: string; startMs: number; durationMs: number; error: boolean; attributes?: Record<string, unknown> }
export interface SqlGroupLike { fingerprint: string; op: string; table?: string; text: string; count: number; totalMs: number; callers?: { caller: string; count: number }[]; flags?: string[] }
export interface ActionLike { spanId: string; action: string; outcome: string; code?: string; authz?: string; idempotency?: string; durationMs: number; sql?: { count: number; ms: number } }
export interface CacheGroupLike { cache: string; hits: number; misses: number; stale: number; errors: number; loadMs: number; keys: number }
export interface TraceDetailLike extends TraceSummaryLike { spans?: SpanLike[]; groups?: SqlGroupLike[]; actions?: ActionLike[]; cacheGroups?: CacheGroupLike[] }
export interface LinksLike { events?: { id: string; type: string; deliveries?: { consumer: string; status: string | null; attempts: number | null; lastError: string | null }[] }[]; audit?: unknown[] }

export type Tone = 'warn' | 'bad' | undefined;
export interface BarItem { key: string; label: string; value: string; tone?: Tone; mono?: boolean }

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** "184 ms"; dưới 10 ms giữ một số lẻ kiểu Việt ("4,8 ms"). */
export function fmtMs(ms: unknown): string {
  const v = n(ms);
  return v < 10 ? `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ms` : `${Math.round(v)} ms`;
}
/** 8 ký tự đầu của traceId + "…" (đủ để đối chiếu, không chiếm chỗ thanh). */
export const shortTrace = (id: string): string => (id.length > 8 ? `${id.slice(0, 8)}…` : id);

/** Câu lặp: nhóm có cờ 'duplicate' hoặc 'n1'. Trả số nhóm và số lần nhiều nhất (để ghi "1 nhóm ×12"). */
export function dupInfo(d: TraceDetailLike): { groups: number; maxCount: number } {
  const g = (d.groups ?? []).filter((x) => x.flags?.includes('duplicate') || x.flags?.includes('n1'));
  if (g.length) return { groups: g.length, maxCount: Math.max(...g.map((x) => x.count)) };
  return { groups: Math.max(n(d.duplicateGroups), n(d.n1Groups)), maxCount: 0 };
}

/** Mục trên thanh một dòng (#i1): action / gốc · thời gian · SQL · trùng · đệm · lỗi. Ô "trùng" chỉ có khi có câu lặp. */
export function barItems(d: TraceDetailLike): BarItem[] {
  const top = d.actions?.[0]?.action ?? d.root ?? '';
  const dup = dupInfo(d);
  const reads = n(d.cacheReads), hits = n(d.cacheHits), errs = n(d.errors);
  const items: BarItem[] = [
    { key: 'root', label: 'lượt', value: top, mono: true },
    { key: 'time', label: 'thời gian', value: fmtMs(d.durationMs) },
    { key: 'sql', label: 'SQL', value: `${n(d.sqlCount)} câu · ${fmtMs(d.sqlMs)}` },
  ];
  if (dup.groups > 0) items.push({ key: 'dup', label: 'trùng', value: dup.maxCount ? `${dup.groups} nhóm ×${dup.maxCount}` : `${dup.groups} nhóm`, tone: 'warn' });
  items.push({ key: 'cache', label: 'đệm', value: reads ? `${hits} trúng / ${reads - hits} trượt` : 'không đọc' });
  items.push({ key: 'err', label: 'lỗi', value: String(errs), tone: errs > 0 ? 'bad' : undefined });
  return items;
}

/** Mã trạng thái HTTP của span gốc (thuộc tính chuẩn OTel), không có ⇒ undefined. */
export function httpStatus(d: TraceDetailLike): number | undefined {
  const root = (d.spans ?? []).find((s) => !s.parentSpanId) ?? d.spans?.[0];
  const v = root?.attributes?.['http.response.status_code'];
  return typeof v === 'number' ? v : undefined;
}

export type TabKey = 'overview' | 'errors' | 'sql' | 'actions' | 'events' | 'cache';
export const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Tổng quan' }, { key: 'errors', label: 'Lỗi' }, { key: 'sql', label: 'SQL' },
  { key: 'actions', label: 'Action' }, { key: 'events', label: 'Sự kiện' }, { key: 'cache', label: 'Đệm' },
];

/** Span lỗi kỹ thuật (không tính từ chối đúng luật). */
export const errorSpans = (d: TraceDetailLike): SpanLike[] => (d.spans ?? []).filter((s) => s.error || s.attributes?.['bizcity.outcome'] === 'error');

// [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — mở Bàn soi ở đúng một lượt từ ngoài (nút "trace lỗi"): vị trí nằm trên URL (R-ROUTE)
/** Tham số URL của Bàn soi: `?soi=<traceId>&soi_the=<thẻ>`. F5 / mở link ở tab mới vẫn về đúng lượt, đúng thẻ. */
export const SOI_PARAM = 'soi';
export const SOI_TAB_PARAM = 'soi_the';
/** Sự kiện cửa sổ báo thanh đọc lại URL (pushState không phát popstate). */
export const SOI_EVENT = 'bz:inspector:open';
const TRACE_RE = /^[0-9a-f]{8,64}$/i;

/** Đọc `?soi=` / `?soi_the=`. Mã lượt không phải hex 8…64 ký tự hoặc thẻ lạ ⇒ bỏ (không tin URL). */
export function readSoi(search: string): { traceId?: string; tab?: TabKey } {
  const q = new URLSearchParams(search);
  const id = q.get(SOI_PARAM) ?? '';
  const t = q.get(SOI_TAB_PARAM) ?? '';
  return { ...(TRACE_RE.test(id) ? { traceId: id.toLowerCase() } : {}), ...(TABS.some((x) => x.key === t) ? { tab: t as TabKey } : {}) };
}

/** Đường dẫn tương đối (path + search + hash) của `href` với tham số Bàn soi đặt lại; không có `traceId` ⇒ gỡ tham số. Giữ mọi tham số khác. */
export function soiHref(href: string, traceId?: string, tab?: TabKey): string {
  const u = new URL(href, 'http://x.invalid');
  u.searchParams.delete(SOI_PARAM); u.searchParams.delete(SOI_TAB_PARAM);
  if (traceId && TRACE_RE.test(traceId)) {
    u.searchParams.set(SOI_PARAM, traceId.toLowerCase());
    if (tab && TABS.some((x) => x.key === tab)) u.searchParams.set(SOI_TAB_PARAM, tab);
  }
  return u.pathname + u.search + u.hash;
}

/** Thẻ mở khi URL không nói thẻ nào: lượt có lỗi ⇒ Lỗi (#i3), không ⇒ Tổng quan (#i1). */
export const autoTab = (d: TraceDetailLike): TabKey => (errorSpans(d).length || (d.errors ?? 0) > 0 ? 'errors' : 'overview');

/** Số trên nhãn thẻ (#i1): Lỗi · SQL (kèm số nhóm trùng) · Action · Sự kiện · Đệm (Q-I5-1: có thẻ Đệm). */
export function tabBadges(d: TraceDetailLike, links?: LinksLike): Record<TabKey, { text: string; tone?: Tone } | null> {
  const errs = errorSpans(d).length, dup = dupInfo(d).groups;
  return {
    overview: null,
    errors: { text: String(errs), tone: errs ? 'bad' : undefined },
    sql: { text: dup ? `${n(d.sqlCount)} · ${dup} trùng` : String(n(d.sqlCount)), tone: dup ? 'warn' : undefined },
    actions: { text: String(d.actions?.length ?? 0) },
    events: links ? { text: String(links.events?.length ?? 0) } : null,
    cache: { text: String((d.cacheGroups ?? []).length) },
  };
}

/** Cây span gọn (#i1): con liền nhau cùng tên gộp thành "×N", sâu tối đa `maxDepth`, tối đa `max` dòng. */
export function spanTree(spans: SpanLike[] = [], max = 14, maxDepth = 4): { depth: number; name: string; count: number; error: boolean; ms: number }[] {
  const kids = new Map<string | undefined, SpanLike[]>();
  const ids = new Set(spans.map((s) => s.spanId));
  for (const s of [...spans].sort((a, b) => a.startMs - b.startMs)) {
    const p = s.parentSpanId && ids.has(s.parentSpanId) ? s.parentSpanId : undefined;
    (kids.get(p) ?? kids.set(p, []).get(p)!).push(s);
  }
  const out: { depth: number; name: string; count: number; error: boolean; ms: number }[] = [];
  const walk = (parent: string | undefined, depth: number): void => {
    for (const s of kids.get(parent) ?? []) {
      if (out.length >= max) return;
      const last = out[out.length - 1];
      if (last && last.depth === depth && last.name === s.name && !kids.has(s.spanId)) { last.count++; last.ms += s.durationMs; last.error ||= s.error; continue; }
      out.push({ depth, name: s.name, count: 1, error: s.error, ms: s.durationMs });
      if (depth < maxDepth) walk(s.spanId, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

/** Nhóm SQL theo mặc định: câu lặp lên đầu, rồi theo tổng ms. `onlyDup` = chip "Chỉ câu trùng". */
export function sqlRows(d: TraceDetailLike, onlyDup = false): (SqlGroupLike & { dup: boolean })[] {
  return (d.groups ?? [])
    .map((g) => ({ ...g, dup: !!(g.flags?.includes('duplicate') || g.flags?.includes('n1')) }))
    .filter((g) => !onlyDup || g.dup)
    .sort((a, b) => Number(b.dup) - Number(a.dup) || b.totalMs - a.totalMs);
}

/** Lỗi khi đọc Bàn soi ⇒ trạng thái hiển thị (#i4). NOT_READY = Bàn soi tắt ⇒ 'off': không vẽ thanh. */
export interface InspectorError { code?: string; message?: string; requestId?: string }
export interface ErrorView { state: 'off' | 'forbidden' | 'error'; title: string; message: string; hint: string; code: string; help: string }
export function errorView(e: InspectorError | undefined): ErrorView {
  const code = e?.code ?? 'INTERNAL_ERROR';
  if (code === 'NOT_READY') return { state: 'off', title: '', message: '', hint: '', code, help: '' };
  if (code === 'FORBIDDEN' || code === 'UNAUTHORIZED') {
    return { state: 'forbidden', title: 'Cần quyền devtools:read', code, help: 'quyen.devtools',
      message: 'Bàn soi cho thấy câu SQL và cây span của mọi người trong đơn vị, nên chỉ vai có quyền devtools:read mới mở được.',
      hint: 'Nhờ quản trị cấp quyền ở Cài đặt › Vai & quyền.' };
  }
  if (code === 'NOT_FOUND') {
    return { state: 'error', title: 'Không đọc được lượt này', code, help: 'ban-soi.bo-dem',
      message: e?.message ?? 'Lượt đã bị đẩy khỏi bộ đệm Bàn soi.',
      hint: 'Chọn lượt mới hơn ở ◀ ▶, hoặc chạy lại thao tác.' };
  }
  return { state: 'error', title: 'Bàn soi không đọc được', code, help: 'ban-soi.loi',
    message: e?.message ?? 'Lỗi không rõ khi đọc Bàn soi.',
    hint: e?.requestId ? `Bấm Đọc lại; còn lỗi thì gửi mã yêu cầu ${e.requestId} cho hỗ trợ.` : 'Bấm Đọc lại; còn lỗi thì gửi mã lỗi cho hỗ trợ.' };
}

/** Trạng thái của bảng (bốn trạng thái R-UX-5 + có dữ liệu). */
export function panelState(o: { loading: boolean; error?: InspectorError; traces?: unknown[] }): ViewState | 'off' {
  if (o.error) { const v = errorView(o.error).state; return v === 'off' ? 'off' : v; }
  if (o.loading || !o.traces) return 'loading';
  return o.traces.length ? 'ready' : 'empty';
}

/** ◀ ▶ giữa các lượt gần nhất (danh sách mới nhất trước). Không đi quá hai đầu. */
export function stepTrace(ids: string[], current: string | undefined, dir: -1 | 1): string | undefined {
  if (!ids.length) return undefined;
  const i = current ? ids.indexOf(current) : -1;
  if (i < 0) return ids[0];
  const j = i - dir; // ◀ = cũ hơn = chỉ số lớn hơn
  return ids[Math.min(ids.length - 1, Math.max(0, j))];
}

/** Q-I5-2: thanh hiện mặc định, thu gọn được, nhớ lựa chọn trong máy. Khoá lưu cục bộ (không ra máy chủ). */
export const COLLAPSE_KEY = 'bz-inspector-collapsed';
