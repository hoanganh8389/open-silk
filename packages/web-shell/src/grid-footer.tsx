// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-001 (#700) — chân bảng của DataGrid tách ra tệp riêng: tổng có phạm vi ("Trang này", "Đã chọn"); phép cộng ở grid-model
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { useFormat, useT } from './i18n.js';
import { money, qty, type FormatOptions } from './format.js';
import { aggregateOf, columnSum, headerTitle, isBlankMark, isNumeric, type AggregateValue, type Column } from './grid-model.js';

const cx = (...a: (string | false | null | undefined)[]): string | undefined => a.filter(Boolean).join(' ') || undefined;

/**
 * Money cell: negative values are coloured (`bz-neg`), zero stays blank unless `blankZero` is false.
 * @bizcity-role UIX FND
 */
export function Money({ value, blankZero = true, bold, format }: { value: number | null | undefined; blankZero?: boolean; bold?: boolean; format?: FormatOptions }): ReactElement {
  const v = value ?? 0;
  // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — không truyền `format` ⇒ lấy locale số / múi giờ từ I18nProvider (đóng góp)
  const f = useFormat(format);
  return <span className={cx(v < 0 && 'bz-neg', bold && 'bz-strong')}>{money(v, { ...f, blankZero })}</span>;
}

/**
 * What the footer of a grid needs.
 * @bizcity-role CTR UIX
 */
export interface GridFooterProps<T> {
  cols: Column<T>[];
  /** Rows the totals are computed from locally. */ dataRows: T[];
  /** Loaded rows and their key, to find the ticked ones. */ rows: T[];
  rowKey: (row: T, index: number) => string;
  /** Ids of the selection column; `undefined` when the grid has none. */ selectedIds?: string[];
  server: boolean;
  /** A filter is active: the label says so and the app's bottom rows are hidden. */ active: boolean;
  footerLabel?: string | false;
  slim: boolean;
  showTotal: boolean;
  aggregates?: AggregateValue[];
  bottomRows?: { key: string; cells: Partial<Record<string, ReactNode>>; label?: ReactNode; spans?: Partial<Record<string, number>> }[];
  footerRowClassName?: string;
  format?: FormatOptions;
  tdClass: (c: Column<T>) => string | undefined;
  tdStyle: (c: Column<T>) => CSSProperties | undefined;
}

const sumText = <T,>(c: Column<T>, v: number, f?: FormatOptions): ReactNode => (c.type === 'qty' ? qty(v, f) : <Money value={v} format={f} />);
const scopedText = <T,>(c: Column<T>, v: number, f?: FormatOptions): ReactNode => (c.type === 'qty' ? qty(v, f) : <Money value={v} format={f} blankZero={false} />);
/** A column whose total the grid adds up itself. */
const summedHere = <T,>(c: Column<T>): boolean => !!c.sum && c.footer === undefined && c.footerValue === undefined;

/** Cell of the total row for a column the grid adds up itself; in server mode the loaded rows are labelled "This page". */
function LocalTotal<T>({ c, p }: { c: Column<T>; p: GridFooterProps<T> }): ReactElement {
  const { t } = useT();
  const page = aggregateOf(p.aggregates, c.key, 'page');
  if (!page && !p.server) return <>{sumText(c, columnSum(c, p.dataRows), p.format)}</>;
  return <>{scopedText(c, page ? page.value : columnSum(c, p.dataRows), p.format)} <small className="bz-grid-scope" data-scope="page">{t('grid.scope_page')}</small></>;
}

/** Content of one total cell: server `filtered` value first, then the column's own footer, then the local sum. */
function totalCell<T>(c: Column<T>, p: GridFooterProps<T>): ReactNode {
  const given = aggregateOf(p.aggregates, c.key, 'filtered');
  if (given) return scopedText(c, given.value, p.format);
  if (c.footerValue) return <Money value={c.footerValue(p.dataRows)} format={p.format} />;
  if (c.footer !== undefined) return typeof c.footer === 'function' ? (c.footer as (rows: T[]) => ReactNode)(p.dataRows) : c.footer;
  return c.sum || aggregateOf(p.aggregates, c.key, 'page') ? <LocalTotal c={c} p={p} /> : null;
}

type Ticked<T> = { rows: T[]; count: number };

/** Ticked rows among the loaded ones, or `null` when nothing is ticked or the grid shows no totals. */
function tickedRows<T>(p: GridFooterProps<T>): Ticked<T> | null {
  const ids = p.footerLabel === false ? undefined : p.selectedIds;
  if (!ids?.length) return null;
  const want = new Set(ids);
  return { rows: p.rows.filter((r, i) => want.has(p.rowKey(r, i))), count: ids.length };
}

function selectedCell<T>(c: Column<T>, p: GridFooterProps<T>, ticked: Ticked<T>): ReactNode {
  const given = aggregateOf(p.aggregates, c.key, 'selected');
  if (given) return scopedText(c, given.value, p.format);
  return c.sum ? scopedText(c, columnSum(c, ticked.rows), p.format) : null;
}

interface RowProps<T> {
  p: GridFooterProps<T>;
  className?: string;
  /** Text of the first cell when it has no number of its own. */ first: (c: Column<T>) => ReactNode | undefined;
  cell: (c: Column<T>) => ReactNode;
  labelled: (c: Column<T>) => boolean;
  /** Columns a cell of this row stretches over. */ spans?: Partial<Record<string, number>>;
}

/** The columns that draw a cell, skipping those a wider cell covers. */
function spanned<T>(cols: Column<T>[], spans?: Partial<Record<string, number>>): { c: Column<T>; i: number; n: number }[] {
  const out: { c: Column<T>; i: number; n: number }[] = [];
  for (let i = 0; i < cols.length;) { const n = Math.max(1, spans?.[cols[i]!.key] ?? 1); out.push({ c: cols[i]!, i, n }); i += n; }
  return out;
}

function FooterRow<T>({ p, className, first, cell, labelled, spans }: RowProps<T>): ReactElement {
  return <tr className={className}>
    {p.selectedIds !== undefined && <td className="bz-grid-sel" />}
    {spanned(p.cols, spans).map(({ c, i, n }) => <td key={c.key} colSpan={n > 1 ? n : undefined} className={p.tdClass(c)} style={p.tdStyle(c)} data-l={labelled(c) ? headerTitle(c) : undefined}>
      {(i === 0 ? first(c) : undefined) ?? cell(c)}</td>)}
  </tr>;
}

const hasSelectedTotal = <T,>(p: GridFooterProps<T>): boolean => p.cols.some((c) => c.sum || !!aggregateOf(p.aggregates, c.key, 'selected'));

/** The "selected" line, when rows are ticked and the grid has a column to total. */
function SelectedRow<T>({ p }: { p: GridFooterProps<T> }): ReactElement | null {
  const { t } = useT();
  const ticked = tickedRows(p);
  if (!ticked || !hasSelectedTotal(p)) return null;
  return <FooterRow p={p} className="bz-grid-selected-sum" labelled={(c) => !!c.sum} cell={(c) => selectedCell(c, p, ticked)}
    first={(c) => (c.sum ? undefined : t('grid.selected_sum', { count: ticked.count }))} />;
}

function TotalRow<T>({ p }: { p: GridFooterProps<T> }): ReactElement {
  const { t } = useT();
  const label = `${p.footerLabel || t(p.slim ? 'grid.sum' : 'grid.total')}${p.active ? t('grid.filtering') : ''}`;
  return <FooterRow p={p} className={p.footerRowClassName} labelled={(c) => !!c.sum || !!c.footerValue || c.footer !== undefined} cell={(c) => totalCell(c, p)}
    first={(c) => (c.footer === undefined && !c.sum && !c.footerValue ? label : undefined)} />;
}

/**
 * `<tfoot>` of the grid: the "selected" line, the total line and the app's bottom rows. Renders nothing when none applies.
 * @bizcity-role UIX
 */
export function GridFooter<T>(p: GridFooterProps<T>): ReactElement | null {
  const bottom = (p.active ? undefined : p.bottomRows) ?? [];
  if (!p.showTotal && !bottom.length) return null;
  return <tfoot>
    {p.showTotal && <SelectedRow p={p} />}
    {p.showTotal && <TotalRow p={p} />}
    {bottom.map((x) => <FooterRow key={x.key} p={p} spans={x.spans} labelled={() => false} cell={(c) => x.cells[c.key] ?? null} first={() => x.label} />)}
  </tfoot>;
}

/**
 * True when a custom cell drew only a blank mark ("—", "-"), so the grid leaves the cell empty.
 * @bizcity-role UIX
 */
export const isBlankNode = (x: unknown): boolean => {
  if (isBlankMark(x)) return true;
  const children = (x as { props?: { children?: unknown } } | null)?.props?.children;
  return children !== undefined && isBlankMark(children);
};

/**
 * Right or centre alignment class of a kind column.
 * @bizcity-role UIX
 */
export const alignClass = (align: 'left' | 'center' | 'right' | undefined, type?: Column<unknown>['type']): string | undefined =>
  (align === 'right' && !isNumeric(type) ? 'bz-num' : align === 'center' ? 'bz-center' : undefined);
