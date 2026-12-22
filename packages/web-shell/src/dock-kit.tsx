// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 01:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6b (Q-UI-3) — vùng làm việc nhiều thẻ + thanh cửa sổ dưới đáy của open-ketoan về lõi
//   (`@bizcity/web-shell/dock-kit`): TabWorkspace (mỗi màn một thẻ, giữ nguyên trạng thái khi chuyển, đóng / kéo xếp / chuột phải, nhớ trong phiên),
//   WindowDock + useDockWindow (hộp thoại thu nhỏ xuống thanh dưới, giữ nguyên dữ liệu đang nhập; đóng nhiều có phiếu chưa lưu thì hỏi lại bằng Confirm của lõi,
//   không window.confirm). Không react-router: app đưa địa chỉ đang mở (`current`), `onNavigate`, và cách vẽ một thẻ (`render`).
//   CHƯA chuyển: giữ bản nháp hộp thoại qua tải lại trang (open-ketoan `GiuHopThoai`) — app giữ phần đó, xem tài liệu chuẩn hoá §3b.
// [2026-12-22 02:00 PM Võ Hoàng] PHASE-008 SUC-06 — SUC-06a (= open-ketoan S047-50): chỗ cắm cho khung thẻ của app — openTab `evict` / `meta`, isTabsFull, parseTabs, mergeTabs; TabWorkspace `confirmFull` (hỏi trước khi quá giới hạn), nạp lại khi `storeKey` đổi, `remote` (kho thẻ từ xa), `metaOf`, `status` / `renderBlocked` (chip có chữ + lý do, thẻ bị chặn không dựng màn), `showCode`, `showCloseOthers`, `onTabsChange`, phím ← → Home End; G9 DraftKeeper / localDraftKeeper / DockProvider `drafts` / useKeptDraft. Chỉ thêm, mặc định như cũ (K1) (đóng góp)
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject, type ReactNode, type SetStateAction } from 'react';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { Confirm } from './ui-kit.js';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ') || undefined;

// ================= thẻ màn =================

/**
 * Workspace tab: `pathname`, `search` and a render `key` that changes when the tab must be rebuilt.
 * @bizcity-role CTR UIX
 */
export interface Tab { pathname: string; search: string; key: number; /** Dữ liệu riêng của app gắn lúc mở (vd mở từ ghế nào), nhớ cùng thẻ. */ meta?: unknown }
/**
 * Location of a tab: `pathname` and `search`.
 * @bizcity-role CTR UIX
 */
export interface Address { pathname: string; search: string }
let seq = 0;
const nextKey = () => ++seq;

/** Mở địa chỉ thành thẻ: có rồi ⇒ chuyển (đổi tham số thì vẽ lại thẻ, trừ khi bấm từ thanh thẻ `fromTab` hoặc thay địa chỉ `replace` — giữ nguyên);
 *  chưa có ⇒ thêm cuối (kèm `meta` nếu có); quá `max` ⇒ đóng thẻ cũ nhất (không phải thẻ vừa mở) — `evict: false` thì giữ nguyên danh sách để app hỏi. Thuần — test được.
 * @bizcity-role UIX
 */
export function openTab(tabs: Tab[], at: Address, o: { fromTab?: boolean; replace?: boolean; max?: number; evict?: boolean; meta?: unknown } = {}): Tab[] {
  const found = tabs.find((t) => t.pathname === at.pathname);
  if (found) {
    if (o.fromTab || found.search === at.search) return tabs;
    return tabs.map((t) => (t === found ? { ...t, search: at.search, ...(o.replace ? {} : { key: nextKey() }) } : t));
  }
  const max = o.max ?? 20;
  if (o.evict === false && tabs.length >= max) return tabs;
  let next = [...tabs, { pathname: at.pathname, search: at.search, key: nextKey(), ...(o.meta !== undefined ? { meta: o.meta } : {}) }];
  while (next.length > max) { const i = next.findIndex((x) => x.pathname !== at.pathname); next = next.filter((_, k) => k !== i); }
  return next;
}
/**
 * Mở `at` thành thẻ mới có vượt giới hạn `max` không (đã mở rồi ⇒ không).
 * @bizcity-role UIX
 */
export function isTabsFull(tabs: readonly Pick<Tab, 'pathname'>[], at: Pick<Address, 'pathname'>, max = 20): boolean {
  return !tabs.some((t) => t.pathname === at.pathname) && tabs.length >= max;
}
/**
 * Gộp thẻ từ xa (máy chủ) với thẻ đang mở: thẻ từ xa chưa mở đứng trước, chỉ lấy đủ chỗ trống tới `max`; thẻ đang mở giữ nguyên.
 * @bizcity-role UIX
 */
export function mergeTabs<T extends Pick<Tab, 'pathname'>>(remote: T[], open: T[], max = 20): T[] {
  const add = remote.filter((t) => !open.some((x) => x.pathname === t.pathname));
  return [...add.slice(0, Math.max(0, max - open.length)), ...open];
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
 * Danh sách thẻ đã nhớ (JSON đã đọc, từ máy hay từ xa) ⇒ thẻ: bỏ mục hỏng, bỏ trùng đường dẫn, bỏ tham số lệnh, giữ `meta`.
 * @bizcity-role UIX DAT
 */
export function parseTabs(raw: unknown, drop: readonly string[] = []): Tab[] {
  if (!Array.isArray(raw)) return [];
  return (raw as { pathname?: unknown; search?: unknown; meta?: unknown }[])
    .filter((t): t is { pathname: string; search?: unknown; meta?: unknown } => !!t && typeof t.pathname === 'string')
    .map((t) => ({ pathname: t.pathname, search: dropParams(typeof t.search === 'string' ? t.search : '', drop), key: nextKey(), ...(t.meta !== undefined ? { meta: t.meta } : {}) }))
    .filter((t, i, a) => a.findIndex((x) => x.pathname === t.pathname) === i);
}
/**
 * Đọc thẻ đã nhớ (bỏ trùng đường dẫn, bỏ tham số lệnh, giữ `meta`); hỏng / không có ⇒ [].
 * @bizcity-role UIX DAT
 */
export function loadTabs(store: TabStore | null, key: string, drop: readonly string[] = []): Tab[] {
  try { return parseTabs(JSON.parse(store?.getItem(key) ?? '[]'), drop); } catch { return []; } // nuot-loi: dữ liệu nhớ hỏng ⇒ bắt đầu không thẻ
}
/** Thẻ ở dạng nhớ (máy / từ xa): đường dẫn, tham số, `meta` (không có thì bỏ). */
const stored = (tabs: Tab[]) => tabs.map(({ pathname, search, meta }) => (meta !== undefined ? { pathname, search, meta } : { pathname, search }));
const sessionStore = (): TabStore | null => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; } };

/**
 * Kho thẻ từ xa (vd tuỳ chọn của người dùng trên máy chủ): `load` đọc danh sách đã nhớ (JSON bất kỳ, đi qua `parseTabs`), `save` ghi danh sách mới.
 * @bizcity-role CTR DAT
 */
export interface TabRemote { load(): Promise<unknown>; save(tabs: { pathname: string; search: string; meta?: unknown }[]): void }
/**
 * Trạng thái một thẻ do app đưa (thường lấy từ máy chủ): nhãn chữ trên thẻ, lý do, bước tiếp; `blocked` ⇒ thân thẻ không dựng màn mà hiện lý do.
 * @bizcity-role CTR UIX
 */
export interface TabStatus { label: string; reason?: string; /** Bước tiếp theo người dùng làm được (chữ). */ next?: string; tone?: 'danger' | 'warning' | 'info' | 'success'; blocked?: boolean; /** Nút của app trong thân thẻ bị chặn (vd đổi ghế rồi mở). */ actions?: ReactNode }
/**
 * Props của `TabWorkspace`.
 * @bizcity-role CTR UIX
 */
export interface TabWorkspaceProps {
  current: Address; onNavigate: (href: string, o?: { fromTab?: boolean }) => void; render: (tab: Tab, active: boolean) => ReactNode;
  titles: ReadonlyMap<string, { label: string; code?: string }>; home?: string; max?: number; store?: TabStore | null; storeKey?: string;
  /** Tham số lệnh bỏ khi khôi phục (open-ketoan: mo, moi…). */ dropOnRestore?: readonly string[];
  /** Báo các thẻ vừa đóng (vd hộp thoại trong thẻ giữ bản nháp). */ onClosed?: (pathnames: string[]) => void;
  /** Khối nằm cuối thanh thẻ (nút của app). */ strip?: ReactNode;
  /** Đủ `max` thẻ mà mở màn mới: hỏi app đóng thẻ nào (trả đường dẫn) hay thôi (`null` ⇒ quay về thẻ đang xem). Không truyền ⇒ tự đóng thẻ cũ nhất như cũ. */
  confirmFull?: (pending: Address, tabs: Tab[]) => Promise<string | null>;
  /** Kho thẻ từ xa: máy chưa nhớ thẻ nào thì đọc từ xa, gộp với thẻ vừa mở rồi mới ghi; sau đó ghi gom theo `remoteDelay` ms (mặc định 1500). */
  remote?: TabRemote; remoteDelay?: number;
  /** Dữ liệu gắn vào thẻ mới lúc mở (vd ghế đang ngồi). */ metaOf?: (at: Address) => unknown;
  /** Trạng thái của thẻ (chip có chữ + lý do; `blocked` ⇒ không dựng màn). */ status?: (tab: Tab) => TabStatus | undefined;
  /** Vẽ riêng thân thẻ bị chặn (mặc định: nhãn, lý do, bước tiếp, nút của app, nút Đóng thẻ). */ renderBlocked?: (tab: Tab, status: TabStatus) => ReactNode;
  /** Hiện mã màn trên thẻ. */ showCode?: boolean; /** Nút "Đóng các thẻ khác" cuối dải thẻ (khi ≥ 2 thẻ). */ showCloseOthers?: boolean;
  /** Báo danh sách thẻ đang hiện mỗi khi đổi. */ onTabsChange?: (tabs: Tab[]) => void;
}

/** Phím ← → Home End trên một thẻ: đưa con trỏ sang thẻ bên cạnh / đầu / cuối (không chuyển màn — Enter mới chuyển). */
function moveFocus(e: ReactKeyboardEvent<HTMLElement>) {
  const all = [...(e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
  const i = all.indexOf(e.currentTarget);
  const to = e.key === 'ArrowRight' ? all[i + 1] : e.key === 'ArrowLeft' ? all[i - 1] : e.key === 'Home' ? all[0] : e.key === 'End' ? all[all.length - 1] : undefined;
  if (to) { e.preventDefault(); to.focus(); }
}

type TabOpts = TabWorkspaceProps & { home: string; max: number; storeKey: string; dropOnRestore: readonly string[]; remoteDelay: number };
const tabDefaults = (p: TabWorkspaceProps): TabOpts => ({ ...p, home: p.home ?? '/', max: p.max ?? 20, storeKey: p.storeKey ?? 'bizcity.tabs', dropOnRestore: p.dropOnRestore ?? [], remoteDelay: p.remoteDelay ?? 1500 });
interface TabCore { tabs: Tab[]; setTabs: Dispatch<SetStateAction<Tab[]>>; tabsRef: MutableRefObject<Tab[]>; fromTab: MutableRefObject<boolean>; opts: { max: number; evict?: false } }

/** Đủ thẻ mà mở màn mới: hỏi app; có đường dẫn ⇒ đóng thẻ đó rồi mở; `null` ⇒ quay về thẻ đang xem trước đó. Trả hàm huỷ (địa chỉ đổi tiếp thì bỏ câu trả lời cũ). */
function askFull(q: TabOpts, c: TabCore, back: Address | null): () => void {
  const pending = { pathname: q.current.pathname, search: q.current.search };
  let live = true;
  void q.confirmFull!(pending, c.tabsRef.current).then((drop) => {
    if (!live) return;
    if (drop) { c.setTabs((l) => openTab(l.filter((x) => x.pathname !== drop), pending, { ...c.opts, meta: q.metaOf?.(pending) })); q.onClosed?.([drop]); return; }
    c.fromTab.current = true;
    q.onNavigate(back ? back.pathname + back.search : q.home, { fromTab: true });
  }, () => undefined); // nuot-loi: hộp hỏi của app lỗi ⇒ không đóng thẻ nào, danh sách giữ nguyên
  return () => { live = false; };
}
/** Địa chỉ đổi ⇒ mở / chuyển thẻ; đủ thẻ và app có `confirmFull` ⇒ hỏi trước. */
function useOpenOnNavigate(q: TabOpts, c: TabCore) {
  const lastOpen = useRef<Address | null>(null);
  const own = c.tabs.find((x) => x.pathname === q.current.pathname);
  if (own) lastOpen.current = { pathname: own.pathname, search: own.search };
  useEffect(() => {
    const ft = c.fromTab.current; c.fromTab.current = false;
    if (q.confirmFull && isTabsFull(c.tabsRef.current, q.current, q.max)) return askFull(q, c, lastOpen.current);
    const meta = q.metaOf?.(q.current);
    c.setTabs((list) => openTab(list, q.current, { fromTab: ft, ...c.opts, meta }));
    return undefined;
  }, [q.current.pathname, q.current.search]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** Nhớ thẻ ở máy; khoá nhớ đổi (vd đổi người / bộ sổ) ⇒ nạp lại thẻ của khoá mới, giữ thẻ đang xem. */
function useStoredTabs(q: TabOpts, c: TabCore, st: TabStore | null) {
  const keyNow = useRef(q.storeKey);
  useEffect(() => {
    if (keyNow.current === q.storeKey) return;
    keyNow.current = q.storeKey;
    c.setTabs(openTab(loadTabs(st, q.storeKey, q.dropOnRestore), q.current, { fromTab: true, ...c.opts, meta: q.metaOf?.(q.current) }));
  }, [q.storeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { st?.setItem(q.storeKey, JSON.stringify(stored(c.tabs))); } catch { /* nuot-loi: chế độ riêng tư: thẻ vẫn chạy, chỉ không nhớ */ } }, [c.tabs]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** Kho từ xa: máy chưa nhớ thẻ ⇒ đọc từ xa trước, không để thẻ của trang đang xem đè mất danh sách từ xa; sau đó ghi gom. */
function useRemoteTabs(q: TabOpts, c: TabCore) {
  const [restored, setRestored] = useState(() => !q.remote || c.tabs.length > 0);
  useEffect(() => {
    if (restored || !q.remote) return undefined;
    let live = true;
    void q.remote.load().then((v) => {
      if (!live) return;
      const got = parseTabs(v, q.dropOnRestore);
      if (got.length) c.setTabs((cur) => mergeTabs(got, cur, q.max));
      setRestored(true);
    }, () => undefined); // nuot-loi: không đọc được kho từ xa ⇒ phiên này không ghi đè kho từ xa
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const r = q.remote;
    if (!restored || !r) return undefined;
    const x = setTimeout(() => r.save(stored(c.tabsRef.current)), q.remoteDelay);
    return () => clearTimeout(x);
  }, [c.tabs, restored]); // eslint-disable-line react-hooks/exhaustive-deps
}
function useTabList(q: TabOpts, st: TabStore | null): TabCore & { shown: Tab[] } {
  const evict = q.confirmFull ? (false as const) : undefined;
  const [tabs, setTabs] = useState<Tab[]>(() => loadTabs(st, q.storeKey, q.dropOnRestore));
  const tabsRef = useRef(tabs); tabsRef.current = tabs;
  const fromTab = useRef(false);
  const c: TabCore = { tabs, setTabs, tabsRef, fromTab, opts: { max: q.max, evict } };
  // địa chỉ đang mở luôn có thẻ (cả lần đầu, kể cả khi vẽ ở máy chủ); đủ thẻ mà đang hỏi thì chưa thêm
  const shown = useMemo(() => openTab(tabs, q.current, { fromTab: true, max: q.max, evict }), [tabs, q.current.pathname, q.current.search, q.max, evict]); // eslint-disable-line react-hooks/exhaustive-deps
  useOpenOnNavigate(q, c);
  useStoredTabs(q, c, st);
  useRemoteTabs(q, c);
  return { ...c, shown };
}

type MenuAt = { x: number; y: number; pathname: string } | null;
interface TabBarCtx {
  q: TabOpts; drag: string | null; setDrag: (p: string | null) => void; dropAt: { pathname: string; after: boolean } | null; setDropAt: (d: { pathname: string; after: boolean } | null) => void;
  setTabs: Dispatch<SetStateAction<Tab[]>>; go: (t: Tab) => void; close: (keep: (x: Tab) => boolean) => void; setMenuAt: (m: MenuAt) => void; statusOf: ReadonlyMap<string, TabStatus | undefined>;
}
const dragClass = (c: TabBarCtx, p: string) => (c.drag === p ? 'bz-ws-dragging' : c.dropAt?.pathname === p ? (c.dropAt.after ? 'bz-ws-drop-after' : 'bz-ws-drop-before') : undefined);
const dragHandlers = (c: TabBarCtx, p: string) => ({
  onDragStart: (e: DragEvent<HTMLElement>) => { c.setDrag(p); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p); },
  onDragOver: (e: DragEvent<HTMLElement>) => { if (!c.drag) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); c.setDropAt({ pathname: p, after: e.clientX > r.left + r.width / 2 }); },
  onDrop: (e: DragEvent<HTMLElement>) => { e.preventDefault(); const d = c.drag; const at = c.dropAt; if (d && at) c.setTabs((l) => moveTab(l, d, at.pathname, at.after)); c.setDrag(null); c.setDropAt(null); },
  onDragEnd: () => { c.setDrag(null); c.setDropAt(null); },
});
/** Chip trạng thái trên thẻ: nhãn chữ + lý do / bước tiếp (chú thích và chữ ẩn cho trình đọc màn hình). */
function TabStatusChip({ status: s }: { status?: TabStatus }) {
  if (!s) return null;
  const why = [s.reason, s.next].filter(Boolean).join(' — ');
  return <span className={cx('bz-ws-status', `bz-ws-status-${s.tone ?? 'info'}`)} title={why || undefined}>{s.label}{why && <span className="bz-ws-sr">{why}</span>}</span>;
}
function TabChip({ tab: x, ctx }: { tab: Tab; ctx: TabBarCtx }) {
  const { t } = useT();
  const info = tabLabel(x.pathname, ctx.q.titles);
  const on = x.pathname === ctx.q.current.pathname;
  const closeMe = () => ctx.close((y) => y.pathname !== x.pathname);
  return (
    <div role="tab" aria-selected={on} tabIndex={on ? 0 : -1} className={cx('bz-ws-tab', on && 'bz-ws-active', dragClass(ctx, x.pathname))}
      title={info.code ? `${info.label} (${info.code})` : info.label} draggable
      onClick={() => !on && ctx.go(x)} onKeyDown={(e) => { if (e.key === 'Enter' && !on) ctx.go(x); else moveFocus(e); }}
      onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); closeMe(); } }}
      onContextMenu={(e) => { e.preventDefault(); ctx.setMenuAt({ x: e.clientX, y: e.clientY, pathname: x.pathname }); }}
      {...dragHandlers(ctx, x.pathname)}>
      <span className="bz-ws-label">{info.label}</span>
      {ctx.q.showCode && info.code && <span className="bz-ws-code">{info.code}</span>}
      <TabStatusChip status={ctx.statusOf.get(x.pathname)} />
      <button type="button" className="bz-ws-x" title={t('tabs.close')} aria-label={t('tabs.close_named', { label: info.label })}
        onClick={(e) => { e.stopPropagation(); closeMe(); }}>×</button>
    </div>
  );
}
/** Thân thẻ: màn của app; thẻ bị chặn ⇒ lý do, bước tiếp, nút của app, nút Đóng thẻ (hoặc `renderBlocked` của app). */
function TabBody({ tab, status: s, q, close }: { tab: Tab; status?: TabStatus; q: TabOpts; close: (keep: (x: Tab) => boolean) => void }) {
  const { t } = useT();
  if (!s?.blocked) return <>{q.render(tab, tab.pathname === q.current.pathname)}</>;
  if (q.renderBlocked) return <>{q.renderBlocked(tab, s)}</>;
  return (
    <div className="bz-ws-blocked" role="alert">
      <h3>{s.label}</h3>
      {s.reason && <p>{s.reason}</p>}
      {s.next && <p className="bz-ws-next">{t('tabs.next', { next: s.next })}</p>}
      <div className="bz-ws-blocked-actions">{s.actions}<button type="button" onClick={() => close((y) => y.pathname !== tab.pathname)}>{t('tabs.blocked_close')}</button></div>
    </div>
  );
}
function TabMenu({ at, count, close }: { at: NonNullable<MenuAt>; count: number; close: (keep: (x: Tab) => boolean) => void }) {
  const { t } = useT();
  return (
    <div className="bz-ctx" role="menu" style={{ left: at.x, top: at.y }} onClick={(e) => e.stopPropagation()}>
      <button type="button" role="menuitem" onClick={() => close((y) => y.pathname !== at.pathname)}>{t('tabs.close')}</button>
      <button type="button" role="menuitem" disabled={count < 2} onClick={() => close((y) => y.pathname === at.pathname)}>{t('tabs.close_others')}</button>
      <button type="button" role="menuitem" onClick={() => close(() => false)}>{t('tabs.close_all')}</button>
    </div>
  );
}
function useMenuDismiss(menuAt: MenuAt, setMenuAt: (m: MenuAt) => void) {
  useEffect(() => {
    if (!menuAt) return;
    const off = () => setMenuAt(null);
    window.addEventListener('click', off); window.addEventListener('scroll', off, true);
    return () => { window.removeEventListener('click', off); window.removeEventListener('scroll', off, true); };
  }, [menuAt]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Vùng làm việc nhiều thẻ: mỗi màn (đường dẫn) một thẻ; mọi thẻ đã mở cùng được dựng, thẻ không xem thì ẩn (không dựng lại khi quay lại) — ô lọc,
 * số liệu đang xem giữ nguyên. App đưa địa chỉ đang mở, `onNavigate` và `render(tab)` (app tự dựng router theo địa chỉ của thẻ nếu cần).
 * Thao tác: bấm thẻ để chuyển; × hoặc chuột giữa để đóng; chuột phải: đóng thẻ khác / đóng tất cả; kéo thả để xếp lại; ← → Home End đưa con trỏ giữa các thẻ.
 * Nhớ trong phiên (`store` / `storeKey`; khoá đổi ⇒ nạp lại), từ xa (`remote`). Chỗ cắm: hỏi khi đủ thẻ (`confirmFull`), dữ liệu thẻ (`metaOf`), trạng thái thẻ (`status`).
 * @bizcity-role UIX
 */
export function TabWorkspace(props: TabWorkspaceProps) {
  const q = tabDefaults(props);
  const { t } = useT();
  const c = useTabList(q, q.store === undefined ? sessionStore() : q.store);
  const [menuAt, setMenuAt] = useState<MenuAt>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ pathname: string; after: boolean } | null>(null);
  useEffect(() => { q.onTabsChange?.(c.shown); }, [c.shown]); // eslint-disable-line react-hooks/exhaustive-deps
  useMenuDismiss(menuAt, setMenuAt);
  const go = (tab: Tab) => { c.fromTab.current = true; q.onNavigate(tab.pathname + tab.search, { fromTab: true }); };
  const close = (keep: (x: Tab) => boolean) => {
    const r = closeTabs(c.shown, keep, q.current.pathname, q.home);
    c.setTabs(r.tabs); setMenuAt(null);
    if (r.closed.length) q.onClosed?.(r.closed);
    if (r.goTo) { c.fromTab.current = true; q.onNavigate(r.goTo, { fromTab: true }); }
  };
  const statusOf = new Map(c.shown.map((x) => [x.pathname, q.status?.(x)] as const));
  const ctx: TabBarCtx = { q, drag, setDrag, dropAt, setDropAt, setTabs: c.setTabs, go, close, setMenuAt, statusOf };
  return (
    <div className="bz-ws">
      <div className="bz-ws-tabs" role="tablist" aria-label={t('tabs.label')}>
        {c.shown.map((x) => <TabChip key={x.pathname} tab={x} ctx={ctx} />)}
        {q.showCloseOthers && c.shown.length > 1 && <button type="button" className="bz-ws-close-others" title={t('tabs.close_others_title')}
          onClick={() => close((y) => y.pathname === q.current.pathname)}>{t('tabs.close_others')}</button>}
        {q.strip}
      </div>
      {menuAt && <TabMenu at={menuAt} count={c.shown.length} close={close} />}
      {c.shown.map((x) => <section key={`${x.pathname}#${x.key}`} className="bz-ws-panel" role="tabpanel" hidden={x.pathname !== q.current.pathname}>
        <TabBody tab={x} status={statusOf.get(x.pathname)} q={q} close={close} />
      </section>)}
    </div>
  );
}

// ================= G9: giữ hộp thoại dở qua tải lại =================

/**
 * Nơi giữ nội dung hộp thoại đang nhập dở (theo khoá do app đặt, vd `po:<id>`). Lõi chỉ biết khoá và giá trị;
 * app cắm bộ nhớ máy theo người, hay kho nháp trên máy chủ.
 * @bizcity-role CTR DAT
 */
export interface DraftKeeper { read(key: string): unknown; write(key: string, value: unknown): void; remove(key: string): void }
/**
 * DraftKeeper trên bộ nhớ kiểu `localStorage` (JSON, khoá có tiền tố). Không có bộ nhớ / dữ liệu hỏng ⇒ đọc ra undefined, ghi bỏ qua.
 * @bizcity-role UIX DAT
 */
export function localDraftKeeper(store?: (TabStore & { removeItem(k: string): void }) | null, prefix = 'bizcity.draft:'): DraftKeeper {
  const st = store === undefined ? (() => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } })() : store;
  return {
    read(key) { try { const v = st?.getItem(prefix + key); return v == null ? undefined : JSON.parse(v); } catch { return undefined; } }, // nuot-loi: bản giữ hỏng ⇒ coi như không có
    write(key, value) { try { st?.setItem(prefix + key, JSON.stringify(value)); } catch { /* nuot-loi: đầy bộ nhớ / chế độ riêng tư ⇒ hộp thoại vẫn chạy, chỉ không giữ */ } },
    remove(key) { try { st?.removeItem(prefix + key); } catch { /* nuot-loi: như trên */ } },
  };
}
/**
 * Giữ `value` của một hộp thoại theo `key` (gom `delay` ms, mặc định 400; rời trang thì ghi ngay). Trả bản đã giữ lúc dựng (`restored`)
 * để hộp thoại mở lại đúng nội dung, và `clear()` khi đóng hẳn / lưu xong. Keeper: `o.keeper`, không có thì của `DockProvider`; không có ⇒ không làm gì.
 * @bizcity-role UIX DAT
 */
export function useKeptDraft<T>(key: string | undefined, value: T, o: { delay?: number; keeper?: DraftKeeper } = {}): { restored: T | undefined; clear(): void } {
  const ctx = useContext(DockCtx);
  const keeper = o.keeper ?? ctx?.drafts;
  const [restored] = useState<T | undefined>(() => (key && keeper ? (keeper.read(key) as T | undefined) : undefined));
  const done = useRef(false);
  const latest = useRef(value); latest.current = value;
  useEffect(() => {
    if (!key || !keeper || done.current) return undefined;
    const write = () => { if (!done.current) keeper.write(key, latest.current); };
    const x = setTimeout(write, o.delay ?? 400);
    window.addEventListener('pagehide', write);
    return () => { clearTimeout(x); window.removeEventListener('pagehide', write); };
  }, [key, keeper, value]); // eslint-disable-line react-hooks/exhaustive-deps
  return { restored, clear: () => { done.current = true; if (key && keeper) keeper.remove(key); } };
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

const DockCtx = createContext<{ store: DockStore; tab: string; onNavigate?: (href: string) => void; drafts?: DraftKeeper } | null>(null);
const Nested = createContext(false);
/**
 * Đặt một lần ở khung trang: kho cửa sổ + địa chỉ đang mở + điều hướng (mở lại cửa sổ ở thẻ khác thì chuyển thẻ).
 * @bizcity-role UIX
 */
export function DockProvider({ store = dockStore, current, onNavigate, drafts, children }: { store?: DockStore; current: string; onNavigate?: (href: string) => void;
  /** G9: nơi giữ nội dung hộp thoại dở qua tải lại trang (app cắm bộ nhớ máy / máy chủ). */ drafts?: DraftKeeper; children?: ReactNode }) {
  const v = useMemo(() => ({ store, tab: current, onNavigate, drafts }), [store, current, onNavigate, drafts]);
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
.bz-ws-code{font-family:var(--font-mono);font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-ws-status{display:inline-flex;align-items:center;padding:0 var(--space-1);border-radius:var(--radius-sm);font-size:var(--fs-xs);font-weight:600;background:var(--muted);color:var(--foreground);white-space:nowrap}
.bz-ws-status-danger{background:var(--danger-soft,var(--muted));color:var(--danger,var(--foreground))}
.bz-ws-status-warning{background:var(--warning-soft,var(--muted));color:var(--warning-foreground,var(--foreground))}
.bz-ws-status-success{background:var(--success-soft,var(--muted));color:var(--success,var(--foreground))}
.bz-ws-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.bz-ws-close-others{flex:none;align-self:center;margin-left:auto;padding:0 var(--space-2);height:var(--control-sm);border:0;background:none;color:var(--muted-foreground);font:inherit;font-size:var(--fs-sm);cursor:pointer;border-radius:var(--radius-sm)}
.bz-ws-close-others:hover{background:var(--accent);color:var(--foreground)}
.bz-ws-blocked{max-width:560px;margin:var(--space-4) auto;padding:var(--space-4);border:1px solid var(--border);border-radius:var(--radius);background:var(--card)}
.bz-ws-blocked h3{margin:0 0 var(--space-2);font-size:var(--fs-lg)}
.bz-ws-blocked p{margin:0 0 var(--space-2)}
.bz-ws-blocked-actions{display:flex;flex-wrap:wrap;gap:var(--space-2)}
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
