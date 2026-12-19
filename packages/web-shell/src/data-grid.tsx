// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-18 03:17 PM Võ Hoàng] PHASE-008 SUC-01d — nút thanh công cụ có thêm lớp riêng (bz-grid-btn-clear / -export / -export-all / -export-page / -columns / -expand / -collapse) để app gắn icon bằng CSS; không đổi hình mặc định (đóng góp)
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 12:26 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3b — thành phần vẽ `DataGrid` chuyển từ open-ketoan (133 tệp): cùng props,
//   mọi phép tính ở grid-model.ts (3a). Phần dính app thành chỗ cắm: xuất tệp (`onExport`, Q-UI-2), tiền tố khoá lưu (`storagePrefix`), khung tự vừa
//   (`fitWithin`). Không react-dom (ADR-0005): hộp lọc nhanh là lớp nổi `position:fixed` trong bảng, không portal. Chữ qua i18n `shell` (grid.*).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as RMouseEvent, type ReactElement, type ReactNode } from 'react';
import { useFormat, useT } from './i18n.js';
import type { ShellT } from './i18n-core.js';
import { styleEl } from './style-el.js';
import { type FormatOptions } from './format.js';
import {
  bandCells, colWidth, EMPTY_PREFS, exportSheet, fitGridHeight, fold, nextSort, hasFilter, hasFooter, headerTitle, hiddenKeys,
  isNumeric, loadPrefs, pickValues, pinOffsets, savePrefs, toggleHidden, type AggregateValue, type Column, type ExportSheet, type GridPrefs, type GridState, type GridWords, type RowKind,
} from './grid-model.js';
import { GridFooter } from './grid-footer.js';
// [2026-12-14 11:51 PM Johnny Chu - Chu Hoàng Anh] VFER-009…012 (#708…#711) — dòng dữ liệu, cây, chi tiết, gộp ô, phím: grid-rows*.ts, grid-merge.ts
import { GridRows, useGridNav, useGridView } from './grid-view.js';
import { type TreeOptions } from './grid-rows-model.js';

export type { TreeOptions } from './grid-rows-model.js';

export { Money } from './grid-footer.js';

export type { Column, ColType, RowKind, ExportSheet, AggregateScope, AggregateValue } from './grid-model.js';
export { registerCellKind, type CellKind, type CellContext, type StatusKindOptions, type RefKindOptions } from './cell-kinds.js';

/**
 * Props of `DataGrid`: rows, columns, row key, storage key and prefix, row click, row kind and class, grouping, top rows, footer and format options.
 * @bizcity-role CTR UIX
 */
export interface DataGridProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T, index: number) => string;
  /** Khoá lưu độ rộng / ẩn hiện cột (mỗi bảng một khoá). */
  storageKey?: string;
  /** Tiền tố khoá lưu — app có dữ liệu cũ (open-ketoan: `ketoan.grid.`) truyền để người dùng không mất cài đặt. */
  storagePrefix?: string;
  onRowClick?: (row: T) => void;
  rowKind?: (row: T) => RowKind;
  rowClassName?: (row: T) => string;
  groupLabel?: (row: T) => ReactNode;
  footerLabel?: string | false;
  topRows?: { key: string; cells: Partial<Record<string, ReactNode>>; label?: ReactNode; className?: string }[];
  /** Extra footer rows; `spans` stretches a cell over several columns. */
  bottomRows?: { key: string; cells: Partial<Record<string, ReactNode>>; label?: ReactNode; spans?: Partial<Record<string, number>> }[];
  emptyText?: string;
  // [2026-12-15 04:13 PM Võ Hoàng] PHASE-008 SUC-01a — chỗ cắm khi trống, sắp phía máy khách, sắp sẵn (đóng góp)
  /** Shown instead of `emptyText` when there is no row to draw, e.g. a picture with a sentence. */
  empty?: ReactNode;
  /** Client mode: a header button sorts ascending → descending → off (`noSort` columns excluded). Server mode sorts through `server.onSort`. */
  sortable?: boolean;
  // [2026-12-18 08:58 AM Võ Hoàng] PHASE-008 SUC-01c — sortTrigger: chỉ sắp bằng nút ↕ riêng, bấm chữ tiêu đề không sắp (open-ketoan S047-43 / S047-45) (đóng góp)
  /** What sorts a column: 'header' (default) — the header text is the sort button; 'button' — a separate ↕ button after the header, clicking the header text does nothing. */
  sortTrigger?: 'header' | 'button';
  /** Client mode: sort applied when the grid opens. */
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  maxHeight?: string;
  minFitHeight?: number;
  /** Bộ chọn khung cuộn mà bảng tự vừa chiều cao theo (open-ketoan: `.ws-panel`); bỏ trống ⇒ theo cửa sổ. */
  fitWithin?: string;
  note?: ReactNode;
  exportName?: string;
  exportTitle?: string;
  /** Chỗ cắm xuất tệp (Q-UI-2): lõi đưa đúng phần đang thấy; không có ⇒ không có nút Xuất. */
  onExport?: (sheet: ExportSheet) => void | Promise<void>;
  onExportAll?: () => void;
  onRowDoubleClick?: (row: T) => void;
  onSelect?: (row: T | null) => void;
  groupable?: boolean;
  exportRef?: { current: (() => void) | null };
  viewRef?: { current: T[] };
  compact?: boolean;
  onFilterChange?: (active: boolean) => void;
  // [2026-12-09 10:54 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột (doc 43 §4) — báo các cột đang ẩn (mỗi lần đổi) cho màn, vd để xuất đúng cột đang hiện
  onHiddenChange?: (hidden: string[]) => void;
  /** Locale + múi giờ hiển thị (mặc định vi-VN, Asia/Ho_Chi_Minh). */
  format?: FormatOptions;
  // [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c — chế độ MÁY CHỦ (Q-UI-1): bảng chỉ có các dòng đã tải, nên lọc / sắp do lõi làm
  //   (ô lọc gửi khi Enter hoặc rời ô; bấm tiêu đề sắp, Shift + bấm thêm cột), không lọc nhanh, không nhóm, không cộng trên trang đang tải (tổng do máy chủ đưa qua `footer`).
  server?: {
    sort: { key: string; dir: 'asc' | 'desc' }[];
    onSort: (key: string, add: boolean) => void;
    sortable?: (key: string) => boolean;
    /** Chữ đang ở mỗi ô lọc (đọc từ URL). */
    filters: Record<string, string>;
    onFilter: (key: string, text: string) => void;
    filterable?: (key: string) => boolean;
    /** Ô lọc đang lỗi (chữ không đọc được): khoá ⇒ câu báo ngắn. */
    filterErrors?: Record<string, string>;
    // [2026-12-09 10:20 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — nút phễu ở tiêu đề mỗi cột lọc được; màn vẽ ruột ô nổi (cùng bộ phép + tham số URL f.<cột>.<phép> với sheet lọc).
    headerFilter?: { active: (key: string) => boolean; render: (key: string, close: () => void) => ReactNode };
  };
  /** Cột tích chọn đầu bảng (thao tác hàng loạt). */
  selection?: { ids: string[]; onChange: (ids: string[]) => void; label: (id: string) => string };
  footerRowClassName?: string;
  // [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-001 (#700) — tổng do máy chủ / app đưa vào, có phạm vi; chế độ máy chủ không có tổng theo bộ lọc thì cộng trang và GHI RÕ "Trang này"
  /** Totals with an explicit scope. In server mode a `sum` column without a `filtered` value shows the loaded rows, labelled "This page". */
  aggregates?: AggregateValue[];
  // [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — cột ẩn do màn giữ (vd lưu theo người qua core.me.meta). `value` undefined ⇒ dùng lựa chọn của máy; đổi / Đặt lại ⇒ onChange (null = Đặt lại).
  hiddenColumns?: { value?: string[]; onChange: (next: string[] | null) => void };
  // [2026-12-10 06:23 PM Johnny Chu - Chu Hoàng Anh] S046-9 #594 — bốn props open-ketoan thêm sau khi lõi chép (lát 3b); cùng hành vi bản app (gon → slim, khongChan → hideCount)
  /** Nhóm sẵn theo các cột này khi mở bảng (chế độ máy chủ bỏ qua: không nhóm). */
  defaultGroups?: string[];
  /** Danh sách gọn: không thanh "số dòng · Xuất · Cột" (thanh nút của màn gọi qua `exportRef` / `columnsRef`), hàng lọc vẫn giữ; dòng tổng ghi "Cộng"; dưới bảng một chân "Tổng số". */
  slim?: boolean;
  /** Với `slim`: ẩn chân "Tổng số" — vẫn hiện khi đang lọc, để có nút Bỏ lọc. */
  hideCount?: boolean;
  /** Nút ngoài bảng mở / đóng hộp ẩn hiện cột. Nút gọi gắn thuộc tính `data-bz-grid-columns` (bấm nó không bị coi là bấm ra ngoài hộp). */
  columnsRef?: { current: (() => void) | null };
  // [2026-12-14 11:51 PM Johnny Chu - Chu Hoàng Anh] VFER-009…012 (#708…#711)
  /** Details opened under a row; not filtered, totalled or exported. */
  renderDetail?: (row: T) => ReactNode;
  /** Which rows have details (default: all). */
  hasDetail?: (row: T) => boolean;
  expandedKeys?: readonly string[];
  onExpandedChange?: (keys: string[]) => void;
  /** Parent / child rows. Turns on keyboard navigation and turns grouping off; `rowKey` must come from the data. */
  tree?: TreeOptions<T>;
  /** Active row for the keyboard. `activeKey`, `onActiveChange`, `onRowActivate` or `navRef` turns navigation on. */
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  /** Enter on the active row (default: `onRowClick`). */
  onRowActivate?: (row: T) => void;
  /** An outside search box forwards its keys: `onKeyDown={(e) => navRef.current?.(e)}`. */
  navRef?: { current: ((e: { key: string; preventDefault(): void }) => boolean) | null };
}

/**
 * Từ số dòng này trở lên chỉ vẽ phần đang thấy.
 * @bizcity-role UIX
 */
export const VIRTUAL_FROM = 400;
const OVERSCAN = 30;

const wordsOf = (t: ShellT): GridWords => ({ yes: t('grid.yes'), no: t('grid.no'), blank: t('grid.blank'), total: t('grid.total'), sum: t('grid.sum') });
const cx = (...a: (string | false | null | undefined)[]): string | undefined => a.filter(Boolean).join(' ') || undefined;
/**
 * Data table with sortable, filterable and groupable columns, value pickers, column chooser, persisted widths and hidden columns, and virtualization for large row counts.
 * @bizcity-role UIX
 */
export function DataGrid<T>(p: DataGridProps<T>) {
  const { t } = useT();
  const words = useMemo(() => wordsOf(t), [t]);
  // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — không truyền `format` ⇒ lấy locale số / múi giờ từ I18nProvider (đóng góp)
  const fmt = useFormat(p.format);
  const n = (x: number) => x.toLocaleString(fmt?.locale ?? 'vi-VN');
  const store = typeof window !== 'undefined' ? (() => { try { return window.localStorage; } catch { return null; } })() : null;

  const [state, setState] = useState<GridState>(() => ({ filters: {}, picks: {}, sort: !p.server && p.defaultSort ? { key: p.defaultSort.key, dir: p.defaultSort.dir === 'desc' ? -1 : 1 } : null, groups: p.server ? [] : [...(p.defaultGroups ?? [])] }));
  const [prefsLocal, setPrefs] = useState<GridPrefs>(() => loadPrefs(store, p.storageKey, p.storagePrefix));
  // [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — cột ẩn lấy từ màn khi có; độ rộng luôn của máy
  const hc = p.hiddenColumns;
  const prefs: GridPrefs = hc?.value ? { ...prefsLocal, hidden: hc.value } : prefsLocal;
  const [selected, setSelected] = useState<string | null>(null);
  const [chooser, setChooser] = useState(false);
  const [picker, setPicker] = useState<{ key: string; x: number; y: number } | null>(null);
  // [2026-12-09 10:20 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — ô nổi lọc cột (chế độ máy chủ)
  const [colPop, setColPop] = useState<{ key: string; x: number; y: number } | null>(null);
  const closeColPop = useCallback(() => setColPop(null), []);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [dropping, setDropping] = useState(false);
  const [fitHeight, setFitHeight] = useState<number | null>(null);
  const [scroll, setScroll] = useState({ top: 0, height: 800 });
  const [rowH, setRowH] = useState(33);
  const [printing, setPrinting] = useState(false);
  const prevRowH = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const chooserRef = useRef<HTMLDivElement>(null);
  // [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c — chế độ máy chủ: ô lọc là bản nháp, gửi khi Enter / rời ô (không gọi máy chủ mỗi phím)
  const srv = p.server; const sel = p.selection;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftOf = (k: string) => drafts[k] ?? srv?.filters[k] ?? '';
  const commit = (k: string) => {
    if (!srv || drafts[k] === undefined) return;
    const v = drafts[k]!;
    setDrafts((d) => { const x = { ...d }; delete x[k]; return x; });
    if (v !== (srv.filters[k] ?? '')) srv.onFilter(k, v);
  };

  const filtering = hasFilter(state);
  const onFilterChange = p.onFilterChange;
  useEffect(() => { onFilterChange?.(filtering); }, [filtering, onFilterChange]);
  useEffect(() => { savePrefs(store, p.storageKey, prefsLocal, p.storagePrefix); }, [prefsLocal, p.storageKey, p.storagePrefix, store]);
  useEffect(() => {
    const on = () => setPrinting(true); const off = () => setPrinting(false);
    window.addEventListener('beforeprint', on); window.addEventListener('afterprint', off);
    return () => { window.removeEventListener('beforeprint', on); window.removeEventListener('afterprint', off); };
  }, []);
  useEffect(() => {
    if (!chooser) return;
    const close = (e: MouseEvent) => {
      const tg = e.target as HTMLElement | null;
      if (chooserRef.current && !chooserRef.current.contains(tg as Node) && !tg?.closest?.('[data-bz-grid-columns]')) setChooser(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [chooser]);

  // Tự vừa chiều cao: phần còn lại của khung (trừ các khối đứng sau bảng), để dòng tổng và thanh cuộn ngang luôn thấy.
  // [2026-12-15 04:13 PM Võ Hoàng] PHASE-008 SUC-01a — G1 không giật: trừ cả khối sau vùng cuộn trong bảng và khối đứng dưới ở mọi lớp bọc tới khung cuộn (bỏ khối nổi fixed / absolute);
  //   khung còn tràn thì thu đúng phần tràn và nhớ (fitGridHeight), đổi cỡ cửa sổ mới tính lại từ đầu (đóng góp)
  const shrinkRef = useRef(0);
  useLayoutEffect(() => {
    if (p.maxHeight) return;
    const fit = () => {
      const wrap = wrapRef.current; const root = rootRef.current;
      if (!wrap || !root || wrap.offsetParent === null) return;
      const panel = p.fitWithin ? (root.closest(p.fitWithin) as HTMLElement | null) : null;
      const scroller = panel && getComputedStyle(panel).overflowY === 'auto' ? panel : null;
      const bottom = scroller ? scroller.getBoundingClientRect().bottom : window.innerHeight;
      const wrapTop = wrap.getBoundingClientRect().top;
      // Khối đứng DƯỚI bảng (không phải khối nằm cạnh, không phải lớp nổi) mới chiếm chỗ của bảng.
      const below = (from: Element | null) => {
        let sum = 0;
        for (let el = from; el; el = el.nextElementSibling) {
          const pos = getComputedStyle(el).position;
          if (pos !== 'fixed' && pos !== 'absolute' && el.getBoundingClientRect().top > wrapTop) sum += (el as HTMLElement).offsetHeight;
        }
        return sum;
      };
      let after = 18 + below(wrap.nextElementSibling);
      for (let el: Element | null = root; el && el !== scroller && el !== document.body; el = el.parentElement) after += below(el.nextElementSibling);
      const frame = scroller ?? (document.scrollingElement as HTMLElement | null);
      const r = fitGridHeight({ bottom, top: wrapTop + (panel?.scrollTop ?? 0), after, min: p.minFitHeight ?? 240, shrink: shrinkRef.current,
        overflow: frame ? frame.scrollHeight - frame.clientHeight : 0, wrapHeight: wrap.offsetHeight });
      shrinkRef.current = r.shrink;
      setFitHeight((old) => (old === r.height ? old : r.height));
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (rootRef.current?.parentElement) ro?.observe(rootRef.current.parentElement);
    const onResize = () => { shrinkRef.current = 0; fit(); };
    window.addEventListener('resize', onResize);
    return () => { ro?.disconnect(); window.removeEventListener('resize', onResize); };
  }, [p.maxHeight, p.minFitHeight, p.fitWithin]);

  const hidden = hiddenKeys(p.columns, prefs);
  const hiddenSig = [...hidden].sort().join('\u0000');
  const onHiddenChange = p.onHiddenChange;
  useEffect(() => { onHiddenChange?.(hiddenSig ? hiddenSig.split('\u0000') : []); }, [hiddenSig, onHiddenChange]);
  const cols = p.columns.filter((c) => !hidden.has(c.key));
  const kindOf = (r: T): RowKind => p.rowKind?.(r) ?? 'data';
  const view$ = useGridView(p, { state, closed, words });
  const { ordered, rows, dataRows, dataTotal, active, display } = view$;
  const virtual = display.length > VIRTUAL_FROM && !printing && !view$.uneven;
  const winStart = virtual ? Math.max(0, Math.floor(scroll.top / rowH) - OVERSCAN) : 0;
  const winEnd = virtual ? Math.min(display.length, Math.ceil((scroll.top + scroll.height) / rowH) + OVERSCAN) : display.length;
  const nav = useGridNav(p, view$, { onSelected: setSelected, wrap: wrapRef, rowHeight: rowH });
  useLayoutEffect(() => {
    if (!virtual) return;
    // Chiều cao dòng = trung bình các dòng đang vẽ; không nhận lại giá trị vừa bỏ (tránh vẽ lại không dừng khi dòng cao thấp khác nhau).
    const trs = [...(wrapRef.current?.querySelectorAll<HTMLElement>('tbody tr.bz-grid-row') ?? [])];
    const h = trs.length ? Math.round((trs.reduce((s, tr) => s + tr.getBoundingClientRect().height, 0) / trs.length) * 2) / 2 : 0;
    if (h && Math.abs(h - rowH) > 1 && Math.abs(h - prevRowH.current) > 1) { prevRowH.current = rowH; setRowH(h); }
    const w = wrapRef.current;
    if (w && w.clientHeight && Math.abs(w.clientHeight - scroll.height) > 1) setScroll({ top: w.scrollTop, height: w.clientHeight });
  });
  const showFooter = hasFooter(cols, p.footerLabel);

  const pins = pinOffsets(cols, prefs);
  const pinStyle = (c: Column<T>, extra?: CSSProperties): CSSProperties | undefined => { const g = pins.get(c.key); return g ? { ...extra, [g.side]: g.off } : extra; };
  const pinClass = (c: Column<T>) => { const g = pins.get(c.key); return g ? cx('bz-grid-pin', `bz-grid-pin-${g.side}`, g.edge && 'bz-grid-pin-edge') : undefined; };
  const tdClass = (c: Column<T>) => cx(isNumeric(c.type) && 'bz-num', c.type === 'code' && 'bz-mono', c.type === 'check' && 'bz-center', c.className, pinClass(c));

  // Kéo giãn cột; cột ghim phải kéo ở mép trái (kéo sang trái là rộng ra).
  const startResize = (key: string, e: RMouseEvent<HTMLSpanElement>, dir = 1) => {
    e.preventDefault(); e.stopPropagation();
    const th = (e.target as HTMLElement).parentElement!;
    const startX = e.clientX; const startW = th.getBoundingClientRect().width;
    const move = (ev: MouseEvent) => setPrefs((s) => ({ ...s, widths: { ...s.widths, [key]: Math.max(32, Math.round(startW + dir * (ev.clientX - startX))) } }));
    const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
  };
  const bands = bandCells(cols);
  const fixedLayout = Object.keys(prefs.widths).length > 0;

  const titleFromPage = () => rootRef.current?.closest('[data-bz-page], main, body')?.querySelector('.bz-page-head h1')?.textContent ?? '';
  const sheet = (): ExportSheet => exportSheet({ columns: p.columns, prefs, view: ordered, dataRows, title: p.exportTitle ?? titleFromPage(), fileName: p.exportName ?? p.storageKey,
    footerLabel: p.footerLabel, slim: !!p.slim && !p.compact, words, format: fmt });
  const doExport = () => { if (p.onExport) void p.onExport(sheet()); };
  if (p.exportRef) p.exportRef.current = p.onExport ? doExport : null;
  if (p.columnsRef) p.columnsRef.current = () => setChooser((v) => !v);
  if (p.viewRef) p.viewRef.current = dataRows;

  const pickerCol = picker ? p.columns.find((c) => c.key === picker.key) : undefined;
  const setPick = (key: string, sel: Set<string> | null) => setState((s) => { const picks = { ...s.picks }; if (sel) picks[key] = sel; else delete picks[key]; return { ...s, picks }; });
  const resetAll = () => setState({ filters: {}, picks: {}, sort: null, groups: [] });
  const span = cols.length + (sel ? 1 : 0) || 1;
  const selTd = sel ? <td className="bz-grid-sel" /> : null;

  const chooserDrop = <div className="bz-grid-drop" role="dialog" aria-label={t('grid.columns_title')}>
            <button type="button" className="bz-grid-btn bz-grid-reset" onClick={() => { setPrefs({ widths: {}, hidden: [] }); hc?.onChange(null); }}>{t('grid.reset')}</button>
            {p.columns.map((c) => <label key={c.key} className="bz-grid-opt"><input type="checkbox" checked={!hidden.has(c.key)} onChange={() => (hc ? hc.onChange(toggleHidden(p.columns, prefs, c.key).hidden) : setPrefs((s) => toggleHidden(p.columns, s, c.key)))} /> {headerTitle(c)}{c.band ? <span className="bz-grid-muted"> ({c.band})</span> : null}</label>)}
          </div>;
  const slim = !!p.slim && !p.compact;

  return (
    <div className={cx('bz-grid', p.compact && 'bz-grid-compact', slim && 'bz-grid-slim')} ref={rootRef}>
      {slim && <div className="bz-grid-chooser bz-grid-chooser-slim" ref={chooserRef}>{chooser && chooserDrop}</div>}
      {!p.compact && !slim && <div className="bz-grid-tools">
        <span className="bz-grid-count">
          {srv ? t('grid.loaded', { count: n(dataRows.length) }) : active ? t('grid.rows_of', { shown: n(dataRows.length), total: n(dataTotal) }) : t('grid.rows', { count: n(dataRows.length) })}
          {p.note ? <> · {p.note}</> : null}
        </span>
        <span className="bz-grid-sp" />
        {p.tree && <>
          <button type="button" className="bz-grid-btn bz-grid-btn-expand" onClick={view$.expandAll}>{t('grid.expand_all')}</button>
          <button type="button" className="bz-grid-btn bz-grid-btn-collapse" onClick={() => view$.exp.set([])}>{t('grid.collapse_all')}</button>
        </>}
        {active && <button type="button" className="bz-grid-btn bz-grid-btn-clear" onClick={resetAll}>{t('grid.clear')}</button>}
        {p.onExportAll ? <>
          <button type="button" className="bz-grid-btn bz-grid-btn-export-all" onClick={() => p.onExportAll?.()} title={t('grid.export_all_title')}>{t('grid.export_all')}</button>
          {p.onExport && <button type="button" className="bz-grid-btn bz-grid-btn-export-page" onClick={doExport} title={t('grid.export_page_title')}>{t('grid.export_page')}</button>}
        </> : p.onExport && !p.exportRef ? <button type="button" className="bz-grid-btn bz-grid-btn-export" onClick={doExport} title={t('grid.export_title')}>{t('grid.export')}</button> : null}
        <div className="bz-grid-chooser" ref={chooserRef}>
          <button type="button" className="bz-grid-btn bz-grid-btn-columns" aria-expanded={chooser} onClick={() => setChooser((v) => !v)} title={t('grid.columns_title')}>{t('grid.columns')}</button>
          {chooser && chooserDrop}
        </div>
      </div>}
      {p.groupable && !srv && !p.tree && <div className={cx('bz-grid-groupby', dropping && 'bz-over')}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('text/bz-grid-col')) { e.preventDefault(); setDropping(true); } }}
        onDragLeave={() => setDropping(false)}
        onDrop={(e) => { e.preventDefault(); setDropping(false); const k = e.dataTransfer.getData('text/bz-grid-col'); if (k && !state.groups.includes(k)) setState((s) => ({ ...s, groups: [...s.groups, k] })); }}>
        {state.groups.length === 0 ? <span className="bz-grid-muted">{t('grid.group_drop')}</span> : state.groups.map((k, gi) => {
          const c = p.columns.find((x) => x.key === k);
          return <span key={k} className="bz-grid-chip">{gi > 0 && <span className="bz-grid-muted">›</span>}{c ? headerTitle(c) : k}
            <button type="button" title={t('grid.ungroup')} aria-label={t('grid.ungroup')} onClick={() => setState((s) => ({ ...s, groups: s.groups.filter((x) => x !== k) }))}>×</button></span>;
        })}
        {state.groups.length > 0 && <>
          <span className="bz-grid-sp" />
          <button type="button" className="bz-grid-btn" onClick={() => setClosed(new Set())}>{t('grid.expand_all')}</button>
          <button type="button" className="bz-grid-btn" onClick={() => setClosed(new Set(display.flatMap((d) => (d.kind === 'g' && d.level === 0 ? [d.key] : []))))}>{t('grid.collapse_all')}</button>
        </>}
      </div>}
      <div className="bz-grid-wrap" ref={wrapRef}
        onScroll={virtual ? (e) => { const el = e.currentTarget; setScroll({ top: el.scrollTop, height: el.clientHeight }); } : undefined}
        style={p.maxHeight ? { maxHeight: p.maxHeight } : fitHeight ? { maxHeight: fitHeight } : undefined}>
        <table className={cx('bz-grid-table', nav.on && 'bz-grid-nav')} {...nav.table} style={fixedLayout ? { tableLayout: 'fixed', width: cols.reduce((s, c) => s + colWidth(c, prefs), 0), minWidth: 0 } : undefined}>
          <colgroup>{sel && <col className="bz-grid-selcol" />}{cols.map((c) => <col key={c.key} style={{ width: prefs.widths[c.key] ?? c.width ?? (virtual || fixedLayout ? colWidth(c, prefs) : undefined) }} />)}</colgroup>
          <thead>
            {bands.length > 0 && <tr className="bz-grid-bands">{sel && <th className="bz-band bz-band-empty" />}{bands.map((b) => (b.band ? <th key={b.key} colSpan={b.span} className="bz-band">{b.band}</th> : <th key={b.key} className="bz-band bz-band-empty" />))}</tr>}
            <tr>{sel && <th scope="col" className="bz-grid-sel" />}{cols.map((c) => {
              const sk = srv?.sort.find((x) => x.key === c.key);
              const canSort = !!srv && (srv.sortable ? srv.sortable(c.key) : !c.noSort);
              const mark = sk ? `${sk.dir === 'asc' ? ' ↑' : ' ↓'}${srv!.sort.length > 1 ? srv!.sort.indexOf(sk) + 1 : ''}` : '';
              const cs = !srv && state.sort?.key === c.key ? state.sort : null;
              const clientSort = !srv && !!p.sortable && !c.noSort;
              const sortButton = p.sortTrigger === 'button';
              return (
              <th key={c.key} scope="col" draggable={!!p.groupable && !srv && !c.noFilter} aria-sort={sk ? (sk.dir === 'asc' ? 'ascending' : 'descending') : cs ? (cs.dir === 1 ? 'ascending' : 'descending') : undefined}
                onDragStart={(e) => { e.dataTransfer.setData('text/bz-grid-col', c.key); e.dataTransfer.effectAllowed = 'copy'; }}
                className={cx(isNumeric(c.type) && 'bz-num', c.type === 'check' && 'bz-center', c.className, pinClass(c))} style={pinStyle(c)} title={c.title}>
                {sortButton
                  ? <>{c.header}{(canSort || clientSort) && <button type="button" className={cx('bz-grid-sort-btn', (sk || cs) && 'bz-on')} title={t(canSort ? 'list.sort_hint' : 'grid.sort_hint')} aria-label={`${t(canSort ? 'list.sort_hint' : 'grid.sort_hint')}: ${headerTitle(c)}`}
                      onClick={(e) => { e.stopPropagation(); if (canSort) srv!.onSort(c.key, e.shiftKey); else setState((s) => ({ ...s, sort: nextSort(s.sort, c.key) })); }}>{sk ? mark.trim() : cs ? (cs.dir === 1 ? '↑' : '↓') : '↕'}</button>}</>
                  : canSort ? <button type="button" className="bz-grid-sort" title={t('list.sort_hint')} onClick={(e) => srv!.onSort(c.key, e.shiftKey)}>{c.header}{mark}</button>
                  : clientSort ? <button type="button" className="bz-grid-sort" title={t('grid.sort_hint')} onClick={() => setState((s) => ({ ...s, sort: nextSort(s.sort, c.key) }))}>{c.header}{cs ? (cs.dir === 1 ? ' ↑' : ' ↓') : ''}</button>
                  : c.header}
                {!c.noFilter && !srv && <button type="button" className={cx('bz-grid-funnel', state.picks[c.key] && 'bz-on')} title={t('grid.quick_filter')} aria-label={`${t('grid.quick_filter')}: ${headerTitle(c)}`}
                  onClick={(e) => { e.stopPropagation(); const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPicker(picker?.key === c.key ? null : { key: c.key, x: Math.min(b.left, window.innerWidth - 300), y: b.bottom + 4 }); }}>▾</button>}
                {srv?.headerFilter && (srv.filterable ? srv.filterable(c.key) : !c.noFilter) && <button type="button" className={cx('bz-grid-funnel', srv.headerFilter.active(c.key) && 'bz-on')} data-col={c.key}
                  title={t('grid.col_filter')} aria-label={`${t('grid.col_filter')}: ${headerTitle(c)}`} aria-haspopup="dialog" aria-expanded={colPop?.key === c.key}
                  onClick={(e) => { e.stopPropagation(); const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); setColPop(colPop?.key === c.key ? null : { key: c.key, x: Math.max(0, Math.min(b.left, window.innerWidth - 340)), y: b.bottom + 4 }); }}>▾</button>}
                <span className={cx('bz-grid-resize', c.ghim === 'phai' && 'bz-grid-resize-left')} title={t('grid.resize')} onMouseDown={(e) => startResize(c.key, e, c.ghim === 'phai' ? -1 : 1)} onClick={(e) => e.stopPropagation()} />
              </th>);
            })}
            </tr>
            {!p.compact && <tr className="bz-grid-filter">{sel && <th className="bz-grid-sel" />}{cols.map((c) => (
              <th key={c.key} className={pinClass(c)} style={pinStyle(c)}>
                {srv ? ((srv.filterable ? srv.filterable(c.key) : !c.noFilter) && <input size={1} value={draftOf(c.key)} aria-label={`${t('grid.filter')}: ${headerTitle(c)}`}
                  aria-invalid={srv.filterErrors?.[c.key] ? true : undefined} title={srv.filterErrors?.[c.key] ?? t('grid.filter_enter')}
                  onChange={(e) => { const v = e.target.value; setDrafts((d) => ({ ...d, [c.key]: v })); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') commit(c.key); if (e.key === 'Escape') setDrafts((d) => { const x = { ...d }; delete x[c.key]; return x; }); }}
                  onBlur={() => commit(c.key)}
                  placeholder={isNumeric(c.type) ? t('grid.filter_num') : '⌕'} className={isNumeric(c.type) ? 'bz-num' : undefined} />)
                : !c.noFilter && <input size={1} value={state.filters[c.key] ?? ''} aria-label={`${t('grid.filter')}: ${headerTitle(c)}`}
                  onChange={(e) => { const v = e.target.value; setState((s) => ({ ...s, filters: { ...s.filters, [c.key]: v } })); }}
                  placeholder={isNumeric(c.type) ? t('grid.filter_num') : '⌕'} className={isNumeric(c.type) ? 'bz-num' : undefined} />}
              </th>))}
            </tr>}
          </thead>
          <tbody>
            {!active && p.topRows?.map((x) => <tr key={x.key} className={x.className ?? 'bz-grid-grouped'}>
              {selTd}{cols.map((c, i) => <td key={c.key} className={tdClass(c)} style={pinStyle(c)}>{i === 0 && x.label !== undefined ? x.label : x.cells[c.key] ?? null}</td>)}</tr>)}
            {display.length === 0 && <tr><td colSpan={span} className="bz-grid-empty">{p.empty ?? p.emptyText ?? t('grid.empty')}</td></tr>}
            {virtual && winStart > 0 && <tr className="bz-grid-spacer" style={{ height: winStart * rowH }}><td colSpan={span} /></tr>}
            <GridRows p={p} view={view$} nav={nav} cols={cols} from={winStart} to={winEnd} columnCount={span} selected={selected} setSelected={setSelected} words={words} count={n} tdClass={tdClass} tdStyle={pinStyle}
              toggleGroup={(key) => setClosed((s) => { const x = new Set(s); if (x.has(key)) x.delete(key); else x.add(key); return x; })} />
            {virtual && winEnd < display.length && <tr className="bz-grid-spacer" style={{ height: (display.length - winEnd) * rowH }}><td colSpan={span} /></tr>}
          </tbody>
          <GridFooter cols={cols} dataRows={dataRows} rows={rows} rowKey={p.rowKey} selectedIds={sel?.ids} server={!!srv} active={active} footerLabel={p.footerLabel} slim={slim}
            showTotal={showFooter} aggregates={p.aggregates} bottomRows={p.bottomRows} footerRowClassName={p.footerRowClassName} format={fmt} tdClass={tdClass} tdStyle={pinStyle} />
        </table>
      </div>
      {slim && (!p.hideCount || active) && <div className="bz-grid-foot">
        <span>{t('grid.count_label')}: <b>{n(dataRows.length)}</b>{active ? <span className="bz-grid-muted"> / {n(dataTotal)}{t('grid.filtering')}</span> : null}{p.note ? <span className="bz-grid-muted"> · {p.note}</span> : null}</span>
        {active && <button type="button" className="bz-grid-btn bz-grid-btn-clear" onClick={resetAll}>{t('grid.clear')}</button>}
      </div>}
      {colPop && srv?.headerFilter && <PopShell x={colPop.x} y={colPop.y} label={`${t('grid.col_filter')}: ${headerTitle(p.columns.find((c) => c.key === colPop.key) ?? { key: colPop.key, header: colPop.key })}`} onClose={closeColPop}>
        {srv.headerFilter.render(colPop.key, closeColPop)}</PopShell>}
      {picker && pickerCol && <ValuePicker x={picker.x} y={picker.y} values={pickValues(rows, pickerCol, p.rowKind, words, fmt)} selected={state.picks[pickerCol.key]}
        onApply={(sel) => { setPick(pickerCol.key, sel); setPicker(null); }} onClose={() => setPicker(null)} />}
    </div>
  );
}

// [2026-12-09 10:20 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — vỏ ô nổi dùng chung: vị trí cố định dưới tiêu đề, Esc / bấm ra ngoài để đóng; ruột do màn đưa.
/**
 * Positioned popover dialog at `x`/`y` that closes on outside click or Escape, used as the shell for grid pickers.
 * @bizcity-role UIX
 */
export function PopShell({ x, y, label, onClose, children }: { x: number; y: number; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  const top = typeof window !== 'undefined' ? Math.max(0, Math.min(y, window.innerHeight - 320)) : y;
  return <div className="bz-grid-picker bz-grid-colpop" ref={ref} role="dialog" aria-label={label} style={{ left: x, top }}>{children}</div>;
}

/**
 * Hộp lọc nhanh: tích các giá trị của cột (có ô tìm, chọn tất cả). Esc / bấm ra ngoài để đóng.
 * @bizcity-role UIX
 */
export function ValuePicker({ x, y, values, selected, onApply, onClose }: {
  x: number; y: number; values: [string, number][]; selected?: ReadonlySet<string>; onApply: (sel: Set<string> | null) => void; onClose: () => void;
}) {
  const { t } = useT();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Set<string>>(() => new Set(selected ?? values.map(([v]) => v)));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  const fq = fold(q);
  const shown = values.filter(([v]) => !q || fold(v).includes(fq)).slice(0, 2000);
  const allShown = shown.every(([v]) => sel.has(v));
  const toggleAll = () => setSel((s) => { const x2 = new Set(s); for (const [v] of shown) { if (allShown) x2.delete(v); else x2.add(v); } return x2; });
  const top = typeof window !== 'undefined' ? Math.min(y, window.innerHeight - 380) : y;
  return <div className="bz-grid-picker" ref={ref} role="dialog" aria-label={t('grid.quick_filter')} style={{ left: x, top }}>
    <input autoFocus className="bz-input" placeholder={t('grid.pick_search')} value={q} onChange={(e) => setQ(e.target.value)} />
    <label className="bz-grid-opt bz-all"><input type="checkbox" checked={allShown} onChange={toggleAll} /> {q ? t('grid.pick_all_found') : t('grid.pick_all')}</label>
    <div className="bz-grid-picker-list">
      {shown.map(([v, c]) => <label key={v} className="bz-grid-opt"><input type="checkbox" checked={sel.has(v)} onChange={() => setSel((s) => { const x2 = new Set(s); if (x2.has(v)) x2.delete(v); else x2.add(v); return x2; })} />
        <span className="bz-v">{v || t('grid.blank')}</span><span className="bz-grid-muted bz-n">{c}</span></label>)}
      {values.length > shown.length && !q && <div className="bz-grid-muted">{t('grid.pick_more')}</div>}
    </div>
    <div className="bz-grid-picker-foot">
      <button type="button" className="bz-grid-btn" onClick={() => onApply(null)}>{t('grid.pick_clear')}</button>
      <span className="bz-grid-sp" />
      <button type="button" className="bz-grid-btn" onClick={onClose}>{t('common.cancel')}</button>
      <button type="button" className="bz-grid-btn bz-grid-btn-primary" disabled={sel.size === 0} onClick={() => onApply(sel.size === values.length ? null : sel)}>{t('ui.confirm')}</button>
    </div>
  </div>;
}

// [2026-12-08 12:26 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3b — CSS bảng chỉ đọc token; bản in ẩn công cụ, vẽ đủ dòng.
/**
 * CSS string for `DataGrid`: toolbar, group-by bar, chips, column chooser, value picker, footer and table cells.
 * @bizcity-role UIX
 */
export const DATA_GRID_CSS = `
.bz-grid{display:grid;min-width:0;border:1px solid var(--border);border-radius:var(--radius);background:var(--card)}
.bz-grid-tools,.bz-grid-groupby{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-1) var(--space-3);border-bottom:1px solid var(--border);font-size:var(--fs-sm)}
.bz-grid-groupby{min-height:var(--control);background:var(--muted)}
.bz-grid-groupby.bz-over{outline:1px dashed var(--primary);outline-offset:-3px;background:var(--primary-soft)}
.bz-grid-sp{flex:1}
.bz-grid-muted,.bz-grid-count{color:var(--muted-foreground)}
.bz-grid-chip{display:inline-flex;align-items:center;gap:var(--space-1);padding:0 var(--space-1) 0 var(--space-2);border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--card)}
.bz-grid-chip button{border:0;background:none;cursor:pointer;color:var(--muted-foreground)}
.bz-grid-chip button:hover{color:var(--destructive)}
.bz-grid-chooser{position:relative}
.bz-grid-chooser-slim{height:0;display:flex;justify-content:flex-end}
.bz-grid-foot{display:flex;align-items:center;gap:var(--space-3);padding:var(--space-1) var(--space-2);font-size:var(--fs-sm);border-top:1px solid var(--border)}
.bz-grid-drop{position:absolute;right:0;top:100%;z-index:20;display:flex;flex-direction:column;gap:var(--space-1);max-height:360px;overflow:auto;min-width:220px;padding:var(--space-2);border:1px solid var(--border);border-radius:var(--radius);background:var(--popover);box-shadow:var(--shadow)}
.bz-grid-reset{position:sticky;top:0}
.bz-grid-opt{display:flex;align-items:center;gap:var(--space-2);padding:2px var(--space-1);border-radius:var(--radius-sm);cursor:pointer}
.bz-grid-opt:hover{background:var(--selected)}
.bz-grid-opt.bz-all{font-weight:600;border-bottom:1px solid var(--border)}
.bz-grid-wrap{overflow:auto;min-height:120px}
.bz-grid-table{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font-size:var(--fs-sm)}
.bz-grid-table thead{position:sticky;top:0;z-index:3}
.bz-grid-table th{position:relative;padding:var(--space-1) var(--space-2);background:var(--muted);color:var(--foreground);text-align:left;font-weight:600;border-bottom:1px solid var(--border);border-right:1px solid var(--border);white-space:nowrap}
.bz-grid-table th[draggable="true"]{cursor:grab}
.bz-grid-table th.bz-band{text-align:center}
.bz-grid-table th.bz-band-empty{background:var(--card)}
.bz-grid-table td{padding:var(--space-1) var(--space-2);border-bottom:1px solid var(--border);border-right:1px solid var(--border);white-space:nowrap;max-width:460px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle;background:var(--card)}
.bz-grid-table .bz-num{text-align:right;font-variant-numeric:tabular-nums}
.bz-grid-table .bz-mono{font-family:var(--font-mono)}
.bz-grid-table .bz-center{text-align:center}
.bz-grid-table .bz-strong{font-weight:700}
.bz-grid-table tbody tr:hover td{background:var(--selected)}
.bz-grid-table tbody tr.bz-selected td{background:var(--primary-soft)}
.bz-grid-table tr.bz-click{cursor:pointer}
.bz-grid-table tr.bz-grid-grouped td,.bz-grid-table tr.bz-grid-grouprow td{background:var(--muted);font-weight:600}
.bz-grid-table tr.bz-grid-grouprow{cursor:pointer}
.bz-grid-table tfoot td{position:sticky;bottom:0;background:var(--muted);font-weight:700;border-top:1px solid var(--border-strong)}
.bz-grid-empty{text-align:center;padding:var(--space-5);color:var(--muted-foreground)}
.bz-grid-filter th{padding:2px var(--space-1);background:var(--card)}
.bz-grid-filter input{width:100%;min-width:40px;height:var(--control-sm);padding:0 var(--space-1);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground);font:inherit}
.bz-grid-filter input:focus{outline:2px solid var(--primary-soft);border-color:var(--primary)}
.bz-grid-funnel{margin-left:var(--space-1);padding:0 2px;border:0;border-radius:var(--radius-sm);background:none;color:var(--subtle-foreground);cursor:pointer}
.bz-grid-funnel:hover{background:var(--primary-soft);color:var(--primary)}
.bz-grid-funnel.bz-on{background:var(--primary);color:var(--primary-foreground)}
.bz-grid-resize{position:absolute;top:0;right:-3px;width:7px;height:100%;cursor:col-resize;z-index:2}
.bz-grid-resize:hover{background:var(--primary-soft)}
.bz-grid-resize.bz-grid-resize-left{right:auto;left:-3px}
.bz-grid-pin{position:sticky;z-index:2}
thead .bz-grid-pin{z-index:4}
.bz-grid-pin-edge.bz-grid-pin-right{box-shadow:-2px 0 0 var(--border-strong)}
.bz-grid-pin-edge.bz-grid-pin-left{box-shadow:2px 0 0 var(--border-strong)}
.bz-grid-picker{position:fixed;z-index:50;display:flex;flex-direction:column;gap:var(--space-2);width:280px;padding:var(--space-2);border:1px solid var(--border);border-radius:var(--radius);background:var(--popover);box-shadow:var(--shadow)}
.bz-grid-picker .bz-input{height:var(--control-sm);padding:0 var(--space-2);border:1px solid var(--input);border-radius:var(--radius-sm);font:inherit}
.bz-grid-picker-list{max-height:260px;overflow:auto}
.bz-grid-colpop{width:320px}.bz-grid-colpop .bz-flt-row{display:flex;gap:var(--space-2);flex-wrap:wrap;align-items:center}.bz-grid-colpop select,.bz-grid-colpop input{font:inherit;height:var(--control-sm);padding:0 var(--space-1);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground)}
.bz-grid-colpop footer{display:flex;gap:var(--space-2);justify-content:flex-end;flex-wrap:wrap;border-top:1px solid var(--border);padding-top:var(--space-2)}
@media (max-width:640px){.bz-grid-colpop{left:0!important;right:0;width:auto}.bz-grid-colpop select,.bz-grid-colpop input,.bz-grid-colpop button{min-height:var(--control)}}
.bz-grid-picker-list .bz-v{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bz-grid-picker-list .bz-n{font-size:var(--fs-xs)}
.bz-grid-picker-foot{display:flex;gap:var(--space-2);align-items:center;border-top:1px solid var(--border);padding-top:var(--space-2)}
.bz-grid-compact .bz-grid-table{font-size:var(--fs-xs)}
.bz-neg{color:var(--destructive)}
.bz-grid-scope{font-weight:400;font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-grid-table tfoot tr.bz-grid-selected-sum td{position:static;background:var(--primary-soft)}
.bz-cell-ref{border:0;padding:0;background:none;font:inherit;color:var(--primary);text-decoration:underline;cursor:pointer}
.bz-cell-sub{color:var(--muted-foreground)}
.bz-grid-toggle{display:inline-block;width:20px;margin-right:var(--space-1);padding:0;border:0;background:none;color:var(--muted-foreground);font:inherit;text-align:center;cursor:pointer}
.bz-grid-toggle:focus-visible,.bz-grid-nav:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
.bz-grid-nav tbody tr.bz-active td{background:var(--primary-soft);box-shadow:inset 0 -2px 0 var(--primary)}
.bz-grid-nav tbody td{scroll-margin:80px 0 48px}
.bz-grid-table td.bz-grid-span{vertical-align:top}
.bz-grid-table td.bz-grid-merged{display:none}
.bz-grid-table tbody tr.bz-grid-detail td{white-space:normal;max-width:none;background:var(--muted)}
.bz-grid-sel{width:36px;text-align:center}
.bz-grid-btn{display:inline-flex;align-items:center;gap:var(--space-1);height:var(--control-sm);padding:0 var(--space-2);border:1px solid transparent;border-radius:var(--radius-sm);background:none;color:var(--foreground);font:inherit;font-size:var(--fs-sm);cursor:pointer}
.bz-grid-btn:hover{background:var(--muted)}
.bz-grid-btn:disabled{opacity:.5;cursor:not-allowed}
.bz-grid-drop .bz-grid-btn,.bz-grid-picker-foot .bz-grid-btn{border-color:var(--border)}
.bz-grid-btn.bz-grid-btn-primary{background:var(--primary);border-color:var(--primary);color:var(--primary-foreground)}
.bz-grid-sort{height:auto;padding:0;border:0;background:none;font:inherit;color:inherit;cursor:pointer}
.bz-grid-sort-btn{margin-left:var(--space-1);padding:0 2px;border:0;border-radius:var(--radius-sm);background:none;color:var(--subtle-foreground);font:inherit;cursor:pointer}
.bz-grid-sort-btn:hover{background:var(--primary-soft);color:var(--primary)}
.bz-grid-sort-btn.bz-on{color:var(--primary)}
.bz-grid-filter input[aria-invalid="true"]{border-color:var(--destructive)}
@media (max-width:640px){.bz-grid-table thead{display:none}.bz-grid-table,.bz-grid-table tbody,.bz-grid-table tfoot,.bz-grid-table tr,.bz-grid-table td{display:block;width:auto;max-width:none}.bz-grid-table tr{border-bottom:1px solid var(--border);padding:var(--space-2) var(--space-3)}.bz-grid-table td{border:0;padding:2px 0;text-align:left;white-space:normal}.bz-grid-table td[data-l]::before{content:attr(data-l) ": ";color:var(--muted-foreground);font-size:var(--fs-xs)}.bz-grid-table tfoot td:not([data-l]):empty,.bz-grid-table td.bz-grid-sel:empty{display:none}.bz-grid-pin{position:static}.bz-grid-table td.bz-grid-merged{display:block}}
@media print{.bz-grid-tools,.bz-grid-groupby,.bz-grid-filter,.bz-grid-resize,.bz-grid-funnel{display:none}.bz-grid-wrap{max-height:none!important;overflow:visible}.bz-grid-table{width:100%}.bz-grid-table td{white-space:normal;max-width:none}.bz-grid-table thead{position:static}}
`;
/**
 * Gắn CSS bảng (một lần mỗi trang).
 * @bizcity-role UIX
 */
export function DataGridStyles(): ReactElement { return styleEl('data-grid', DATA_GRID_CSS); }
