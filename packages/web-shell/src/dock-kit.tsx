// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 01:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6b (Q-UI-3) — vùng làm việc nhiều thẻ + thanh cửa sổ dưới đáy của open-ketoan về lõi
//   (`@bizcity/web-shell/dock-kit`): TabWorkspace (mỗi màn một thẻ, giữ nguyên trạng thái khi chuyển, đóng / kéo xếp / chuột phải, nhớ trong phiên),
//   WindowDock + useDockWindow (hộp thoại thu nhỏ xuống thanh dưới, giữ nguyên dữ liệu đang nhập; đóng nhiều có phiếu chưa lưu thì hỏi lại bằng Confirm của lõi,
//   không window.confirm). Không react-router: app đưa địa chỉ đang mở (`current`), `onNavigate`, và cách vẽ một thẻ (`render`).
//   CHƯA chuyển: giữ bản nháp hộp thoại qua tải lại trang (open-ketoan `GiuHopThoai`) — app giữ phần đó, xem tài liệu chuẩn hoá §3b.
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { Confirm } from './ui-kit.js';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ') || undefined;

// ================= thẻ màn =================

/**
 * Workspace tab: `pathname`, `search` and a render `key` that changes when the tab must be rebuilt.
 * @bizcity-role CTR UIX
 */
export interface Tab { pathname: string; search: string; key: number }
/**
 * Location of a tab: `pathname` and `search`.
 * @bizcity-role CTR UIX
 */
export interface Address { pathname: string; search: string }
let seq = 0;
const nextKey = () => ++seq;

/** Mở địa chỉ thành thẻ: có rồi ⇒ chuyển (đổi tham số thì vẽ lại thẻ, trừ khi bấm từ thanh thẻ `fromTab` hoặc thay địa chỉ `replace` — giữ nguyên);
 *  chưa có ⇒ thêm cuối; quá `max` ⇒ đóng thẻ cũ nhất (không phải thẻ vừa mở). Thuần — test được.
 * @bizcity-role UIX
 */
export function openTab(tabs: Tab[], at: Address, o: { fromTab?: boolean; replace?: boolean; max?: number } = {}): Tab[] {
  const found = tabs.find((t) => t.pathname === at.pathname);
  if (found) {
    if (o.fromTab || found.search === at.search) return tabs;
    return tabs.map((t) => (t === found ? { ...t, search: at.search, ...(o.replace ? {} : { key: nextKey() }) } : t));
  }
  let next = [...tabs, { ...at, key: nextKey() }];
  const max = o.max ?? 20;
  while (next.length > max) { const i = next.findIndex((x) => x.pathname !== at.pathname); next = next.filter((_, k) => k !== i); }
  return next;
}
/**
 * Đóng các thẻ không giữ; thẻ đang xem bị đóng ⇒ chuyển sang thẻ cùng vị trí (hoặc thẻ cuối, hoặc `home`).
 * @bizcity-role UIX
 */
export function closeTabs(tabs: Tab[], keep: (t: Tab) => boolean, current: string, home = '/'): { tabs: Tab[]; goTo?: string; closed: string[] } {
  const rest = tabs.filter(keep);
  const closed = tabs.filter((t) => !keep(t)).map((t) => t.pathname);
  if (rest.some((t) => t.pathname === current)) return { tabs: rest, closed };
  const i = tabs.findIndex((t) => t.pathname === current);
  const to = rest[Math.min(Math.max(i, 0), rest.length - 1)];
  return { tabs: rest, closed, goTo: to ? to.pathname + to.search : home };
}
/**
 * Kéo thẻ `from` thả trước / sau thẻ `to`.
 * @bizcity-role UIX
 */
export function moveTab(tabs: Tab[], from: string, to: string, after: boolean): Tab[] {
  if (from === to) return tabs;
  const moving = tabs.find((t) => t.pathname === from);
  if (!moving) return tabs;
  const rest = tabs.filter((t) => t.pathname !== from);
  const i = rest.findIndex((t) => t.pathname === to);
  if (i < 0) return tabs;
  rest.splice(after ? i + 1 : i, 0, moving);
  return rest;
}
/**
 * Tên thẻ: tên của đường dẫn; không có ⇒ tên của màn cha dài nhất + phần đuôi ("Phiếu thu · PT0012").
 * @bizcity-role UIX
 */
export function tabLabel(pathname: string, titles: ReadonlyMap<string, { label: string; code?: string }>): { label: string; code?: string } {
  const own = titles.get(pathname);
  if (own) return own;
  const parent = [...titles.keys()].filter((k) => k !== '/' && pathname.startsWith(`${k}/`)).sort((x, y) => y.length - x.length)[0];
  if (parent) return { label: `${titles.get(parent)!.label} · ${decodeURIComponent(pathname.slice(parent.length + 1))}`, code: titles.get(parent)!.code };
  return { label: decodeURIComponent(pathname) };
}
/**
 * Thẻ khôi phục sau tải lại: bỏ các tham số "lệnh" (mở / lập phiếu…) để không mở thêm phiếu trắng.
 * @bizcity-role UIX
 */
export function dropParams(search: string, keys: readonly string[]): string {
  const q = new URLSearchParams(search);
  for (const k of keys) q.delete(k);
  const r = q.toString();
  return r ? `?${r}` : '';
}
/**
 * Minimal storage interface (`getItem` / `setItem`, like `sessionStorage`) used to remember open tabs.
 * @bizcity-role CTR DAT
 */
export interface TabStore { getItem(k: string): string | null; setItem(k: string, v: string): void }
/**
 * Đọc thẻ đã nhớ (bỏ trùng đường dẫn, bỏ tham số lệnh); hỏng / không có ⇒ [].
 * @bizcity-role UIX DAT
 */
export function loadTabs(store: TabStore | null, key: string, drop: readonly string[] = []): Tab[] {
  try {
    const v = JSON.parse(store?.getItem(key) ?? '[]') as { pathname: string; search?: string }[];
    return Array.isArray(v) ? v.filter((t) => t && typeof t.pathname === 'string').map((t) => ({ pathname: t.pathname, search: dropParams(t.search ?? '', drop), key: nextKey() })).filter((t, i, a) => a.findIndex((x) => x.pathname === t.pathname) === i) : [];
  } catch { return []; }
}
const sessionStore = (): TabStore | null => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; } };

/**
 * Vùng làm việc nhiều thẻ: mỗi màn (đường dẫn) một thẻ; mọi thẻ đã mở cùng được dựng, thẻ không xem thì ẩn (không dựng lại khi quay lại) — ô lọc,
 * số liệu đang xem giữ nguyên. App đưa địa chỉ đang mở, `onNavigate` và `render(tab)` (app tự dựng router theo địa chỉ của thẻ nếu cần).
 * Thao tác: bấm thẻ để chuyển; × hoặc chuột giữa để đóng; chuột phải: đóng thẻ khác / đóng tất cả; kéo thả để xếp lại. Nhớ trong phiên (`store` / `storeKey`).
 * @bizcity-role UIX
 */
export function TabWorkspace({ current, onNavigate, render, titles, home = '/', max = 20, store, storeKey = 'bizcity.tabs', dropOnRestore = [], onClosed, strip }: {
  current: Address; onNavigate: (href: string, o?: { fromTab?: boolean }) => void; render: (tab: Tab, active: boolean) => ReactNode;
  titles: ReadonlyMap<string, { label: string; code?: string }>; home?: string; max?: number; store?: TabStore | null; storeKey?: string;
  /** Tham số lệnh bỏ khi khôi phục (open-ketoan: mo, moi…). */ dropOnRestore?: readonly string[];
  /** Báo các thẻ vừa đóng (vd hộp thoại trong thẻ giữ bản nháp). */ onClosed?: (pathnames: string[]) => void;
  /** Khối nằm cuối thanh thẻ (nút của app). */ strip?: ReactNode;
}) {
  const { t } = useT();
  const st = store === undefined ? sessionStore() : store;
  const [tabs, setTabs] = useState<Tab[]>(() => loadTabs(st, storeKey, dropOnRestore));
  const fromTab = useRef(false);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number; pathname: string } | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ pathname: string; after: boolean } | null>(null);
  // địa chỉ đổi ⇒ mở / chuyển thẻ (cả lần đầu, kể cả khi vẽ ở máy chủ)
  const shown = useMemo(() => openTab(tabs, current, { fromTab: true, max }), [tabs, current.pathname, current.search, max]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTabs((list) => openTab(list, current, { fromTab: fromTab.current, max })); fromTab.current = false; }, [current.pathname, current.search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { st?.setItem(storeKey, JSON.stringify(tabs.map(({ pathname, search }) => ({ pathname, search })))); } catch { /* chế độ riêng tư: thẻ vẫn chạy, chỉ không nhớ */ } }, [tabs]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!menuAt) return;
    const off = () => setMenuAt(null);
    window.addEventListener('click', off); window.addEventListener('scroll', off, true);
    return () => { window.removeEventListener('click', off); window.removeEventListener('scroll', off, true); };
  }, [menuAt]);
  const go = (tab: Tab) => { fromTab.current = true; onNavigate(tab.pathname + tab.search, { fromTab: true }); };
  const close = (keep: (x: Tab) => boolean) => {
    const r = closeTabs(shown, keep, current.pathname, home);
    setTabs(r.tabs); setMenuAt(null);
    if (r.closed.length) onClosed?.(r.closed);
    if (r.goTo) { fromTab.current = true; onNavigate(r.goTo, { fromTab: true }); }
  };
  return (
    <div className="bz-ws">
      <div className="bz-ws-tabs" role="tablist" aria-label={t('tabs.label')}>
        {shown.map((x) => {
          const info = tabLabel(x.pathname, titles);
          const on = x.pathname === current.pathname;
          const mark = dropAt?.pathname === x.pathname && drag !== x.pathname ? (dropAt.after ? 'bz-ws-drop-after' : 'bz-ws-drop-before') : undefined;
          return (
            <div key={x.pathname} role="tab" aria-selected={on} tabIndex={on ? 0 : -1} className={cx('bz-ws-tab', on && 'bz-ws-active', drag === x.pathname && 'bz-ws-dragging', mark)}
              title={info.code ? `${info.label} (${info.code})` : info.label} draggable
              onClick={() => !on && go(x)} onKeyDown={(e) => { if (e.key === 'Enter' && !on) go(x); }}
              onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); close((y) => y.pathname !== x.pathname); } }}
              onContextMenu={(e) => { e.preventDefault(); setMenuAt({ x: e.clientX, y: e.clientY, pathname: x.pathname }); }}
              onDragStart={(e) => { setDrag(x.pathname); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', x.pathname); }}
              onDragOver={(e) => { if (!drag) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setDropAt({ pathname: x.pathname, after: e.clientX > r.left + r.width / 2 }); }}
              onDrop={(e) => { e.preventDefault(); if (drag && dropAt) setTabs((l) => moveTab(l, drag, dropAt.pathname, dropAt.after)); setDrag(null); setDropAt(null); }}
              onDragEnd={() => { setDrag(null); setDropAt(null); }}>
              <span className="bz-ws-label">{info.label}</span>
              <button type="button" className="bz-ws-x" title={t('tabs.close')} aria-label={t('tabs.close_named', { label: info.label })}
                onClick={(e) => { e.stopPropagation(); close((y) => y.pathname !== x.pathname); }}>×</button>
            </div>
          );
        })}
        {strip}
      </div>
      {menuAt && (
        <div className="bz-ctx" role="menu" style={{ left: menuAt.x, top: menuAt.y }} onClick={(e) => e.stopPropagation()}>
          <button type="button" role="menuitem" onClick={() => close((y) => y.pathname !== menuAt.pathname)}>{t('tabs.close')}</button>
          <button type="button" role="menuitem" disabled={shown.length < 2} onClick={() => close((y) => y.pathname === menuAt.pathname)}>{t('tabs.close_others')}</button>
          <button type="button" role="menuitem" onClick={() => close(() => false)}>{t('tabs.close_all')}</button>
        </div>
      )}
      {shown.map((x) => <section key={`${x.pathname}#${x.key}`} className="bz-ws-panel" role="tabpanel" hidden={x.pathname !== current.pathname}>{render(x, x.pathname === current.pathname)}</section>)}
    </div>
  );
}

// ================= thanh cửa sổ =================

/**
 * Dialog window registered in the dock: id, label, owning tab, minimized / dirty flags, order and `minimize` / `restore` / `close` handlers.
 * @bizcity-role CTR UIX
 */
export interface DockWin { id: string; key?: string; label: string; tab: string; minimized: boolean; dirty: boolean; order: number; minimize(): void; restore(): void; close(): void }
/**
 * Kho cửa sổ (không gắn React): đăng ký / cập nhật / gỡ, đọc ảnh chụp, theo dõi. Mỗi app một kho (`dockStore` mặc định).
 * @bizcity-role UIX
 */
export function createDockStore() {
  let wins: DockWin[] = [];
  let order = 0;
  const subs = new Set<() => void>();
  const emit = () => { wins = [...wins]; subs.forEach((f) => f()); };
  return {
    snapshot: () => wins,
    subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
    /** Thêm cửa sổ; cửa sổ khác đang mở CÙNG thẻ tự thu nhỏ (không chồng lên nhau). */
    add(w: Omit<DockWin, 'order'>) { for (const x of wins) if (!x.minimized && sameTab(x.tab, w.tab)) x.minimize(); wins.push({ ...w, order: ++order }); emit(); },
    update(id: string, patch: Partial<Pick<DockWin, 'label' | 'minimized' | 'dirty' | 'tab' | 'restore'>>) {
      const w = wins.find((x) => x.id === id);
      if (!w) return;
      if (Object.entries(patch).some(([k, v]) => (w as unknown as Record<string, unknown>)[k] !== v)) { Object.assign(w, patch); emit(); }
    },
    remove(id: string) { if (wins.some((x) => x.id === id)) { wins = wins.filter((x) => x.id !== id); emit(); } },
    /** Mở lại theo khoá (vd mở một phiếu đang thu nhỏ thì đưa nó lên, không mở trùng). */
    restore(key: string) { wins.find((x) => x.key === key)?.restore(); },
    /** Thu nhỏ mọi cửa sổ khác cùng thẻ trước khi mở lại `id`. */
    yieldTab(id: string, tab: string) { for (const x of wins) if (x.id !== id && !x.minimized && sameTab(x.tab, tab)) x.minimize(); },
  };
}
/**
 * Type of a dock window store returned by `createDockStore`.
 * @bizcity-role CTR UIX
 */
export type DockStore = ReturnType<typeof createDockStore>;
/**
 * Default shared dock window store used when `DockProvider` gets no `store`.
 * @bizcity-role UIX
 */
export const dockStore = createDockStore();
const sameTab = (a: string, b: string) => a.split('?')[0] === b.split('?')[0];
/**
 * Ô đang "mở" trên thanh: không thu nhỏ và thuộc thẻ đang xem.
 * @bizcity-role UIX
 */
export const dockActive = (w: Pick<DockWin, 'minimized' | 'tab'>, currentPath: string) => !w.minimized && sameTab(w.tab, currentPath);
/**
 * Đóng nhiều cửa sổ: các ô chưa lưu (để hỏi lại một lần).
 * @bizcity-role UIX
 */
export const dirtyOf = <W extends Pick<DockWin, 'dirty'>>(ws: W[]): W[] => ws.filter((w) => w.dirty);

const DockCtx = createContext<{ store: DockStore; tab: string; onNavigate?: (href: string) => void } | null>(null);
const Nested = createContext(false);
/**
 * Đặt một lần ở khung trang: kho cửa sổ + địa chỉ đang mở + điều hướng (mở lại cửa sổ ở thẻ khác thì chuyển thẻ).
 * @bizcity-role UIX
 */
export function DockProvider({ store = dockStore, current, onNavigate, children }: { store?: DockStore; current: string; onNavigate?: (href: string) => void; children?: ReactNode }) {
  const v = useMemo(() => ({ store, tab: current, onNavigate }), [store, current, onNavigate]);
  return <DockCtx.Provider value={v}>{children}</DockCtx.Provider>;
}
/**
 * Hộp thoại cha bọc nội dung: hộp thoại con lồng bên trong không tạo ô riêng (đi theo cha).
 * @bizcity-role UIX
 */
export function DockScope({ children }: { children?: ReactNode }) { return <Nested.Provider value>{children}</Nested.Provider>; }

/**
 * Chữ của tiêu đề (bỏ chữ của nút / ô chọn / nhãn trạng thái) làm tên ô.
 * @bizcity-role UIX
 */
export function headText(el: Node | null): string {
  if (!el) return '';
  if (el.nodeType === 3) return el.textContent ?? '';
  const h = el as HTMLElement;
  if (h.tagName === 'BUTTON' || h.tagName === 'SELECT' || h.classList?.contains('bz-modal-viewing') || h.classList?.contains('bz-modal-total')) return '';
  return [...el.childNodes].map(headText).join(' ');
}

/**
 * Gắn vào một hộp thoại cấp ngoài (trong DockProvider, không nằm trong DockScope khác). Trả `minimized` (ẩn bằng CSS, KHÔNG gỡ — dữ liệu đang nhập còn),
 * `minimize`, `headRef` (tiêu đề ⇒ tên ô), `top`. Ngoài DockProvider ⇒ top = false, không làm gì.
 * Dùng với Modal của lõi: `<Modal {...dockModalProps(d)} />`.
 * @bizcity-role UIX
 */
export function useDockWindow(onClose: () => void, o: { dirty?: boolean; key?: string; label?: string } = {}) {
  const ctx = useContext(DockCtx);
  const nested = useContext(Nested);
  const top = !!ctx && !nested;
  const id = useId();
  const [minimized, setMin] = useState(false);
  const headRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const tab = ctx?.tab ?? '';
  const tabRef = useRef(tab);
  const restore = () => {
    if (!ctx) return;
    ctx.store.yieldTab(id, tabRef.current);
    if (ctx.onNavigate && !sameTab(ctx.tab, tabRef.current)) ctx.onNavigate(tabRef.current);
    setMin(false);
  };
  useEffect(() => {
    if (!top) return;
    ctx!.store.add({ id, key: o.key, label: o.label ?? '', tab: tabRef.current, minimized: false, dirty: !!o.dirty, minimize: () => setMin(true), restore, close: () => closeRef.current() });
    return () => ctx!.store.remove(id);
  }, [top, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!top) return;
    const label = (o.label ?? headText(headRef.current)).replace(/\s+/g, ' ').trim().slice(0, 70);
    ctx!.store.update(id, { label, minimized, dirty: !!o.dirty, restore });
  });
  return { minimized: top && minimized, minimize: () => setMin(true), headRef, top };
}

/**
 * Nút "—" cạnh ✕ ở tiêu đề hộp thoại.
 * @bizcity-role UIX
 */
export function MinimizeButton({ onClick }: { onClick: () => void }) {
  const { t } = useT();
  return <button type="button" className="bz-dock-min" data-view-ok onClick={onClick} aria-label={t('dock.minimize')} title={t('dock.minimize_title')}>—</button>;
}
/**
 * Props nối useDockWindow vào Modal của lõi (form-kit): ẩn khi thu nhỏ, tên ô lấy từ tiêu đề, nút "—" ở đầu hộp.
 * @bizcity-role UIX ADP
 */
export function dockModalProps(d: ReturnType<typeof useDockWindow>): { minimized: boolean; headRef: (el: HTMLDivElement | null) => void; headExtra?: ReactNode } {
  return { minimized: d.minimized, headRef: (el) => { d.headRef.current = el; }, ...(d.top ? { headExtra: <MinimizeButton onClick={d.minimize} /> } : {}) };
}

/** Thanh dưới đáy: mỗi hộp thoại một ô (chấm = chưa lưu); bấm ô đang mở = thu nhỏ, bấm ô khác = mở lại (tự chuyển thẻ); × đóng; "Đóng tất cả" và chuột phải
 *  (thu nhỏ tất cả, đóng ô này / các ô khác / tất cả). Đóng mà có phiếu chưa lưu ⇒ hỏi lại một lần (Confirm của lõi). Không có hộp thoại ⇒ không hiện.
 * @bizcity-role UIX
 */
export function WindowDock({ store: store0 }: { store?: DockStore }) {
  const { t } = useT();
  const ctx = useContext(DockCtx);
  const store = store0 ?? ctx?.store ?? dockStore;
  const list = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const cur = ctx?.tab ?? '';
  const [menu, setMenu] = useState<{ x: number; y: number; id?: string } | null>(null);
  const [ask, setAsk] = useState<DockWin[] | null>(null);
  useEffect(() => {
    if (!menu) return;
    const off = () => setMenu(null);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('click', off); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('click', off); window.removeEventListener('keydown', esc); };
  }, [menu]);
  if (!list.length) return null;
  const closeMany = (ws: DockWin[]) => { setMenu(null); if (dirtyOf(ws).length) setAsk(ws); else ws.forEach((w) => w.close()); };
  const target = menu?.id ? list.find((w) => w.id === menu.id) : undefined;
  const sorted = [...list].sort((a, b) => a.order - b.order);
  return (
    <nav className="bz-dock" aria-label={t('dock.label')} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}>
      {sorted.map((w) => {
        const on = dockActive(w, cur);
        const label = w.label || t('modal.dialog');
        return (
          <span key={w.id} className={cx('bz-dock-chip', on && 'bz-dock-on', w.minimized && 'bz-dock-mini')} role="button" tabIndex={0}
            title={[label + (w.dirty ? ` — ${t('dock.unsaved')}` : ''), t(on ? 'dock.click_minimize' : 'dock.click_restore') + (sameTab(w.tab, cur) ? '' : ` (${t('dock.other_tab')})`)].join('\n')}
            onClick={() => (on ? w.minimize() : w.restore())} onKeyDown={(e) => { if (e.key === 'Enter') (on ? w.minimize() : w.restore()); }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, id: w.id }); }}>
            {w.dirty && <i className="bz-dock-dirty" aria-label={t('dock.unsaved')} />}
            <span className="bz-dock-label">{label}</span>
            <button type="button" className="bz-dock-x" title={t('dock.close_one')} aria-label={t('dock.close_one')} onClick={(e) => { e.stopPropagation(); closeMany([w]); }}>×</button>
          </span>
        );
      })}
      <button type="button" className="bz-dock-chip bz-dock-all" title={t('dock.close_all_title')} onClick={() => closeMany(list)}>{t('dock.close_all')}</button>
      {menu && (
        <div className="bz-ctx bz-dock-ctx" role="menu" style={{ left: menu.x, bottom: 40 }} onClick={(e) => e.stopPropagation()}>
          {target && <>
            <div className="bz-ctx-head">{target.label}{target.dirty ? ` · ${t('dock.unsaved')}` : ''}</div>
            <button type="button" role="menuitem" onClick={() => { (dockActive(target, cur) ? target.minimize() : target.restore()); setMenu(null); }}>{t(dockActive(target, cur) ? 'dock.minimize' : 'dock.restore')}</button>
            <button type="button" role="menuitem" onClick={() => closeMany([target])}>{t('dock.close_one')}</button>
            {list.length > 1 && <button type="button" role="menuitem" onClick={() => closeMany(list.filter((w) => w.id !== target.id))}>{t('dock.close_others', { count: list.length - 1 })}</button>}
          </>}
          <button type="button" role="menuitem" onClick={() => { list.forEach((w) => !w.minimized && w.minimize()); setMenu(null); }}>{t('dock.minimize_all')}</button>
          <button type="button" role="menuitem" onClick={() => closeMany(list)}>{t('dock.close_all_count', { count: list.length })}</button>
        </div>
      )}
      <Confirm open={!!ask} title={t('dock.confirm_title')} confirmLabel={t('dock.confirm_ok', { count: ask?.length ?? 0 })}
        consequence={<>{t('dock.confirm_body', { count: ask ? dirtyOf(ask).length : 0 })}<br />{ask && dirtyOf(ask).map((w) => <span key={w.id}>• {w.label || t('modal.dialog')}<br /></span>)}</>}
        onConfirm={() => { ask?.forEach((w) => w.close()); setAsk(null); }} onCancel={() => setAsk(null)} />
    </nav>
  );
}

// [2026-12-08 01:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6b — CSS chỉ token, lớp `bz-ws*` / `bz-dock*` / `bz-ctx*` riêng (L-99)
/**
 * Token-only CSS for the tab workspace, window dock and context menu (`.bz-ws*`, `.bz-dock*`, `.bz-ctx*`).
 * @bizcity-role UIX
 */
export const DOCK_KIT_CSS = `
.bz-ws{display:flex;flex-direction:column;min-width:0}
.bz-ws-tabs{display:flex;align-items:flex-end;gap:2px;overflow-x:auto;border-bottom:1px solid var(--border);padding:0 var(--space-2)}
.bz-ws-tab{display:inline-flex;align-items:center;gap:var(--space-1);max-width:220px;height:var(--control-sm);padding:0 var(--space-2);border:1px solid var(--border);border-bottom:0;border-radius:var(--radius-sm) var(--radius-sm) 0 0;background:var(--muted);color:var(--muted-foreground);font-size:var(--fs-sm);cursor:pointer;user-select:none}
.bz-ws-active{background:var(--card);color:var(--foreground);font-weight:600}
.bz-ws-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bz-ws-x{padding:0 2px;border:0;background:none;color:inherit;line-height:1;cursor:pointer;border-radius:var(--radius-sm)}
.bz-ws-x:hover{background:var(--accent)}
.bz-ws-dragging{opacity:.5}
.bz-ws-drop-before{box-shadow:inset 3px 0 0 var(--primary)}
.bz-ws-drop-after{box-shadow:inset -3px 0 0 var(--primary)}
.bz-ws-panel{min-width:0}
.bz-ctx{position:fixed;z-index:75;display:flex;flex-direction:column;min-width:200px;padding:var(--space-1);background:var(--popover);color:var(--foreground);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow)}
.bz-ctx button{padding:var(--space-1) var(--space-2);border:0;background:none;color:inherit;font:inherit;text-align:left;border-radius:var(--radius-sm);cursor:pointer}
.bz-ctx button:hover:not(:disabled){background:var(--accent)}
.bz-ctx button:disabled{color:var(--subtle-foreground);cursor:default}
.bz-ctx-head{padding:var(--space-1) var(--space-2);font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-dock{position:fixed;left:0;right:0;bottom:0;z-index:55;display:flex;align-items:center;gap:var(--space-1);overflow-x:auto;padding:var(--space-1) var(--space-2);background:var(--card);border-top:1px solid var(--border);box-shadow:var(--shadow)}
.bz-dock-chip{display:inline-flex;align-items:center;gap:var(--space-1);max-width:240px;height:var(--control-sm);padding:0 var(--space-2);border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--muted);color:var(--foreground);font:inherit;font-size:var(--fs-sm);cursor:pointer;flex:none}
.bz-dock-on{background:var(--primary-soft);border-color:var(--primary)}
.bz-dock-mini{color:var(--muted-foreground)}
.bz-dock-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bz-dock-dirty{width:8px;height:8px;border-radius:50%;background:var(--warning);flex:none}
.bz-dock-x{padding:0 2px;border:0;background:none;color:inherit;line-height:1;cursor:pointer}
.bz-dock-all{margin-left:auto;background:none}
.bz-dock-min{height:var(--control-sm);padding:0 var(--space-2);border:0;background:none;color:var(--muted-foreground);font:inherit;cursor:pointer;border-radius:var(--radius-sm)}
.bz-dock-min:hover{background:var(--muted);color:var(--foreground)}
@media print{.bz-ws-tabs,.bz-dock,.bz-ctx{display:none}.bz-ws-panel[hidden]{display:none}}
`;
/**
 * CSS của dock-kit: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function DockKitStyles() { return styleEl('dock-kit', DOCK_KIT_CSS); }
