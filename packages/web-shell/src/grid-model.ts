// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 12:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3a — mô hình THUẦN của bảng lưới, chuyển từ open-ketoan `DataGrid` (133 tệp):
//   lọc theo ô (chữ không dấu, số `>1000` `<0` `100..500`, ô tích "x"/"không"), lọc nhanh theo giá trị, sắp xếp, nhóm nhiều cấp, cộng tổng theo dòng ĐANG HIỆN,
//   cột ghim, tiêu đề hai tầng, nhớ độ rộng / ẩn cột, và dữ liệu xuất cho chỗ cắm `onExport` (Q-UI-2: lõi không kéo exceljs). Không React runtime, không mạng.
import type { ReactNode } from 'react';
import { date as fmtDate, dateTime as fmtDateTime, excelDate, money, num, price, qty, type FormatOptions } from './format.js';

export type ColType = 'text' | 'code' | 'number' | 'money' | 'price' | 'qty' | 'date' | 'datetime' | 'check';
export type RowKind = 'data' | 'group' | 'subtotal';
type Val = string | number | boolean | null | undefined;

/** Cột của bảng — cùng trường với open-ketoan `Column<T>` (đổi import là chạy). `ghim` giữ tên cũ: 'trai' | 'phai'. */
export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Chữ của cột khi `header` không phải chữ (nút Cột, tệp xuất). */
  title?: string;
  /** Nhóm tiêu đề tầng trên, ví dụ "Số dư đầu kỳ"; cột liền nhau cùng band được gộp. */
  band?: string;
  type?: ColType;
  /** Giá trị để lọc, sắp, cộng; mặc định row[key]. */
  value?: (row: T) => Val;
  render?: (row: T) => ReactNode;
  sum?: boolean;
  footer?: ReactNode | ((rows: T[]) => ReactNode);
  footerValue?: (rows: T[]) => number;
  width?: number;
  hidden?: boolean;
  noFilter?: boolean;
  noSort?: boolean;
  bold?: boolean | ((row: T) => boolean);
  showZero?: boolean;
  className?: string;
  noExport?: boolean;
  ghim?: 'phai' | 'trai';
}

/** Chữ của bảng (theo ngôn ngữ). */
export interface GridWords { yes: string; no: string; blank: string; total: string }
export const GRID_WORDS_VI: GridWords = { yes: 'Có', no: 'Không', blank: '(Trống)', total: 'Tổng cộng' };

/** Bỏ dấu + chữ thường: "Đà Nẵng" ⇒ "da nang". */
export const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
export const isNumeric = (t?: ColType): boolean => t === 'number' || t === 'money' || t === 'price' || t === 'qty';
/** Ô "không có dữ liệu": chuỗi chỉ là gạch / gạch dưới. */
export const BLANK_MARKS: ReadonlySet<string> = new Set(['—', '–', '-', '_']);
export const isBlankMark = (x: unknown): boolean => typeof x === 'string' && BLANK_MARKS.has(x.trim());

export function valueOf<T>(c: Column<T>, r: T): string | number | null | undefined {
  const v = c.value ? c.value(r) : (r as Record<string, unknown>)[c.key] as Val;
  if (c.type === 'check') return v ? 1 : 0;
  return v as string | number | null | undefined;
}

const YES = new Set(['1', 'x', 'c', 'co', 'true', 'yes', 'y']);
const NO = new Set(['0', 'k', 'khong', 'false', 'no', 'n']);
const toNum = (s: string) => Number(s.replace(/\./g, '').replace(/,/g, '.').replace(/\s/g, ''));

/** Chữ trong ô lọc ⇒ hàm kiểm. Cột số: `>1000` `<=5` `<>0` `100..500`, hoặc chữ số để tìm. */
export function matcher(text: string, type?: ColType, o: FormatOptions = {}): (v: string | number | null | undefined) => boolean {
  const q = text.trim();
  if (!q) return () => true;
  if (isNumeric(type)) {
    const range = q.match(/^(-?[\d.,]+)\s*\.\.\s*(-?[\d.,]+)$/);
    if (range) { const a = toNum(range[1]!); const b = toNum(range[2]!); return (v) => Number(v ?? 0) >= a && Number(v ?? 0) <= b; }
    const op = q.match(/^(>=|<=|<>|!=|>|<|=)\s*(-?[\d.,]+)$/);
    if (op) {
      const n = toNum(op[2]!);
      return (v) => {
        const x = Number(v ?? 0);
        switch (op[1]) { case '>': return x > n; case '<': return x < n; case '>=': return x >= n; case '<=': return x <= n; case '=': return x === n; default: return x !== n; }
      };
    }
    const digits = q.replace(/[.\s]/g, '').replace(/^-/, '');
    return (v) => String(Math.abs(Number(v ?? 0))).replace('.', ',').includes(digits) || money(Number(v ?? 0), o).includes(q);
  }
  const f = fold(q);
  if (type === 'check') {
    if (YES.has(f)) return (v) => Boolean(v);
    if (NO.has(f)) return (v) => !v;
    return () => true;
  }
  if (type === 'date') return (v) => fold(fmtDate(String(v ?? ''), o)).includes(f) || String(v ?? '').includes(q);
  if (type === 'datetime') return (v) => fold(fmtDateTime(String(v ?? ''), o)).includes(f) || String(v ?? '').includes(q);
  return (v) => fold(String(v ?? '')).includes(f);
}

/** Chữ hiện trên ô (lọc nhanh, nhóm). */
export function textOf<T>(c: Column<T>, r: T, words: GridWords = GRID_WORDS_VI, o: FormatOptions = {}): string {
  const v = valueOf(c, r);
  if (c.type === 'check') return v ? words.yes : words.no;
  if (v === null || v === undefined || v === '') return '';
  switch (c.type) {
    case 'date': return fmtDate(String(v), o);
    case 'datetime': return fmtDateTime(String(v), o);
    case 'money': return money(Number(v), o);
    case 'price': return price(Number(v), o);
    case 'number': return num(Number(v), o);
    case 'qty': return qty(Number(v), o);
    default: return String(v);
  }
}

/** Chữ ô hiện khi cột không tự vẽ (`render`): tiền / số 0 để trống trừ khi `showZero`. Tiền được vẽ riêng ở thành phần. */
export function cellText<T>(c: Column<T>, r: T, o: FormatOptions = {}): string {
  const v = valueOf(c, r);
  if (isBlankMark(v) || v === null || v === undefined) return '';
  const zeroBlank = v === 0 && !c.showZero;
  switch (c.type) {
    case 'money': return money(Number(v), { ...o, blankZero: !c.showZero });
    case 'price': return zeroBlank ? '' : price(Number(v), o);
    case 'number': return zeroBlank ? '' : num(Number(v), o);
    case 'qty': return v || (v === 0 && c.showZero) ? qty(Number(v), o) : '';
    case 'date': return fmtDate(String(v), o);
    case 'datetime': return fmtDateTime(String(v), o);
    case 'check': return v ? '1' : '';
    default: return String(v);
  }
}

/** Tên cột là chữ thì dùng tên cột; `title` chỉ thay khi tên không phải chữ (NT-DM-003 E1). */
export const headerTitle = <T>(c: Column<T>): string => (typeof c.header === 'string' && c.header.trim() ? c.header : (c.title ?? c.key));

export function compare(a: string | number | null | undefined, b: string | number | null | undefined, numeric: boolean, locale = 'vi'): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (numeric) return Number(a ?? 0) - Number(b ?? 0);
  return String(a ?? '').localeCompare(String(b ?? ''), locale, { numeric: true, sensitivity: 'base' });
}

/* ------------------------------------------------------------------ lọc · sắp · nhóm */

export interface GridState {
  filters: Record<string, string>;
  /** Lọc nhanh: cột ⇒ các chữ được giữ. */
  picks: Record<string, ReadonlySet<string>>;
  sort: { key: string; dir: 1 | -1 } | null;
  groups: string[];
}
export const EMPTY_GRID_STATE: GridState = { filters: {}, picks: {}, sort: null, groups: [] };
export const hasFilter = (s: GridState): boolean => Object.values(s.filters).some((v) => v.trim()) || Object.keys(s.picks).length > 0;
/** Đang lọc / sắp / nhóm ⇒ dòng đặc biệt (nhóm, cộng nhóm) ẩn, bảng thành danh sách phẳng. */
export const isActive = (s: GridState): boolean => hasFilter(s) || s.sort !== null || s.groups.length > 0;

export interface ViewRow<T> { r: T; i: number }
export interface GridView<T> { view: ViewRow<T>[]; dataRows: T[]; dataTotal: number; active: boolean }

export function applyView<T>(rows: T[], columns: Column<T>[], s: GridState, rowKind?: (r: T) => RowKind, words: GridWords = GRID_WORDS_VI, o: FormatOptions = {}): GridView<T> {
  const kind = (r: T): RowKind => rowKind?.(r) ?? 'data';
  const active = isActive(s);
  const tests = columns.filter((c) => s.filters[c.key]?.trim()).map((c) => ({ c, ok: matcher(s.filters[c.key]!, c.type, o) }));
  let list = rows.map((r, i) => ({ r, i }));
  if (active) list = list.filter(({ r }) => kind(r) === 'data');
  if (tests.length) list = list.filter(({ r }) => tests.every(({ c, ok }) => ok(valueOf(c, r))));
  const pickCols = columns.filter((c) => s.picks[c.key]);
  if (pickCols.length) list = list.filter(({ r }) => pickCols.every((c) => s.picks[c.key]!.has(textOf(c, r, words, o))));
  if (s.sort) {
    const c = columns.find((x) => x.key === s.sort!.key);
    if (c) { const dir = s.sort.dir; list = [...list].sort((a, b) => dir * compare(valueOf(c, a.r), valueOf(c, b.r), isNumeric(c.type), o.locale?.slice(0, 2))); }
  }
  return { view: list, dataRows: list.filter(({ r }) => kind(r) === 'data').map(({ r }) => r), dataTotal: rows.filter((r) => kind(r) === 'data').length, active };
}

export type DisplayRow<T> =
  | { kind: 'g'; key: string; column: string; title: string; value: string; count: number; level: number; open: boolean }
  | { kind: 'r'; r: T; i: number; level: number };

/** Nhóm nhiều cấp theo `groups`; nhóm có khoá trong `closed` thì thu lại. Không nhóm ⇒ danh sách phẳng. */
export function groupRows<T>(view: ViewRow<T>[], columns: Column<T>[], groups: string[], closed: ReadonlySet<string>, sort: GridState['sort'] = null, words: GridWords = GRID_WORDS_VI, o: FormatOptions = {}): DisplayRow<T>[] {
  const gcols = groups.map((k) => columns.find((c) => c.key === k)).filter((c): c is Column<T> => Boolean(c));
  if (!gcols.length) return view.map(({ r, i }) => ({ kind: 'r' as const, r, i, level: 0 }));
  const out: DisplayRow<T>[] = [];
  const walk = (list: ViewRow<T>[], level: number, path: string) => {
    const c = gcols[level]!;
    const buckets = new Map<string, ViewRow<T>[]>();
    for (const x of list) { const t = textOf(c, x.r, words, o); if (!buckets.has(t)) buckets.set(t, []); buckets.get(t)!.push(x); }
    const dir = sort?.key === c.key ? sort.dir : 1;
    const keys = [...buckets.keys()].sort((a, b) => dir * a.localeCompare(b, o.locale?.slice(0, 2) ?? 'vi', { numeric: true }));
    for (const k of keys) {
      const items = buckets.get(k)!;
      const key = `${path}|${k}`;
      const open = !closed.has(key);
      out.push({ kind: 'g', key, column: c.key, title: headerTitle(c), value: k || words.blank, count: items.length, level, open });
      if (!open) continue;
      if (level + 1 < gcols.length) walk(items, level + 1, key);
      else for (const x of items) out.push({ kind: 'r', r: x.r, i: x.i, level: level + 1 });
    }
  };
  walk(view, 0, '');
  return out;
}

/** Cộng cột theo đơn vị xu (tránh sai số thập phân): 0.1 + 0.2 = 0.3. */
export const columnSum = <T>(c: Column<T>, rows: T[]): number => rows.reduce((s, r) => s + Math.round(Number(valueOf(c, r) ?? 0) * 100), 0) / 100;
export const hasFooter = <T>(cols: Column<T>[], footerLabel?: string | false): boolean => footerLabel !== false && cols.some((c) => c.sum || c.footer !== undefined || c.footerValue);

/** Danh sách giá trị cho hộp lọc nhanh: [chữ, số dòng], số theo giá trị số, chữ theo bảng chữ cái. */
export function pickValues<T>(rows: T[], c: Column<T>, rowKind?: (r: T) => RowKind, words: GridWords = GRID_WORDS_VI, o: FormatOptions = {}): [string, number][] {
  const counts = new Map<string, number>();
  for (const r of rows) if ((rowKind?.(r) ?? 'data') === 'data') { const t = textOf(c, r, words, o); counts.set(t, (counts.get(t) ?? 0) + 1); }
  const n = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));
  return [...counts.entries()].sort((a, b) => (isNumeric(c.type) ? n(a[0]) - n(b[0]) : a[0].localeCompare(b[0], o.locale?.slice(0, 2) ?? 'vi', { numeric: true })));
}

/* ------------------------------------------------------------------ cột: độ rộng, ẩn, ghim, hai tầng */

export interface GridPrefs { widths: Record<string, number>; hidden: string[] }
export const EMPTY_PREFS: GridPrefs = { widths: {}, hidden: [] };
/** Tiền tố khoá lưu. App đang có dữ liệu cũ (open-ketoan: `ketoan.grid.`) truyền tiền tố cũ để người dùng không mất độ rộng đã chỉnh. */
export const GRID_PREFIX = 'bizcity.grid.';
type Store = Pick<Storage, 'getItem' | 'setItem'> | undefined | null;
export function loadPrefs(store: Store, key?: string, prefix = GRID_PREFIX): GridPrefs {
  if (!key || !store) return { widths: {}, hidden: [] };
  try { return { widths: {}, hidden: [], ...JSON.parse(store.getItem(prefix + key) ?? '{}') }; } catch { return { widths: {}, hidden: [] }; }
}
export function savePrefs(store: Store, key: string | undefined, prefs: GridPrefs, prefix = GRID_PREFIX): void {
  if (!key || !store) return;
  try { store.setItem(prefix + key, JSON.stringify(prefs)); } catch { /* đầy bộ nhớ / chế độ riêng tư: bỏ qua */ }
}
/** Cột ẩn = người dùng ẩn + cột `hidden` sẵn mà người dùng chưa bật lại (`!key`). */
export const hiddenKeys = <T>(cols: Column<T>[], p: GridPrefs): Set<string> =>
  new Set([...p.hidden.filter((k) => !k.startsWith('!')), ...cols.filter((c) => c.hidden && !p.hidden.includes(`!${c.key}`)).map((c) => c.key)]);
export function toggleHidden<T>(cols: Column<T>[], p: GridPrefs, key: string): GridPrefs {
  const c = cols.find((x) => x.key === key);
  const visible = !hiddenKeys(cols, p).has(key);
  let hidden = p.hidden.filter((k) => k !== key && k !== `!${key}`);
  if (visible) hidden = [...hidden, key];
  else if (c?.hidden) hidden = [...hidden, `!${key}`];
  return { ...p, hidden };
}
export const colWidth = <T>(c: Column<T>, p: GridPrefs): number => p.widths[c.key] ?? c.width ?? (isNumeric(c.type) ? 110 : 140);

/** Vị trí cột ghim: khoảng cách tới mép theo độ rộng các cột ghim đứng ngoài nó; `edge` = cột ghim trong cùng (kẻ bóng). */
export function pinOffsets<T>(cols: Column<T>[], p: GridPrefs): Map<string, { side: 'left' | 'right'; off: number; edge: boolean }> {
  const out = new Map<string, { side: 'left' | 'right'; off: number; edge: boolean }>();
  { let off = 0; const ds = cols.filter((c) => c.ghim === 'phai'); for (let k = ds.length - 1; k >= 0; k--) { out.set(ds[k]!.key, { side: 'right', off, edge: k === 0 }); off += colWidth(ds[k]!, p); } }
  { let off = 0; const ds = cols.filter((c) => c.ghim === 'trai'); ds.forEach((c, k) => { out.set(c.key, { side: 'left', off, edge: k === ds.length - 1 }); off += colWidth(c, p); }); }
  return out;
}
/** Tiêu đề tầng trên: gộp các cột liền nhau cùng band. */
export function bandCells<T>(cols: Column<T>[]): { band?: string; span: number; key: string }[] {
  const out: { band?: string; span: number; key: string }[] = [];
  if (!cols.some((c) => c.band)) return out;
  for (const c of cols) {
    const last = out[out.length - 1];
    if (last && c.band && last.band === c.band) last.span += 1;
    else out.push({ band: c.band, span: 1, key: c.key });
  }
  return out;
}

/* ------------------------------------------------------------------ xuất (Q-UI-2: chỗ cắm onExport) */

/** Một trang tính đúng những gì đang thấy — cùng hình `luuExcel` của open-ketoan (`excelChuan`) nhận. */
export interface ExportSheet {
  fileName: string;
  name: string;
  rows: (string | number | Date)[][];
  headerRows: number[];
  /** [dòng đầu, cột đầu, dòng cuối, cột cuối] — gộp ô tiêu đề hai tầng. */
  merges: [number, number, number, number][];
  numFmt: Record<number, string>;
  widths: number[];
}

export function exportSheet<T>(a: {
  columns: Column<T>[]; prefs: GridPrefs; view: ViewRow<T>[]; dataRows: T[]; title?: string; fileName?: string; footerLabel?: string | false;
  words?: GridWords; format?: FormatOptions; today?: string;
}): ExportSheet {
  const words = a.words ?? GRID_WORDS_VI; const o = a.format ?? {};
  const hidden = hiddenKeys(a.columns, a.prefs);
  const shown = a.columns.filter((c) => !hidden.has(c.key));
  const xcols = shown.filter((c) => !c.noExport);
  const cellValue = (c: Column<T>, r: T): string | number | Date => {
    const v = valueOf(c, r);
    if (v === null || v === undefined || isBlankMark(v)) return '';
    if (isNumeric(c.type)) return Number(v);
    if (c.type === 'check') return v ? 'x' : '';
    if (c.type === 'date') return excelDate(String(v), false, o) ?? fmtDate(String(v), o);
    if (c.type === 'datetime') return excelDate(String(v), true, o) ?? fmtDateTime(String(v), o);
    return String(v);
  };
  const rows: (string | number | Date)[][] = [];
  const merges: [number, number, number, number][] = [];
  const headerRows: number[] = [];
  const title = a.title ?? '';
  if (title) rows.push([title], []);
  const bands = bandCells(xcols);
  if (bands.length) {
    const r0 = rows.length;
    rows.push(xcols.map((c) => c.band ?? headerTitle(c)), xcols.map((c) => headerTitle(c)));
    headerRows.push(r0, r0 + 1);
    let ci = 0;
    for (const b of bands) {
      if (b.band) { if (b.span > 1) merges.push([r0, ci, r0, ci + b.span - 1]); } else merges.push([r0, ci, r0 + 1, ci]);
      ci += b.span;
    }
  } else { headerRows.push(rows.length); rows.push(xcols.map((c) => headerTitle(c))); }
  for (const { r } of a.view) rows.push(xcols.map((c) => cellValue(c, r)));
  if (hasFooter(shown, a.footerLabel)) {
    rows.push(xcols.map((c, i) => {
      if (c.footerValue) return c.footerValue(a.dataRows);
      if (c.sum) return columnSum(c, a.dataRows);
      if (typeof c.footer === 'string' || typeof c.footer === 'number') return c.footer;
      return i === 0 ? (a.footerLabel || words.total) : '';
    }));
  }
  const numFmt: Record<number, string> = {};
  xcols.forEach((c, ci) => {
    if (c.type === 'qty') numFmt[ci] = '#,##0.###;(#,##0.###)';
    else if (c.type === 'price') numFmt[ci] = '#,##0.####;(#,##0.####)';
    else if (c.type === 'date') numFmt[ci] = 'dd/mm/yyyy';
    else if (c.type === 'datetime') numFmt[ci] = 'dd/mm/yyyy hh:mm';
  });
  const widths = xcols.map((c) => Math.min(60, Math.max(8, Math.round(colWidth(c, a.prefs) / 7))));
  const stamp = a.today ?? new Date().toISOString().slice(0, 10);
  return { fileName: `${a.fileName ?? 'bang'}-${stamp}.xlsx`, name: (title || 'Bang').slice(0, 31), rows, headerRows, merges, numFmt, widths };
}
