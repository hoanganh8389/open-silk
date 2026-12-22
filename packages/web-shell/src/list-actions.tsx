// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-003 (#702) — ListToolbar (bốn nhóm cố định), RowActionMenu (bàn phím), BulkActionBar (báo từng dòng); xác nhận qua DialogHost
// [2026-12-22 11:27 AM Võ Hoàng] PHASE-008 SUC-02 — chỗ cắm cho app giữ nhìn riêng (ListToolbar start / className / renderAction; RowActionMenu nút chính, nút mở, nội dung thêm, neo phải, giữ mở; BulkActionBar nhãn, nút Bỏ chọn, nội dung thêm); G3 CreateMenu, StatusChip; G4 useSelection (= open-ketoan S047-46) (đóng góp)
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode, type RefObject } from 'react';
import { useFormat, useT } from './i18n.js';
import { num } from './format.js';
import { styleEl } from './style-el.js';
import { Btn, cx } from './ui-kit.js';
import { confirmDialog } from './dialog-host.js';
import {
  bulkReport, confirmOf, createMenuParts, currentStatus, groupActions, menuMove, pruneSelection, resolveActions, selectAllIds, selectionAfter, statusText, toggleSelection,
  type ActionDef, type BulkRowResult, type CreateMenuParts, type ResolvedAction, type StatusItem,
} from './list-actions-model.js';

export {
  actionFromMeta, bulkReport, confirmOf, createMenuParts, currentStatus, groupActions, menuMove, pruneSelection, resolveActions, selectAllIds, selectionAfter, statusText, toggleSelection,
  type ActionConfirm, type ActionDef, type ActionGroup, type BulkRowResult, type CreateMenuParts, type ResolveOptions, type ResolvedAction, type SelectionChange, type StatusItem,
} from './list-actions-model.js';

/**
 * Hook returning `run(action, ctx)`: asks the confirm question first and ignores a second click while the action is running.
 * @bizcity-role UIX GRD
 */
export function useActionRunner<C>(): { busy: string | null; run: (def: ActionDef<C>, ctx: C) => Promise<void> } {
  const { t } = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const lock = useRef(false);
  const ask = async (def: ActionDef<C>, ctx: C) => {
    const q = confirmOf(def, ctx, { title: t('act.confirm_title', { action: def.label }), body: t('act.confirm_body'), confirmLabel: def.label });
    return q ? confirmDialog(q) : true;
  };
  const run = async (def: ActionDef<C>, ctx: C) => {
    if (lock.current) return;
    lock.current = true;
    try {
      if (!(await ask(def, ctx))) return;
      setBusy(def.id);
      await def.run(ctx);
    } finally { lock.current = false; setBusy(null); }
  };
  return { busy, run };
}

const useResolve = <C,>(defs: readonly ActionDef<C>[], ctx: C, can?: (p: string) => boolean): ResolvedAction<C>[] => {
  const { t } = useT();
  return resolveActions(defs, ctx, { can, denied: t('act.denied'), unavailable: t('act.unavailable') });
};

const toneOf = (variant: ActionDef['variant']) => (!variant || variant === 'secondary' ? 'default' : variant);
const lockedOf = <C,>(a: ResolvedAction<C>, busy: string | null): boolean => a.disabled || (busy !== null && busy !== a.def.id);

/**
 * What an app-drawn action button gets (`renderAction`): run it, whether it is running, whether it is locked.
 * @bizcity-role CTR UIX
 */
export interface ActionControl { run: () => void; busy: boolean; locked: boolean }

type RenderAction<C> = (a: ResolvedAction<C>, ctl: ActionControl) => ReactNode;

function ActionButton<C>({ a, busy, onRun }: { a: ResolvedAction<C>; busy: string | null; onRun: () => void }): ReactElement {
  const { def } = a;
  const iconOnly = def.group === 'utility' && !!def.icon;
  const hint = a.reason ?? (iconOnly ? def.label : undefined);
  return <span className="bz-act" title={hint}>
    <Btn tone={toneOf(def.variant)} data-act={def.id} disabled={lockedOf(a, busy)} busy={busy === def.id} aria-label={iconOnly ? def.label : undefined}
      aria-description={a.reason} className={def.className} onClick={onRun}>
      {def.icon && <span aria-hidden="true">{def.icon}</span>}{iconOnly ? null : def.label}
    </Btn>
  </span>;
}

const drawAction = <C,>(a: ResolvedAction<C>, busy: string | null, onRun: () => void, render?: RenderAction<C>): ReactElement =>
  render
    ? <Fragment key={a.def.id}>{render(a, { run: onRun, busy: busy === a.def.id, locked: lockedOf(a, busy) })}</Fragment>
    : <ActionButton key={a.def.id} a={a} busy={busy} onRun={onRun} />;

/**
 * Props of `ListToolbar`. `start` is drawn before the groups (filters on the left); `renderAction` lets the app keep its own buttons.
 * @bizcity-role CTR UIX
 */
export interface ListToolbarProps {
  actions: readonly ActionDef[]; can?: (permission: string) => boolean; children?: ReactNode;
  start?: ReactNode; className?: string; renderAction?: RenderAction<void>;
}

/**
 * List toolbar drawn from action definitions, grouped primary · secondary · view · utility.
 * @bizcity-role UIX
 */
export function ListToolbar({ actions, can, children, start, className, renderAction }: ListToolbarProps): ReactElement {
  const { t } = useT();
  const { busy, run } = useActionRunner<void>();
  const groups = groupActions(useResolve<void>(actions, undefined, can));
  return <div className={cx('bz-actbar', className)} role="toolbar" aria-label={t('act.toolbar')}>
    {start}
    {groups.map((g) => <div key={g.group} className={`bz-actbar-group bz-actbar-${g.group}`} data-group={g.group}>
      {g.actions.map((a) => drawAction(a, busy, () => void run(a.def, undefined), renderAction))}
    </div>)}
    {children}
  </div>;
}

type PopPos = { x: number; y: number; end?: boolean };
type PopOptions = { initialOpen?: boolean; end?: boolean; anchor?: RefObject<HTMLElement>; stayOpenWithin?: string; closeOn?: string; closeOnScroll?: boolean };

/** Shared popup menu state: outside click / resize closes, arrow keys move, Escape returns focus to the button. */
function usePop(disabled: readonly boolean[], opts: PopOptions) {
  const [pos, setPos] = useState<PopPos | null>(opts.initialOpen ? { x: 0, y: 0, end: opts.end } : null);
  const [at, setAt] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const open = pos !== null;
  const { anchor, stayOpenWithin, closeOn, closeOnScroll } = opts;
  const close = (back: boolean) => { setPos(null); if (back) button.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const inside = (n: Element) => !!(menu.current?.contains(n) || button.current?.contains(n) || anchor?.current?.contains(n) || (stayOpenWithin && n.closest?.(stayOpenWithin)));
    const out = (e: MouseEvent) => { if (!inside(e.target as Element)) setPos(null); };
    const gone = () => setPos(null);
    document.addEventListener('mousedown', out); window.addEventListener('resize', gone);
    if (closeOn) window.addEventListener(closeOn, gone);
    if (closeOnScroll) window.addEventListener('scroll', gone, true);
    return () => {
      document.removeEventListener('mousedown', out); window.removeEventListener('resize', gone);
      if (closeOn) window.removeEventListener(closeOn, gone);
      if (closeOnScroll) window.removeEventListener('scroll', gone, true);
    };
  }, [open, anchor, stayOpenWithin, closeOn, closeOnScroll]);
  useEffect(() => { if (open) menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]')[at]?.focus(); }, [open, at]);
  const toggle = (place: (b: DOMRect) => PopPos, start?: number) => {
    if (open) return close(false);
    const el = anchor?.current ?? button.current;
    if (!el) return;
    setAt(start ?? Math.max(0, disabled.findIndex((d) => !d)));
    setPos(place(el.getBoundingClientRect()));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (e.key === 'Tab') { close(false); return; }
    const next = menuMove(e.key, at, disabled);
    if (next !== at || e.key.startsWith('Arrow')) { e.preventDefault(); setAt(next); }
  };
  const style: CSSProperties | undefined = pos ? (pos.end ? { right: pos.x, top: pos.y } : { left: pos.x, top: pos.y }) : undefined;
  return { open, at, button, menu, close, toggle, onKeyDown, style };
}

function MenuItems<C>({ list, at, busy, onPick }: { list: ResolvedAction<C>[]; at: number; busy: string | null; onPick: (a: ResolvedAction<C>) => void }): ReactElement {
  return <>{list.map((a, i) => <button key={a.def.id} type="button" role="menuitem" data-act={a.def.id} tabIndex={i === at ? 0 : -1}
    aria-disabled={a.disabled || busy !== null || undefined} className={a.def.variant === 'danger' ? 'bz-rowmenu-danger' : undefined}
    onClick={() => { if (a.disabled || busy !== null) return; onPick(a); }}>
    {a.def.label}{a.reason && <small>{a.reason}</small>}
  </button>)}</>;
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
const ROW_MENU_WIDTH = 220;
const placeRow = (end: boolean) => (b: DOMRect): PopPos => (end
  ? { x: window.innerWidth - b.right, y: b.bottom + 2, end: true }
  : { x: Math.max(0, Math.min(b.right - ROW_MENU_WIDTH, window.innerWidth - ROW_MENU_WIDTH - 10)), y: b.bottom + 2 });

/**
 * Props of `RowActionMenu`. `primary` is a main action drawn before the menu button (text, like "View"); `children` is extra menu content;
 * `anchor: 'end'` aligns the menu to the button's right edge; `stayOpenWithin` is a selector whose clicks keep the menu open (a popup opened from it);
 * `closeOn` is a window event that closes it.
 * @bizcity-role CTR UIX
 */
export interface RowActionMenuProps<R> {
  row: R; actions: readonly ActionDef<R>[]; can?: (permission: string) => boolean; label?: string; initialOpen?: boolean;
  primary?: ActionDef<R>; primaryOpensMenu?: boolean; trigger?: ReactNode; children?: ReactNode;
  className?: string; buttonClass?: string; primaryClass?: string; menuClass?: string;
  anchor?: 'start' | 'end'; stayOpenWithin?: string; closeOn?: string; closeOnScroll?: boolean;
}

/**
 * Kebab menu of one row. Arrow keys, Home / End move; Escape closes and returns focus to the button.
 * @bizcity-role UIX
 */
export function RowActionMenu<R>(p: RowActionMenuProps<R>): ReactElement | null {
  const { t } = useT();
  const { busy, run } = useActionRunner<R>();
  const list = useResolve<R>(p.actions, p.row, p.can);
  const main = useResolve<R>(listOf(p.primary), p.row, p.can)[0];
  const pop = usePop(list.map((a) => a.disabled), rowPopOptions(p));
  const m = rowMenuModel(p, list.length, t('act.row_menu'));
  if (!m.hasMenu && !main) return null;
  const onMain = (a: ResolvedAction<R>) => (m.opensMenu ? pop.toggle(m.place) : void run(a.def, p.row));
  return <span className={m.root} onClick={stop} onDoubleClick={stop}>
    {main && <PrimaryButton a={main} className={m.primary} expanded={m.opensMenu ? pop.open : undefined} onClick={() => onMain(main)} />}
    {m.hasMenu && <button ref={pop.button} type="button" className={m.button} aria-haspopup="menu" aria-expanded={pop.open} aria-label={m.name} title={m.name} onClick={() => pop.toggle(m.place)}>{m.trigger}</button>}
    {pop.open && <div ref={pop.menu} className={m.menu} role="menu" style={pop.style} onKeyDown={pop.onKeyDown} onClick={(e) => closeAfterExtra(e, m.extra, p.stayOpenWithin, () => pop.close(false))}>
      <MenuItems list={list} at={pop.at} busy={busy} onPick={(a) => { pop.close(true); void run(a.def, p.row); }} />
      {p.children}
    </div>}
  </span>;
}

const listOf = <T,>(x: T | undefined): T[] => (x ? [x] : []);
const rowPopOptions = <R,>(p: RowActionMenuProps<R>): PopOptions =>
  ({ initialOpen: p.initialOpen, end: p.anchor === 'end', stayOpenWithin: p.stayOpenWithin, closeOn: p.closeOn, closeOnScroll: p.closeOnScroll });
const hasContent = (n: ReactNode): boolean => n !== undefined && n !== null && n !== false;

/** Defaults and derived flags of a row menu (kept out of the component so it stays simple). */
function rowMenuModel<R>(p: RowActionMenuProps<R>, count: number, defaultName: string) {
  const extra = hasContent(p.children);
  const hasMenu = count > 0 || extra;
  return {
    extra, hasMenu, opensMenu: !!p.primaryOpensMenu && hasMenu, place: placeRow(p.anchor === 'end'),
    name: p.label ?? defaultName, trigger: p.trigger ?? '⋮',
    root: cx('bz-rowmenu', p.className), primary: p.primaryClass ?? 'bz-rowmenu-primary', button: p.buttonClass ?? 'bz-rowmenu-btn', menu: cx('bz-rowmenu-pop', p.menuClass),
  };
}

function PrimaryButton<C>({ a, className, expanded, onClick }: { a: ResolvedAction<C>; className: string; expanded?: boolean; onClick: () => void }): ReactElement {
  return <button type="button" className={className} data-act={a.def.id} disabled={a.disabled || undefined} title={a.reason} aria-expanded={expanded} onClick={onClick}>{a.def.label}</button>;
}

// Nút thường trong phần thêm của app (không phải mục của lõi): bấm xong thì đóng, trừ nút nằm trong vùng giữ mở.
function closeAfterExtra(e: ReactMouseEvent, extra: boolean, stayOpenWithin: string | undefined, close: () => void): void {
  if (!extra) return;
  const b = (e.target as Element).closest?.('button');
  if (!b || b.closest('[role="menuitem"]') || (stayOpenWithin && b.closest(stayOpenWithin))) return;
  setTimeout(close, 0);
}

/**
 * Props of `BulkActionBar`. `label` replaces the "N selected" text, `clearFirst` puts the clear button right after it,
 * `clearClass` draws the clear button with the app's class, `children` comes after the actions.
 * @bizcity-role CTR UIX
 */
export interface BulkActionBarProps {
  ids: string[]; actions: readonly ActionDef<string[]>[]; can?: (permission: string) => boolean; onSelect: (ids: string[]) => void;
  label?: ReactNode; clearLabel?: ReactNode; clearFirst?: boolean; clearClass?: string; children?: ReactNode; className?: string;
  renderAction?: RenderAction<string[]>;
}

/**
 * Bar shown when rows are selected: the count, the bulk actions and, after a run, how many worked and why the others did not.
 * A bulk action's `run` returns one result per id; failed ids stay selected.
 * @bizcity-role UIX
 */
export function BulkActionBar({ ids, actions, can, onSelect, label, clearLabel, clearFirst, clearClass, children, className, renderAction }: BulkActionBarProps): ReactElement | null {
  const { t } = useT();
  const [report, setReport] = useState<BulkState>(null);
  const wrapped = actions.map((d): ActionDef<string[]> => ({
    ...d,
    run: async (picked) => {
      setReport(null);
      try {
        const res = await d.run(picked);
        if (Array.isArray(res)) { const r = bulkReport(res as BulkRowResult[]); setReport(r); onSelect(r.keep); }
      } catch (e) { setReport({ error: String((e as { message?: string })?.message ?? e) }); }
    },
  }));
  const { busy, run } = useActionRunner<string[]>();
  const list = useResolve<string[]>(wrapped, ids, can);
  if (!ids.length && !report) return null;
  const clear = <ClearButton className={clearClass} label={clearLabel} busy={busy !== null} onClick={() => { setReport(null); onSelect([]); }} />;
  return <div className={cx('bz-bulkbar', className)}>
    {ids.length > 0 && <div className="bz-bulkbar-row" role="toolbar" aria-label={t('act.bulk')}>
      <b>{label ?? t('act.selected', { count: ids.length })}</b>
      {clearFirst && clear}
      {list.map((a) => drawAction(a, busy, () => void run(a.def, ids), renderAction))}
      {children}
      {!clearFirst && clear}
    </div>}
    {report && <BulkReport report={report} />}
  </div>;
}

type BulkState = { done: number; failed: BulkRowResult[] } | { error: string } | null;

function ClearButton({ className, label, busy, onClick }: { className?: string; label?: ReactNode; busy: boolean; onClick: () => void }): ReactElement {
  const { t } = useT();
  const text = label ?? t('act.unselect');
  if (className) return <button type="button" className={className} disabled={busy || undefined} onClick={onClick}>{text}</button>;
  return <Btn tone="ghost" size="sm" disabled={busy} onClick={onClick}>{text}</Btn>;
}

function BulkReport({ report }: { report: NonNullable<BulkState> }): ReactElement {
  const { t } = useT();
  if ('error' in report) return <div className="bz-bulkbar-report bz-bulkbar-bad" role="alert">{report.error}</div>;
  const bad = report.failed.length > 0;
  return <div className={bad ? 'bz-bulkbar-report bz-bulkbar-bad' : 'bz-bulkbar-report'} role={bad ? 'alert' : 'status'}>
    {t('act.result', { done: report.done, failed: report.failed.length })}
    {bad && <ul>{report.failed.map((f) => <li key={f.id}><code>{f.id}</code> {f.message}</li>)}</ul>}
  </div>;
}

const placeBelow = (b: DOMRect): PopPos => ({ x: b.left, y: b.bottom + 4 });

/**
 * Props of `CreateMenu` (G3). `primary` is the kind the text part creates (none ⇒ the text part opens the list); `options` are the kinds in the list.
 * Kinds the user may not create are hidden (`can`). Class props let the app keep its own look.
 * @bizcity-role CTR UIX
 */
export interface CreateMenuProps {
  primary?: ActionDef; options: readonly ActionDef[]; can?: (permission: string) => boolean;
  label?: ReactNode; icon?: ReactNode; caret?: ReactNode; moreLabel?: string;
  className?: string; mainClass?: string; caretClass?: string; menuClass?: string; initialOpen?: boolean;
}

/**
 * Split "Add ▾" button: the text part creates the primary kind, the arrow opens the other kinds.
 * @bizcity-role UIX
 */
export function CreateMenu(p: CreateMenuProps): ReactElement | null {
  const { t } = useT();
  const { busy, run } = useActionRunner<void>();
  const box = useRef<HTMLSpanElement>(null);
  const parts = createMenuParts<void>(p.primary, p.options, undefined, { can: p.can, denied: t('act.denied'), unavailable: t('act.unavailable') });
  const pop = usePop(disabledOf(parts), { initialOpen: p.initialOpen, anchor: box });
  if (!parts) return null;
  const { main } = parts;
  const more = p.moreLabel ?? t('act.create_more');
  const onMain = () => (main ? void run(main.def, undefined) : pop.toggle(placeBelow));
  return <span className={cx('bz-create', p.className)} ref={box}>
    <button type="button" className={p.mainClass ?? 'bz-create-main'} {...createMainAttrs(main, busy, pop.open, more)} onClick={onMain}>{p.icon}{p.label ?? t('act.create')}</button>
    {parts.caret && <button ref={pop.button} type="button" className={p.caretClass ?? 'bz-create-caret'} aria-haspopup="menu" aria-expanded={pop.open} aria-label={more} title={more}
      onClick={() => pop.toggle(placeBelow)}>{p.caret ?? '▾'}</button>}
    {pop.open && <div ref={pop.menu} className={cx('bz-create-pop', p.menuClass)} role="menu" style={pop.style} onKeyDown={pop.onKeyDown}>
      <MenuItems list={parts.options} at={pop.at} busy={busy} onPick={(a) => { pop.close(true); void run(a.def, undefined); }} />
    </div>}
  </span>;
}

const disabledOf = <C,>(parts: CreateMenuParts<C> | null): boolean[] => (parts ? parts.options.map((a) => a.disabled) : []);

/** Attributes of the text part: it runs the primary kind, or opens the list when there is none. */
function createMainAttrs(main: ResolvedAction<void> | null, busy: string | null, open: boolean, more: string) {
  if (!main) return { 'aria-haspopup': 'menu' as const, 'aria-expanded': open, title: more };
  return { 'data-act': main.def.id, disabled: lockedOf(main, busy) || undefined, title: main.reason ?? main.def.label };
}

/**
 * Props of `StatusChip` (G3): one chip "Status: value (count)" that opens the list of values with their counts.
 * @bizcity-role CTR UIX
 */
export interface StatusChipProps<K extends string = string> {
  label?: ReactNode; items: readonly StatusItem<K>[]; value: K; onChange: (key: K) => void;
  icon?: ReactNode; title?: string; className?: string; buttonClass?: string; menuClass?: string; initialOpen?: boolean;
}

/**
 * Status filter chip with counts; values that need attention carry `bz-statuschip-warn`.
 * @bizcity-role UIX
 */
export function StatusChip<K extends string>(p: StatusChipProps<K>): ReactElement | null {
  const { t } = useT();
  const format = useFormat();
  const box = useRef<HTMLSpanElement>(null);
  const pop = usePop(p.items.map(() => false), { initialOpen: p.initialOpen, anchor: box });
  const cur = currentStatus(p.items, p.value);
  if (!cur) return null;
  const text = (i: StatusItem<K>) => statusText(i, (n) => num(n, format));
  return <span className={cx('bz-statuschip', p.className)} ref={box}>
    <button ref={pop.button} type="button" className={p.buttonClass ?? 'bz-statuschip-btn'} aria-haspopup="menu" aria-expanded={pop.open} title={p.title ?? cur.title}
      onClick={() => pop.toggle(placeBelow, Math.max(0, p.items.indexOf(cur)))}>{p.icon}<span className="bz-statuschip-label">{p.label ?? t('act.status')}</span> <b>{text(cur)}</b> ▾</button>
    {pop.open && <div ref={pop.menu} className={cx('bz-statuschip-pop', p.menuClass)} role="menu" style={pop.style} onKeyDown={pop.onKeyDown}>
      {p.items.map((i, n) => <button key={i.key} type="button" role="menuitemradio" aria-checked={i.key === p.value} tabIndex={n === pop.at ? 0 : -1} title={i.title}
        className={i.warn ? 'bz-statuschip-warn' : undefined} onClick={() => { pop.close(true); p.onChange(i.key); }}>{text(i)}</button>)}
    </div>}
  </span>;
}

/**
 * Options of `useSelection`: when any value of `resetOn` changes (the applied filter, a reload token) the selection is cleared (G4).
 * @bizcity-role CTR UIX
 */
export interface SelectionOptions { resetOn?: readonly unknown[] }

/**
 * Selection of a list: the selected ids and rows, and how to change them.
 * @bizcity-role CTR UIX
 */
export interface Selection<T> {
  ids: ReadonlySet<string>; rows: T[]; count: number; all: boolean;
  has: (id: string) => boolean; toggle: (id: string, on?: boolean) => void; setAll: (on: boolean) => void; set: (ids: Iterable<string>) => void; clear: () => void;
}

const NONE: ReadonlySet<string> = new Set();
const sameValues = (a?: readonly unknown[], b?: readonly unknown[]): boolean => a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));

/**
 * Row selection with the one list rule (G4): a change in `resetOn` (filter applied, reload) clears it; rows that leave `rows` leave it.
 * @bizcity-role UIX GRD
 */
export function useSelection<T>(rows: readonly T[], key: (r: T) => string, opts: SelectionOptions = {}): Selection<T> {
  const [raw, setRaw] = useState<ReadonlySet<string>>(NONE);
  const [seen, setSeen] = useState(opts.resetOn);
  let sel = raw;
  if (!sameValues(seen, opts.resetOn)) {
    setSeen(opts.resetOn);
    sel = selectionAfter('filter', raw, []);
    if (sel !== raw) setRaw(sel);
  }
  const present = useMemo(() => new Set(rows.map(key)), [rows, key]);
  const live = pruneSelection(sel, present);
  useEffect(() => { if (live !== raw) setRaw(live); }, [live, raw]);
  const picked = useMemo(() => rows.filter((r) => live.has(key(r))), [rows, live, key]);
  return {
    ids: live, rows: picked, count: picked.length, all: rows.length > 0 && picked.length === rows.length,
    has: (id) => live.has(id),
    toggle: (id, on) => setRaw((x) => toggleSelection(x, id, on)),
    setAll: (on) => setRaw(selectAllIds(present, on)),
    set: (ids) => setRaw(new Set(ids)),
    clear: () => setRaw(NONE),
  };
}

/**
 * CSS of the toolbar, the row menu, the bulk bar, the create menu and the status chip.
 * @bizcity-role UIX
 */
export const LIST_ACTIONS_CSS = `
.bz-actbar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-3)}
.bz-actbar-group{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-1)}
.bz-actbar-view{margin-left:auto}
.bz-act{display:inline-flex}
.bz-rowmenu-btn{width:var(--control-sm);height:var(--control-sm);border:0;border-radius:var(--radius-sm);background:none;color:var(--muted-foreground);cursor:pointer;font:inherit}
.bz-rowmenu-btn:hover{background:var(--muted);color:var(--foreground)}
.bz-rowmenu-primary{border:0;background:none;color:var(--primary);cursor:pointer;font:inherit;padding:0 var(--space-1)}
.bz-rowmenu-pop,.bz-create-pop,.bz-statuschip-pop{position:fixed;z-index:50;display:flex;flex-direction:column;width:220px;padding:var(--space-1);border:1px solid var(--border);border-radius:var(--radius);background:var(--popover);box-shadow:var(--shadow);text-align:left}
.bz-rowmenu-pop button,.bz-create-pop button,.bz-statuschip-pop button{display:flex;flex-direction:column;align-items:flex-start;padding:var(--space-1) var(--space-2);border:0;border-radius:var(--radius-sm);background:none;color:var(--foreground);font:inherit;cursor:pointer;text-align:left;white-space:normal}
.bz-rowmenu-pop button:hover,.bz-rowmenu-pop button:focus-visible,.bz-create-pop button:hover,.bz-create-pop button:focus-visible,.bz-statuschip-pop button:hover,.bz-statuschip-pop button:focus-visible{background:var(--selected)}
.bz-rowmenu-pop button[aria-disabled="true"],.bz-create-pop button[aria-disabled="true"]{color:var(--muted-foreground);cursor:not-allowed}
.bz-rowmenu-pop button.bz-rowmenu-danger{color:var(--destructive)}
.bz-rowmenu-pop small,.bz-create-pop small{font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-statuschip-pop button[aria-checked="true"]{font-weight:600}
.bz-statuschip-pop button.bz-statuschip-warn{color:var(--warning)}
.bz-create,.bz-statuschip{display:inline-flex}
.bz-create-main,.bz-create-caret,.bz-statuschip-btn{height:var(--control-sm);padding:0 var(--space-2);border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--background);color:var(--foreground);font:inherit;cursor:pointer}
.bz-create-main:not(:only-of-type){border-radius:var(--radius-sm) 0 0 var(--radius-sm)}
.bz-create-caret{border-left:0;border-radius:0 var(--radius-sm) var(--radius-sm) 0}
.bz-statuschip-label{color:var(--muted-foreground)}
.bz-bulkbar{display:flex;flex-direction:column;gap:var(--space-1)}
.bz-bulkbar-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);padding:var(--space-1) var(--space-3);border:1px solid var(--border);border-radius:var(--radius);background:var(--primary-soft)}
.bz-bulkbar-report{font-size:var(--fs-sm)}
.bz-bulkbar-report ul{margin:var(--space-1) 0;padding-left:var(--space-5)}
.bz-bulkbar-bad{color:var(--destructive)}
@media print{.bz-actbar,.bz-bulkbar,.bz-rowmenu,.bz-create,.bz-statuschip{display:none}}
`;
/**
 * Inject the list-action CSS once per page.
 * @bizcity-role UIX
 */
export function ListActionStyles(): ReactElement { return styleEl('list-actions', LIST_ACTIONS_CSS); }
