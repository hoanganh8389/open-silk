// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 12:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3a — mô hình THUẦN của bảng lưới, chuyển từ open-ketoan `DataGrid` (133 tệp):
//   lọc theo ô (chữ không dấu, số `>1000` `<0` `100..500`, ô tích "x"/"không"), lọc nhanh theo giá trị, sắp xếp, nhóm nhiều cấp, cộng tổng theo dòng ĐANG HIỆN,
//   cột ghim, tiêu đề hai tầng, nhớ độ rộng / ẩn cột, và dữ liệu xuất cho chỗ cắm `onExport` (Q-UI-2: lõi không kéo exceljs). Không React runtime, không mạng.
import type { ReactNode } from 'react';
import { date as fmtDate, dateTime as fmtDateTime, excelDate, money, num, price, qty, type FormatOptions } from './format.js';

/**
 * Data grid column type controlling formatting, alignment and filtering: text, code, number, money, price, qty, date, datetime or check.
 * @bizcity-role CTR UIX
 */
export type ColType = 'text' | 'code' | 'number' | 'money' | 'price' | 'qty' | 'date' | 'datetime' | 'check';
/**
 * Kind of a grid row: `data`, `group` header or `subtotal`.
 * @bizcity-role CTR UIX
 */
export type RowKind = 'data' | 'group' | 'subtotal';
type Val = string | number | boolean | null | undefined;

/**
 * Cột của bảng — cùng trường với open-ketoan `Column<T>` (đổi import là chạy). `ghim` giữ tên cũ: 'trai' | 'phai'.
 * @bizcity-role CTR UIX
 */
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

/**
 * Chữ của bảng (theo ngôn ngữ).
 * @bizcity-role CTR UIX
 */
export interface GridWords { yes: string; no: string; blank: string; total: string }
/**
 * Vietnamese grid words (yes / no / blank / total) used as the default `GridWords`.
 * @bizcity-role UIX
 */
export const GRID_WORDS_VI: GridWords = { yes: 'Có', no: 'Không', blank: '(Trống)', total: 'Tổng cộng' };

/**
 * Bỏ dấu + chữ thường: "Đà Nẵng" ⇒ "da nang".
 * @bizcity-role FND
 */
export const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
/**
 * Return whether a column type is numeric (`number`, `money`, `price` or `qty`).
 * @bizcity-role UIX
 */
export const isNumeric = (t?: ColType): boolean => t === 'number' || t === 'money' || t === 'price' || t === 'qty';
/**
 * Ô "không có dữ liệu": chuỗi chỉ là gạch / gạch dưới.
 * @bizcity-role CTR UIX
 */
export const BLANK_MARKS: ReadonlySet<string> = new Set(['—', '–', '-', '_']);
/**
 * Return whether a value is a string consisting only of a dash or underscore blank mark (see `BLANK_MARKS`).
 * @bizcity-role UIX
 */
export const isBlankMark = (x: unknown): boolean => typeof x === 'string' && BLANK_MARKS.has(x.trim());

/**
 * Return a cell's raw value via the column's `value` accessor or `row[key]`; `check` columns yield 1 or 0.
 * @bizcity-role UIX
 */
export function valueOf<T>(c: Column<T>, r: T): string | number | null | undefined {
  const v = c.value ? c.value(r) : (r as Record<string, unknown>)[c.key] as Val;
  if (c.type === 'check') return v ? 1 : 0;
  return v as string | number | null | undefined;
}

const YES = new Set(['1', 'x', 'c', 'co', 'true', 'yes', 'y']);
const NO = new Set(['0', 'k', 'khong', 'false', 'no', 'n']);
const toNum = (s: string) => Number(s.replace(/\./g, '').replace(/,/g, '.').replace(/\s/g, ''));

/**
 * Chữ trong ô lọc ⇒ hàm kiểm. Cột số: `>1000` `<=5` `<>0` `100..500`, hoặc chữ số để tìm.
 * @bizcity-role UIX
 */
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

/**
 * Chữ hiện trên ô (lọc nhanh, nhóm).
 * @bizcity-role UIX
 */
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

/**
 * Chữ ô hiện khi cột không tự vẽ (`render`): tiền / số 0 để trống trừ khi `showZero`. Tiền được vẽ riêng ở thành phần.
 * @bizcity-role UIX
 */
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

/**
 * Tên cột là chữ thì dùng tên cột; `title` chỉ thay khi tên không phải chữ (NT-DM-003 E1).
 * @bizcity-role UIX
 */
export const headerTitle = <T>(c: Column<T>): string => (typeof c.header === 'string' && c.header.trim() ? c.header : (c.title ?? c.key));

/**
 * Compare two cell values for sorting: numeric difference for numbers or numeric columns, otherwise locale-aware natural string comparison.
 * @bizcity-role FND UIX
 */
export function compare(a: string | number | null | undefined, b: string | number | null | undefined, numeric: boolean, locale = 'vi'): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (numeric) return Number(a ?? 0) - Number(b ?? 0);
  return String(a ?? '').localeCompare(String(b ?? ''), locale, { numeric: true, sensitivity: 'base' });
}

/* ------------------------------------------------------------------ lọc · sắp · nhóm */

/**
 * Client-side grid view state: text filters per column, quick-filter picks, sort key and direction, and grouping columns.
 * @bizcity-role CTR UIX
 */
export interface GridState {
  filters: Record<string, string>;
  /** Lọc nhanh: cột ⇒ các chữ được giữ. */
  picks: Record<string, ReadonlySet<string>>;
  sort: { key: string; dir: 1 | -1 } | null;
  groups: string[];
}
/**
 * Grid state with no filters, picks, sort or grouping.
 * @bizcity-role UIX
 */
export const EMPTY_GRID_STATE: GridState = { filters: {}, picks: {}, sort: null, groups: [] };
/**
 * Return whether the grid state has any non-blank text filter or quick-filter pick.
 * @bizcity-role UIX
 */
export const hasFilter = (s: GridState): boolean => Object.values(s.filters).some((v) => v.trim()) || Object.keys(s.picks).length > 0;
/**
 * Đang lọc / sắp / nhóm ⇒ dòng đặc biệt (nhóm, cộng nhóm) ẩn, bảng thành danh sách phẳng.
 * @bizcity-role UIX
 */
export const isActive = (s: GridState): boolean => hasFilter(s) || s.sort !== null || s.groups.length > 0;

/**
 * Row in a grid view: the row `r` and its original index `i`.
 * @bizcity-role CTR UIX
 */
export interface ViewRow<T> { r: T; i: number }
/**
 * Result of `applyView`: visible rows, filtered data rows, total data row count and whether filtering / sorting / grouping is active.
 * @bizcity-role CTR UIX
 */
export interface GridView<T> { view: ViewRow<T>[]; dataRows: T[]; dataTotal: number; active: boolean }

/**
 * Apply text filters, quick-filter picks and sort to grid rows, dropping group / subtotal rows when any view option is active, and return a `GridView`.
 * @bizcity-role UIX
 */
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

/**
 * Rendered grid row after grouping: a group header (`kind: 'g'`, title, value, count, level, open) or a data row (`kind: 'r'`).
 * @bizcity-role CTR UIX
 */
export type DisplayRow<T> =
  | { kind: 'g'; key: string; column: string; title: string; value: string; count: number; level: number; open: boolean }
  | { kind: 'r'; r: T; i: number; level: number };

/**
 * Nhóm nhiều cấp theo `groups`; nhóm có khoá trong `closed` thì thu lại. Không nhóm ⇒ danh sách phẳng.
 * @bizcity-role UIX
 */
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

/**
 * Cộng cột theo đơn vị xu (tránh sai số thập phân): 0.1 + 0.2 = 0.3.
 * @bizcity-role FND UIX
 */
export const columnSum = <T>(c: Column<T>, rows: T[]): number => rows.reduce((s, r) => s + Math.round(Number(valueOf(c, r) ?? 0) * 100), 0) / 100;
/**
 * Return whether the grid needs a footer row: `footerLabel` is not `false` and some column has `sum`, `footer` or `footerValue`.
 * @bizcity-role UIX
 */
export const hasFooter = <T>(cols: Column<T>[], footerLabel?: string | false): boolean => footerLabel !== false && cols.some((c) => c.sum || c.footer !== undefined || c.footerValue);

/**
 * Danh sách giá trị cho hộp lọc nhanh: [chữ, số dòng], số theo giá trị số, chữ theo bảng chữ cái.
 * @bizcity-role UIX
 */
export function pickValues<T>(rows: T[], c: Column<T>, rowKind?: (r: T) => RowKind, words: GridWords = GRID_WORDS_VI, o: FormatOptions = {}): [string, number][] {
  const counts = new Map<string, number>();
  for (const r of rows) if ((rowKind?.(r) ?? 'data') === 'data') { const t = textOf(c, r, words, o); counts.set(t, (counts.get(t) ?? 0) + 1); }
  const n = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));
  return [...counts.entries()].sort((a, b) => (isNumeric(c.type) ? n(a[0]) - n(b[0]) : a[0].localeCompare(b[0], o.locale?.slice(0, 2) ?? 'vi', { numeric: true })));
}

/* ------------------------------------------------------------------ cột: độ rộng, ẩn, ghim, hai tầng */

/**
 * Saved grid preferences: column widths by key and hidden column keys (`!key` re-shows a column hidden by default).
 * @bizcity-role CTR UIX
 */
export interface GridPrefs { widths: Record<string, number>; hidden: string[] }
/**
 * Grid preferences with no custom widths and no hidden columns.
 * @bizcity-role UIX
 */
export const EMPTY_PREFS: GridPrefs = { widths: {}, hidden: [] };
/**
 * Tiền tố khoá lưu. App đang có dữ liệu cũ (open-ketoan: `ketoan.grid.`) truyền tiền tố cũ để người dùng không mất độ rộng đã chỉnh.
 * @bizcity-role CTR UIX
 */
export const GRID_PREFIX = 'bizcity.grid.';
type Store = Pick<Storage, 'getItem' | 'setItem'> | undefined | null;
/**
 * Read grid preferences stored under `prefix + key`; return empty preferences when there is no key, no store or the value is invalid.
 * @bizcity-role UIX DAT
 */
export function loadPrefs(store: Store, key?: string, prefix = GRID_PREFIX): GridPrefs {
  if (!key || !store) return { widths: {}, hidden: [] };
  try { return { widths: {}, hidden: [], ...JSON.parse(store.getItem(prefix + key) ?? '{}') }; } catch { return { widths: {}, hidden: [] }; }
}
/**
 * Write grid preferences as JSON under `prefix + key`, silently ignoring storage errors; does nothing without a key or store.
 * @bizcity-role UIX DAT
 */
export function savePrefs(store: Store, key: string | undefined, prefs: GridPrefs, prefix = GRID_PREFIX): void {
  if (!key || !store) return;
  try { store.setItem(prefix + key, JSON.stringify(prefs)); } catch { /* đầy bộ nhớ / chế độ riêng tư: bỏ qua */ }
}
/**
 * Cột ẩn = người dùng ẩn + cột `hidden` sẵn mà người dùng chưa bật lại (`!key`).
 * @bizcity-role UIX
 */
export const hiddenKeys = <T>(cols: Column<T>[], p: GridPrefs): Set<string> =>
  new Set([...p.hidden.filter((k) => !k.startsWith('!')), ...cols.filter((c) => c.hidden && !p.hidden.includes(`!${c.key}`)).map((c) => c.key)]);
/**
 * Return new preferences with a column's visibility toggled, using a `!key` entry to re-show a column hidden by default.
 * @bizcity-role UIX
 */
export function toggleHidden<T>(cols: Column<T>[], p: GridPrefs, key: string): GridPrefs {
  const c = cols.find((x) => x.key === key);
  const visible = !hiddenKeys(cols, p).has(key);
  let hidden = p.hidden.filter((k) => k !== key && k !== `!${key}`);
  if (visible) hidden = [...hidden, key];
  else if (c?.hidden) hidden = [...hidden, `!${key}`];
  return { ...p, hidden };
}
/**
 * Return a column's width: the user's saved width, else the column `width`, else 110 for numeric and 140 for other columns.
 * @bizcity-role UIX
 */
export const colWidth = <T>(c: Column<T>, p: GridPrefs): number => p.widths[c.key] ?? c.width ?? (isNumeric(c.type) ? 110 : 140);

/**
 * Vị trí cột ghim: khoảng cách tới mép theo độ rộng các cột ghim đứng ngoài nó; `edge` = cột ghim trong cùng (kẻ bóng).
 * @bizcity-role UIX
 */
export function pinOffsets<T>(cols: Column<T>[], p: GridPrefs): Map<string, { side: 'left' | 'right'; off: number; edge: boolean }> {
  const out = new Map<string, { side: 'left' | 'right'; off: number; edge: boolean }>();
  { let off = 0; const ds = cols.filter((c) => c.ghim === 'phai'); for (let k = ds.length - 1; k >= 0; k--) { out.set(ds[k]!.key, { side: 'right', off, edge: k === 0 }); off += colWidth(ds[k]!, p); } }
  { let off = 0; const ds = cols.filter((c) => c.ghim === 'trai'); ds.forEach((c, k) => { out.set(c.key, { side: 'left', off, edge: k === ds.length - 1 }); off += colWidth(c, p); }); }
  return out;
}
/**
 * Tiêu đề tầng trên: gộp các cột liền nhau cùng band.
 * @bizcity-role UIX
 */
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

/**
 * Một trang tính đúng những gì đang thấy — cùng hình `luuExcel` của open-ketoan (`excelChuan`) nhận.
 * @bizcity-role CTR UIX
 */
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

/**
 * Build an `ExportSheet` of exactly what the grid shows: visible exportable columns, two-level header merges, typed cell values (numbers, Excel dates) and optional footer totals.
 * @bizcity-role UIX
 */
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

/* ------------------------------------------------------------------ chế độ máy chủ (Q-UI-1): ô lọc ⇔ bộ lọc của lõi */
// [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c — ô lọc kiểu open-ketoan (`>1000`, `100..500`, `01/12/2026`, chữ, `x` / `không`)
//   thành bộ lọc của lõi (bizcity_list@1: field · op · value) chỉ bằng các op mà lõi khai cho trường đó; ngược lại để ô lọc hiện đúng bộ lọc đang có trên URL.

/**
 * Bộ lọc lõi khai cho một trường (meta.list.filters[]).
 * @bizcity-role CTR UIX
 */
export interface CoreFilterMeta { name: string; type: string; ops: string[]; values?: string[]; valueLabels?: Record<string, string> }
/**
 * Server-side list filter: `field`, operator `op` and string `value`.
 * @bizcity-role CTR DAT
 */
export interface CoreFilter { field: string; op: string; value: string }
/**
 * Đọc chữ ô lọc thất bại: lý do để ô báo (không gửi bộ lọc sai lên máy chủ).
 * @bizcity-role CTR UIX
 */
export type CellFilterResult = { ok: true; filters: CoreFilter[] } | { ok: false; reason: 'op' | 'value' };

const NUMERIC_CORE = new Set(['number', 'money', 'integer', 'decimal', 'qty', 'price']);
const OP_SIGN: Record<string, string> = { '>': 'gt', '>=': 'gte', '<': 'lt', '<=': 'lte', '=': 'eq', '<>': 'ne', '!=': 'ne' };
const SIGN_OF: Record<string, string> = { gt: '>', gte: '>=', lt: '<', lte: '<=', ne: '<>' };
/**
 * "01/12/2026" hoặc "2026-12-01" ⇒ "2026-12-01"; khác ⇒ null.
 * @bizcity-role FND
 */
export function isoDay(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return t;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!m) return null;
  const d = +m[1]!, mo = +m[2]!, y = +m[3]!;
  const x = new Date(Date.UTC(y, mo - 1, d));
  if (x.getUTCFullYear() !== y || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const dmy = (iso: string): string => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };

/**
 * Chữ trong ô lọc ⇒ bộ lọc lõi. Rỗng ⇒ không lọc. Op lõi không khai ⇒ `op`; giá trị không đọc được ⇒ `value`.
 * @bizcity-role UIX GRD
 */
export function cellToCoreFilters(text: string, f: CoreFilterMeta, parseNumber: (s: string) => number | null): CellFilterResult {
  const q = text.trim();
  if (!q) return { ok: true, filters: [] };
  const has = (op: string) => f.ops.includes(op);
  const one = (op: string, value: string): CellFilterResult => (has(op) ? { ok: true, filters: [{ field: f.name, op, value }] } : { ok: false, reason: 'op' });
  const range = (a: string, b: string): CellFilterResult => {
    if (has('between')) return { ok: true, filters: [{ field: f.name, op: 'between', value: `${a}..${b}` }] };
    if (has('gte') && has('lte')) return { ok: true, filters: [{ field: f.name, op: 'gte', value: a }, { field: f.name, op: 'lte', value: b }] };
    return { ok: false, reason: 'op' };
  };
  const isNum = NUMERIC_CORE.has(f.type);
  const isDate = f.type === 'date' || f.type === 'datetime';
  if (isNum || isDate) {
    const read = (s: string): string | null => (isNum ? ((n) => (n === null ? null : String(n)))(parseNumber(s)) : isoDay(s));
    const r = /^(.+?)\s*\.\.\s*(.+)$/.exec(q);
    if (r) { const a = read(r[1]!), b = read(r[2]!); return a === null || b === null ? { ok: false, reason: 'value' } : range(a, b); }
    const o = /^(>=|<=|<>|!=|>|<|=)\s*(.+)$/.exec(q);
    const v = read(o ? o[2]! : q);
    if (v === null) return { ok: false, reason: 'value' };
    const op = o ? OP_SIGN[o[1]!]! : 'eq';
    // ngày giờ: "= 01/12/2026" nghĩa là cả ngày đó
    if (f.type === 'datetime' && op === 'eq') return range(v, v);
    return one(op, v);
  }
  if (f.type === 'bool') {
    const x = fold(q);
    if (YES.has(x)) return one('eq', 'true');
    if (NO.has(x)) return one('eq', 'false');
    return { ok: false, reason: 'value' };
  }
  if (f.values?.length) {
    const x = fold(q);
    const hit = f.values.find((v) => fold(v) === x || fold(f.valueLabels?.[v] ?? '') === x)
      ?? f.values.find((v) => fold(f.valueLabels?.[v] ?? v).startsWith(x));
    if (!hit) return { ok: false, reason: 'value' };
    return has('eq') ? one('eq', hit) : one('in', hit);
  }
  const op = ['like', 'prefix', 'eq'].find(has);
  return op ? one(op, q) : { ok: false, reason: 'op' };
}

/**
 * Bộ lọc lõi đang có cho một trường ⇒ chữ hiện trong ô lọc (ngược của cellToCoreFilters).
 * @bizcity-role UIX
 */
export function coreFiltersToCell(filters: CoreFilter[], f: CoreFilterMeta, words: GridWords = GRID_WORDS_VI): string {
  const mine = filters.filter((x) => x.field === f.name);
  if (!mine.length) return '';
  const show = (v: string) => (f.type === 'date' || f.type === 'datetime' ? dmy(v) : v);
  const lo = mine.find((x) => x.op === 'gte'), hi = mine.find((x) => x.op === 'lte');
  if (lo && hi) return `${show(lo.value)}..${show(hi.value)}`;
  const x = mine[0]!;
  if (x.op === 'between') { const [a = '', b = ''] = x.value.split('..'); return a === b && f.type === 'datetime' ? show(a) : `${show(a)}..${show(b)}`; }
  if (f.type === 'bool') return x.value === 'true' ? words.yes : words.no;
  if (x.op in SIGN_OF) return `${SIGN_OF[x.op]}${show(x.value)}`;
  if (f.values?.length) return f.valueLabels?.[x.value] ?? x.value;
  return show(x.value);
}
