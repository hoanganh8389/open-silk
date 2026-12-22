// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-004 (#703) — QuickView chỉ đọc theo dòng đang chọn (khác ô tích) + SplitPane kéo / phím, nhớ theo máy
// [2026-12-22 05:21 PM Võ Hoàng] VFER-024 — thanh chia nhận tiêu điểm khi nhấn chuột (preventDefault chặn tiêu điểm mặc định) ⇒ nhấp rồi dùng phím mũi tên được (đóng góp)
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { Btn, ErrorBox } from './ui-kit.js';

/**
 * Clamp a pane size (percent of the container given to the first pane).
 * @bizcity-role UIX FND
 */
export const clampSplit = (v: number, min = 20, max = 85): number => Math.min(max, Math.max(min, Math.round(v)));

/**
 * New size for a key pressed on the separator: arrows move by 4 (Shift: 10), Home / End jump to the limits; `null` for other keys.
 * @bizcity-role UIX FND
 */
export function splitKey(key: string, size: number, o: { vertical?: boolean; shift?: boolean; min?: number; max?: number } = {}): number | null {
  const step = o.shift ? 10 : 4;
  const [less, more] = o.vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
  const to: Record<string, number> = { [less!]: size - step, [more!]: size + step, Home: 0, End: 100 };
  return key in to ? clampSplit(to[key]!, o.min, o.max) : null;
}

type Store = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void };
const PREFIX = 'bizcity.split.';
/**
 * Read the remembered size of a split pane from this device.
 * @bizcity-role UIX DAT
 */
export function loadSplit(store: Store | null, key: string | undefined, bounds: { initial: number; min?: number; max?: number }): number {
  if (!store || !key) return bounds.initial;
  try { const v = Number(store.getItem(PREFIX + key)); return v > 0 ? clampSplit(v, bounds.min, bounds.max) : bounds.initial; } catch { return bounds.initial; }
}
/**
 * Remember the size of a split pane on this device.
 * @bizcity-role UIX DAT
 */
export function saveSplit(store: Store | null, key: string | undefined, size: number): void {
  if (!store || !key) return;
  try { store.setItem(PREFIX + key, String(size)); } catch { /* kho đầy / bị chặn: bỏ qua, chỉ mất ghi nhớ */ }
}
const deviceStore = (): Store | null => { try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; } };

/**
 * Two panes with a draggable, keyboard-resizable separator. `direction="vertical"` stacks them.
 * @bizcity-role UIX
 */
export function SplitPane({ direction = 'vertical', storageKey, initial = 60, min = 20, max = 85, label, children }: {
  direction?: 'vertical' | 'horizontal'; storageKey?: string; initial?: number; min?: number; max?: number; label?: string; children: [ReactNode, ReactNode];
}): ReactElement {
  const { t } = useT();
  const vertical = direction === 'vertical';
  const [size, setSize] = useState(initial);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { setSize(loadSplit(deviceStore(), storageKey, { initial, min, max })); }, [storageKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = (v: number) => { setSize(v); saveSplit(deviceStore(), storageKey, v); };
  const drag = (start: { preventDefault: () => void; currentTarget: HTMLElement }) => {
    start.preventDefault();
    start.currentTarget.focus();
    const box = root.current?.getBoundingClientRect();
    if (!box) return;
    let last = size;
    const move = (e: PointerEvent) => { last = clampSplit(vertical ? ((e.clientY - box.top) / box.height) * 100 : ((e.clientX - box.left) / box.width) * 100, min, max); setSize(last); };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); keep(last); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
  };
  return <div ref={root} className={`bz-split bz-split-${direction}`} style={{ [vertical ? 'gridTemplateRows' : 'gridTemplateColumns']: `${size}fr auto ${100 - size}fr` }}>
    <div className="bz-split-pane">{children[0]}</div>
    <div className="bz-split-bar" role="separator" tabIndex={0} aria-orientation={vertical ? 'horizontal' : 'vertical'} aria-label={label ?? t('qv.resize')}
      aria-valuenow={size} aria-valuemin={min} aria-valuemax={max} onPointerDown={drag} onDoubleClick={() => keep(initial)}
      onKeyDown={(e: ReactKeyboardEvent) => { const v = splitKey(e.key, size, { vertical, shift: e.shiftKey, min, max }); if (v !== null) { e.preventDefault(); keep(v); } }} />
    <div className="bz-split-pane">{children[1]}</div>
  </div>;
}

/**
 * What the preview holds: which id it belongs to, and either data or an error.
 * @bizcity-role CTR UIX
 */
export interface QuickViewState<D> { id: string | null; data?: D; error?: unknown; loading: boolean }

/**
 * State to draw for the active row: a result that belongs to another id is never shown (no stale flash).
 * @bizcity-role UIX GRD
 */
export function quickViewFor<D>(held: QuickViewState<D>, active: string | null, cached?: D): QuickViewState<D> {
  if (active === null) return { id: null, loading: false };
  if (held.id === active) return held;
  return cached === undefined ? { id: active, loading: true } : { id: active, data: cached, loading: false };
}

interface LoadArgs<D> { id: string | null; load: (id: string) => Promise<D>; version?: string | number; debounce: number }

/** Loads the active id, caches by id, and never returns a result that belongs to another row. */
function useQuickLoad<D>({ id, load, version, debounce }: LoadArgs<D>): { s: QuickViewState<D>; retry: () => void } {
  const cache = useRef<{ version: unknown; map: Map<string, D> }>({ version, map: new Map() });
  if (cache.current.version !== version) cache.current = { version, map: new Map() };
  const [held, setHeld] = useState<QuickViewState<D>>({ id: null, loading: false });
  const [again, setAgain] = useState(0);
  const loadRef = useRef(load); loadRef.current = load;
  useEffect(() => {
    if (id === null) return;
    const hit = cache.current.map.get(id);
    if (hit !== undefined) { setHeld({ id, data: hit, loading: false }); return; }
    let live = true;
    const settle = (next: QuickViewState<D>) => { if (live) setHeld(next); };
    setHeld({ id, loading: true });
    // chờ một nhịp: người dùng lướt nhanh qua nhiều dòng thì không gọi máy chủ cho từng dòng
    const timer = setTimeout(() => {
      loadRef.current(id).then((data) => { if (live) cache.current.map.set(id, data); settle({ id, data, loading: false }); }, (error) => settle({ id, error, loading: false }));
    }, debounce);
    return () => { live = false; clearTimeout(timer); };
  }, [id, version, again, debounce]);
  return { s: quickViewFor(held, id, id === null ? undefined : cache.current.map.get(id)), retry: () => setAgain((n) => n + 1) };
}

function QuickBody<D>({ s, render, retry }: { s: QuickViewState<D>; render: (data: D) => ReactNode; retry: () => void }): ReactElement {
  const { t } = useT();
  if (s.id === null) return <p className="bz-qv-hint">{t('qv.pick_row')}</p>;
  if (s.loading) return <p className="bz-qv-hint" role="status">{t('state.loading')}</p>;
  if (s.error !== undefined) return <ErrorBox error={s.error} action={<Btn size="sm" onClick={retry}>{t('common.retry')}</Btn>} />;
  if (s.data === undefined || s.data === null) return <p className="bz-qv-hint">{t('state.empty')}</p>;
  return <>{render(s.data)}</>;
}

/**
 * Read-only preview of the active row. It loads by id, caches by id (`version` change drops the cache), and offers "open full".
 * It never mutates: editing belongs to the full form.
 * @bizcity-role UIX DAT
 */
export function QuickView<D>({ id, load, render, title, onOpenFull, version, debounce = 120 }: {
  id: string | null; load: (id: string) => Promise<D>; render: (data: D) => ReactNode; title?: (data: D) => ReactNode; onOpenFull?: (id: string) => void;
  version?: string | number; debounce?: number;
}): ReactElement {
  const { t } = useT();
  const { s, retry } = useQuickLoad<D>({ id, load, version, debounce });
  const heading = s.data !== undefined && title ? title(s.data) : t('qv.title');
  return <section className="bz-qv" aria-label={t('qv.title')} aria-busy={s.loading || undefined}>
    <header>
      <div className="bz-qv-title">{heading}</div>
      {onOpenFull && s.id !== null && <Btn size="sm" onClick={() => onOpenFull(s.id!)}>{t('qv.open_full')}</Btn>}
    </header>
    <div className="bz-qv-body"><QuickBody s={s} render={render} retry={retry} /></div>
  </section>;
}

/**
 * CSS of the split pane and the quick view.
 * @bizcity-role UIX
 */
export const QUICK_VIEW_CSS = `
.bz-split{display:grid;min-width:0;min-height:0;height:100%}
.bz-split-pane{min-width:0;min-height:0;overflow:auto}
.bz-split-bar{background:var(--border);touch-action:none}
.bz-split-vertical>.bz-split-bar{height:5px;cursor:row-resize}
.bz-split-horizontal>.bz-split-bar{width:5px;cursor:col-resize}
.bz-split-bar:hover,.bz-split-bar:focus-visible{background:var(--primary);outline:none}
.bz-qv{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--card)}
.bz-qv>header{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-1) var(--space-3);border-bottom:1px solid var(--border)}
.bz-qv-title{flex:1;min-width:0;font-weight:600}
.bz-qv-body{flex:1;min-height:0;overflow:auto;padding:var(--space-2) var(--space-3)}
.bz-qv-hint{color:var(--muted-foreground)}
@media (max-width:640px){.bz-split{display:flex;flex-direction:column}.bz-split-bar{display:none}}
@media print{.bz-split-bar,.bz-qv{display:none}}
`;
/**
 * Inject the quick-view CSS once per page.
 * @bizcity-role UIX
 */
export function QuickViewStyles(): ReactElement { return styleEl('quick-view', QUICK_VIEW_CSS); }
