// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 01:11 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6a (Q-UI-3) — khung app của open-ketoan về lõi (`@bizcity/web-shell/nav-kit`):
//   SideNav (nhóm → bung danh sách màn, thu gọn, ghim), MenuSearch (Ctrl + K, gõ mã hoặc tên), MobileNav (☰ trên màn hẹp), AppFrame (đầu · menu · nội dung).
//   Q-UI-3: lõi KHÔNG kéo react-router — mục menu là `<a href>` thật (R-ROUTE: F5 / mở tab mới đúng chỗ), bấm thường thì gọi `onNavigate(href)` của app.
//   Dữ liệu menu: `NavGroup[]` (app tự dựng, hoặc `menuFromMeta()` từ action `core.meta.menu` của lõi). Biểu tượng, nhóm riêng (Báo cáo, Đang phát triển…) là chỗ cắm.
// [2026-12-22 02:00 PM Võ Hoàng] PHASE-008 SUC-06 — SUC-06a (= open-ketoan S047-50): SideNav kéo rộng được (`width`, `onResize`, `minWidth`, `maxWidth`; tay nắm separator, con trỏ kéo hoặc phím ← →), clampWidth. Chỉ thêm, mặc định như cũ (K1) (đóng góp)
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { fold } from './grid-model.js';
// [2026-12-08 10:13 PM Johnny Chu - Chu Hoàng Anh] S003-20a — tìm bản ghi trong ô Ctrl K
import { navOrder, RECORD_DEBOUNCE_MS, runRecordSearch, searchCommands, wantsRecords, type HrefOf, type NavCommand, type RecordState } from './record-search-model.js';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ') || undefined;

/**
 * Menu entry: key, label, optional quick code (e.g. `ACC65`) and `href`; entries without `href` render as not yet available.
 * @bizcity-role CTR UIX
 */
export interface NavItem { key: string; label: string; /** Mã gọi nhanh (ACC65, DM05…). */ code?: string; /** Không có ⇒ chức năng chưa làm (hiện mờ). */ href?: string }
/**
 * Optional labelled section of `NavItem`s inside a `NavGroup`.
 * @bizcity-role CTR UIX
 */
export interface NavSection { label?: string; items: NavItem[] }
/**
 * Top-level menu group: key, label, optional icon, optional home screen and label, and its sections of items.
 * @bizcity-role CTR UIX
 */
export interface NavGroup { key: string; label: string; icon?: ReactNode; /** Màn chính của nhóm (bấm tên nhóm). Không có ⇒ bấm tên nhóm là bung danh sách. */ home?: string; homeLabel?: string; sections: NavSection[] }

// ---------- hàm thuần ----------

const bare = (href: string) => href.split(/[?#]/)[0]!.replace(/\/+$/, '') || '/';
/**
 * Độ khớp của một mục với địa chỉ đang mở: dài nhất thắng; mục có tham số (?loai=…) chỉ khớp khi địa chỉ có đúng tham số đó, và sát hơn mục không tham số. 0 = không khớp.
 * @bizcity-role UIX
 */
export function matchScore(href: string | undefined, current: string): number {
  if (!href) return 0;
  const p = bare(href); const cur = bare(current);
  const n = cur === p || cur.startsWith(`${p}/`) ? p.length : 0;
  const q = n ? href.split('?')[1]?.split('#')[0] : undefined;
  if (!q) return n;
  const have = new URLSearchParams(current.split('?')[1]?.split('#')[0] ?? '');
  for (const [k, v] of new URLSearchParams(q)) if (have.get(k) !== v) return 0;
  return n + 1;
}
/**
 * Mục đang mở: khớp sát nhất trên toàn menu (một màn có thể ở nhiều nhóm — nhóm đang chọn được ưu tiên khi bằng điểm).
 * @bizcity-role UIX
 */
export function activeOf(groups: NavGroup[], current: string, preferGroup?: string): { group?: string; item?: string } {
  let best = 0; let out: { group?: string; item?: string } = {};
  for (const g of groups) {
    const cand: [string | undefined, string | undefined][] = [[undefined, g.home], ...g.sections.flatMap((s) => s.items.map((i) => [i.key, i.href] as [string, string | undefined]))];
    for (const [item, href] of cand) {
      const n = matchScore(href, current);
      if (n > best || (n > 0 && n === best && g.key === preferGroup && out.group !== preferGroup)) { best = n; out = { group: g.key, item }; }
    }
  }
  return out;
}
/**
 * Số cột của danh sách bung theo số dòng, để danh mục dài không phải cuộn.
 * @bizcity-role UIX
 */
export function flyColumns(g: NavGroup): 1 | 2 | 3 {
  const rows = g.sections.reduce((n, s) => n + s.items.length + (s.label ? 1 : 0), 0);
  return rows > 26 ? 3 : rows > 14 ? 2 : 1;
}
/**
 * Menu search hit: a `NavItem` with its group key, group label and resolved `href`.
 * @bizcity-role CTR UIX
 */
export interface FoundItem extends NavItem { group: string; groupLabel: string; href: string }
/**
 * Tìm chức năng: chỉ gõ số ⇒ khớp phần số của mã (gõ "6" ra ACC6 trước ACC65); có chữ ⇒ mã hoặc tên chứa chữ gõ, không dấu. Tối đa `limit` dòng.
 * @bizcity-role UIX
 */
export function searchMenu(groups: NavGroup[], text: string, limit = 8): FoundItem[] {
  const q = fold(text.trim());
  if (!q) return [];
  const all = groups.flatMap((g) => g.sections.flatMap((s) => s.items.filter((i) => i.href).map((i) => ({ ...i, href: i.href!, group: g.key, groupLabel: g.label }))));
  const seen = new Set<string>();
  const digits = /^\d+$/.test(q);
  return all
    .filter((x) => { if (seen.has(x.href)) return false; const code = fold(x.code ?? ''); const ok = digits ? code.replace(/^\D+/, '').startsWith(q) : code.includes(q) || fold(x.label).includes(q); if (ok) seen.add(x.href); return ok; })
    .sort((a, b) => (digits ? (a.code ?? '').length - (b.code ?? '').length : 0))
    .slice(0, limit);
}
/**
 * Menu của lõi (`core.meta.menu` ⇒ `{ groups: [{ group, items: [{ screen, label }] }] }`) thành NavGroup[]; app đưa nhãn nhóm và đường dẫn của màn.
 * @bizcity-role UIX ADP
 */
export function menuFromMeta(meta: { groups: { group: string; items: { screen: string; label: string }[] }[] }, hrefOf: (screen: string) => string, groupLabel: (group: string) => string = (g) => g): NavGroup[] {
  return meta.groups.map((g) => ({ key: g.group, label: groupLabel(g.group), sections: [{ items: g.items.map((i) => ({ key: i.screen, label: i.label, href: hrefOf(i.screen) })) }] }));
}
/**
 * Bấm thường (chuột trái, không phím bổ trợ, không target) ⇒ app tự điều hướng; Ctrl / Shift / chuột giữa ⇒ để trình duyệt mở tab mới như link thật.
 * @bizcity-role UIX
 */
export function isPlainClick(e: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }, target?: string | null): boolean {
  return !e.defaultPrevented && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && (!target || target === '_self');
}

// ---------- thành phần ----------

type Nav = { onNavigate: (href: string) => void };
function NavLink({ href, onNavigate, className, title, children, onClick, style }: Nav & { href: string; className?: string; title?: string; children?: ReactNode; onClick?: () => void; style?: CSSProperties }) {
  return <a href={href} className={className} title={title} style={style} onClick={(e) => { onClick?.(); if (isPlainClick(e, e.currentTarget.getAttribute('target'))) { e.preventDefault(); onNavigate(href); } }}>{children}</a>;
}

/**
 * Kẹp bề rộng menu trong [min, max], làm tròn px.
 * @bizcity-role UIX
 */
export function clampWidth(w: number, min: number, max: number): number { return Math.round(Math.min(max, Math.max(min, w))); }

const navWidth = (width: number | undefined, collapsed: boolean): CSSProperties | undefined => (width && !collapsed ? { width } : undefined);
/** Tay nắm ở mép phải menu: kéo bằng con trỏ, hoặc phím ← → (16 px) khi đang đứng trên tay nắm. Không có `onResize` hoặc menu đang thu gọn ⇒ không vẽ. */
function NavGrip({ width, onResize, hidden, min = 180, max = 420, label }: { width?: number; onResize?: (w: number) => void; hidden?: boolean; min?: number; max?: number; label: string }) {
  if (!onResize || hidden) return null;
  const startOf = (el: HTMLElement) => width ?? el.parentElement?.getBoundingClientRect().width ?? min;
  return <div className="bz-nav-grip" role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={width} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
    onPointerDown={(e) => {
      e.preventDefault();
      const x0 = e.clientX; const w0 = startOf(e.currentTarget);
      const move = (m: PointerEvent) => onResize(clampWidth(w0 + m.clientX - x0, min, max));
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    }}
    onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onResize(clampWidth(startOf(e.currentTarget) + (e.key === 'ArrowRight' ? 16 : -16), min, max)); } }} />;
}

/**
 * Props của `SideNav`.
 * @bizcity-role CTR UIX
 */
export interface SideNavProps extends Nav {
  groups: NavGroup[]; current: string; collapsed?: boolean; onCollapse?: (v: boolean) => void;
  isPinned?: (key: string) => boolean; onTogglePin?: (key: string) => void;
  /** Mục riêng của app đứng cuối (Báo cáo, Đang phát triển…). */ extra?: ReactNode; /** Khối đầu menu (nút thêm nhanh…). */ top?: ReactNode; preferGroup?: string;
  /** Bề rộng menu (px) do app nhớ. */ width?: number;
  /** Có ⇒ mép phải có tay nắm kéo rộng (chuột kéo, phím ← →); app nhận bề rộng mới đã kẹp trong [minWidth (180), maxWidth (420)]. */ onResize?: (width: number) => void; minWidth?: number; maxWidth?: number;
}

/** Thanh menu bên trái: mỗi nhóm một dòng; bấm tên nhóm vào màn chính của nhóm, rê chuột (hoặc bấm ›) bung danh sách màn sang phải.
 *  `current`: địa chỉ đang mở (pathname + search) để tô mục đang chọn. Ghim màn hay dùng: `isPinned` / `onTogglePin` (không truyền ⇒ không có nút ghim).
 * @bizcity-role UIX
 */
export function SideNav({ groups, current, onNavigate, collapsed = false, onCollapse, isPinned, onTogglePin, extra, top, preferGroup, width, onResize, minWidth, maxWidth }: SideNavProps) {
  const { t } = useT();
  const act = useMemo(() => activeOf(groups, current, preferGroup), [groups, current, preferGroup]);
  const [open, setOpen] = useState<{ key: string; top: number; left: number } | null>(null);
  const root = useRef<HTMLElement>(null);
  const fly = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const cancel = () => { if (timer.current) window.clearTimeout(timer.current); };
  useEffect(() => { setOpen(null); }, [current]);
  useEffect(() => cancel, []);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const x = e.target as Node; if (!root.current?.contains(x) && !fly.current?.contains(x)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  // danh sách dài: đẩy lên cho vừa đáy, dài hơn màn thì cuộn trong khung
  useEffect(() => {
    if (!open || !fly.current) return;
    const floor = window.innerHeight - 8;
    fly.current.style.maxHeight = `${floor - 8}px`;
    const over = fly.current.getBoundingClientRect().bottom - floor;
    if (over > 0) setOpen((o) => (o ? { ...o, top: Math.max(8, o.top - over) } : o));
  }, [open?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (key: string, el: Element) => { const r = (el.closest('.bz-nav-row') ?? el).getBoundingClientRect(); return { key, top: r.top, left: r.right + 4 }; };
  const hoverIn = (g: NavGroup, el: HTMLElement) => { cancel(); timer.current = window.setTimeout(() => setOpen((o) => (o?.key === g.key ? o : at(g.key, el))), open ? 60 : 150); };
  const hoverOut = () => { cancel(); timer.current = window.setTimeout(() => setOpen(null), 250); };
  const toggle = (g: NavGroup, el: Element) => setOpen((o) => (o?.key === g.key ? null : at(g.key, el)));
  const og = groups.find((g) => g.key === open?.key);
  return (
    <aside className={cx('bz-nav', collapsed && 'bz-nav-collapsed')} aria-label={t('nav.menu')} ref={root} style={navWidth(width, collapsed)}>
      <NavGrip width={width} onResize={onResize} hidden={collapsed} min={minWidth} max={maxWidth} label={t('nav.resize')} />
      <nav className="bz-nav-body">
        {top}
        {groups.map((g) => {
          const label = <>{g.icon ? <span className="bz-nav-ico" aria-hidden="true">{g.icon}</span> : null}<span className="bz-nav-label">{g.label}</span></>;
          // dòng nhóm = liên kết tới màn chính (hoặc nút bung nếu nhóm không có màn chính) + nút › bung danh sách — hai phần tử anh em, không lồng nút trong liên kết
          return (
            <div key={g.key} className={cx('bz-nav-row', act.group === g.key && 'bz-nav-active', open?.key === g.key && 'bz-nav-open')} onMouseEnter={(e) => hoverIn(g, e.currentTarget)} onMouseLeave={hoverOut}>
              {g.home
                ? <NavLink href={g.home} onNavigate={onNavigate} className="bz-nav-link" title={t('nav.group_title', { group: g.label, home: g.homeLabel ?? t('nav.overview') })} onClick={() => { cancel(); setOpen(null); }}>{label}</NavLink>
                : <button type="button" className="bz-nav-link" title={g.label} onClick={(e) => { cancel(); toggle(g, e.currentTarget); }}>{label}</button>}
              <button type="button" tabIndex={-1} className="bz-nav-arrow" title={t('nav.show_all')} aria-label={t('nav.show_all')} aria-expanded={open?.key === g.key}
                onClick={(e) => { e.stopPropagation(); cancel(); toggle(g, e.currentTarget); }}>›</button>
            </div>
          );
        })}
        {extra}
      </nav>
      {onCollapse && <button type="button" className="bz-nav-toggle" title={t(collapsed ? 'nav.expand' : 'nav.collapse')} aria-label={t(collapsed ? 'nav.expand' : 'nav.collapse')} onClick={() => onCollapse(!collapsed)}>
        {collapsed ? '»' : <>« {t('nav.collapse_short')}</>}</button>}
      {open && og && (
        <div ref={fly} className={`bz-nav-fly bz-nav-fly-${flyColumns(og)}`} style={{ top: open.top, left: open.left }} onMouseEnter={cancel} onMouseLeave={hoverOut}>
          {og.home && <NavLink href={og.home} onNavigate={onNavigate} className="bz-nav-item"><span>{og.homeLabel ?? t('nav.overview')}</span></NavLink>}
          {og.sections.map((s, i) => (
            <div key={s.label ?? i} className="bz-nav-sec">
              {s.label && <div className="bz-nav-head">{s.label}</div>}
              {s.items.map((m) => m.href
                ? <NavLink key={m.key} href={m.href} onNavigate={onNavigate} title={m.code ? `${m.label} (${m.code})` : m.label}
                    className={cx('bz-nav-item', act.item === m.key && act.group === og.key && 'bz-nav-active', isPinned?.(m.key) && 'bz-nav-pinned')}>
                    <span>{m.label}</span>{m.code && <small className="bz-nav-code">{m.code}</small>}
                    {onTogglePin && <button type="button" className="bz-nav-pin" title={t(isPinned?.(m.key) ? 'nav.unpin' : 'nav.pin')} aria-label={t(isPinned?.(m.key) ? 'nav.unpin' : 'nav.pin')} aria-pressed={!!isPinned?.(m.key)}
                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onTogglePin(m.key); }}>{isPinned?.(m.key) ? '◆' : '◇'}</button>}
                  </NavLink>
                : <span key={m.key} className="bz-nav-item bz-nav-soon" title={t('nav.soon_title')}><span>{m.label}</span><small>{t('nav.soon')}</small></span>)}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}

/** Ô tìm chức năng (Ctrl + K): gõ mã ("65", "ACC65") hoặc một phần tên ("thuế ra"); ↑ ↓ chọn, Enter mở, Esc xoá.
 *  `records` (tuỳ chọn): tìm thêm BẢN GHI qua `core.search.query` của lõi (khách, mặt hàng, số chứng từ…) — gộp theo nguồn dưới các màn.
 * @bizcity-role CTR UIX DAT
 */
// [2026-12-08 10:13 PM Johnny Chu - Chu Hoàng Anh] S003-20a — bảng lệnh Ctrl K tìm cả bản ghi (PHASE-005 · 80 §2): ≥ 2 ký tự, ngừng gõ 250 ms mới gọi, kết quả cũ (gõ tiếp) bị bỏ;
//   kết quả có đường ⇒ bấm / Enter mở; không đường ⇒ hiện mờ; không quyền đọc ⇒ chỉ tìm màn; lỗi ⇒ câu trong danh sách thả, ô vẫn tìm màn.
export interface RecordSearchOpts { call: (id: string, input: Record<string, unknown>) => Promise<any>; hrefOf?: HrefOf; limit?: number }
// [2026-12-08 11:57 PM Johnny Chu - Chu Hoàng Anh] S003-20c — `commands`: lệnh "Thêm …" (commandsFromScreens) tìm cùng ô, hiện dưới màn, trước bản ghi
/**
 * Function search box (Ctrl+K) that matches menu screens by code or accent-insensitive name, plus optional commands and record search, with arrow-key navigation.
 * @bizcity-role UIX
 */
export function MenuSearch({ groups, onNavigate, hotkey = true, records, commands }: Nav & { groups: NavGroup[]; hotkey?: boolean; records?: RecordSearchOpts; commands?: NavCommand[] }) {
  const { t } = useT();
  const [text, setText] = useState('');
  const [focus, setFocus] = useState(false);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const menuHits = useMemo(() => searchMenu(groups, text), [groups, text]);
  const cmdHits = useMemo(() => (commands ? searchCommands(commands, text) : []), [commands, text]);
  const [rec, setRec] = useState<RecordState>({ kind: 'idle' });
  const seq = useRef(0);
  useEffect(() => {
    if (!records) return undefined;
    const q = text.trim();
    const my = ++seq.current;
    if (!wantsRecords(q)) { setRec({ kind: 'idle' }); return undefined; }
    setRec({ kind: 'loading' });
    const h = window.setTimeout(() => {
      void runRecordSearch(records.call, q, t, records.hrefOf, records.limit).then((r) => { if (seq.current === my) setRec(r); });
    }, RECORD_DEBOUNCE_MS);
    return () => window.clearTimeout(h);
  }, [text, records?.call]); // eslint-disable-line react-hooks/exhaustive-deps
  const recGroups = rec.kind === 'done' ? rec.groups : [];
  const order = navOrder([...menuHits.map((x) => x.href), ...cmdHits.map((c) => c.href)], recGroups);
  const hits = order;
  useEffect(() => {
    if (!hotkey) return;
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); input.current?.select(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [hotkey]);
  const go = (href: string) => { onNavigate(href); setText(''); input.current?.blur(); };
  return (
    <label className="bz-msearch" title={t(records ? 'nav.search_all_title' : 'nav.search_title')}>
      <span aria-hidden="true">⌕</span>
      {/* trình duyệt hay tự điền tên đăng nhập vào ô đầu trang ⇒ tắt tự điền; chỉ mở danh sách khi người dùng đang đứng trong ô */}
      <input ref={input} value={text} placeholder={t(records ? 'nav.search_all' : 'nav.search')} aria-label={t(records ? 'nav.search_all_title' : 'nav.search_title')} type="search" name="bz-menu-search"
        autoComplete="off" autoCorrect="off" spellCheck={false} data-lpignore="true" data-form-type="other" role="combobox" aria-expanded={focus && !!text.trim()}
        onChange={(e) => { setText(e.target.value); setIndex(0); }} onFocus={() => setFocus(true)} onBlur={() => window.setTimeout(() => setFocus(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, hits.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
          else if (e.key === 'Enter' && hits[index]) { e.preventDefault(); go(hits[index]!); }
          else if (e.key === 'Escape') setText('');
        }} />
      {focus && text.trim() && <MenuSearchDrop menu={menuHits} commands={cmdHits} rec={records ? rec : { kind: 'idle' }} index={index} onGo={go} onHover={setIndex} />}
    </label>
  );
}

/**
 * Danh sách thả của ô tìm (tách ra để vẽ ở máy chủ / test): màn của menu, rồi từng nhóm bản ghi; `index` đánh theo `navOrder` (chỉ mục có đường).
 * @bizcity-role UIX
 */
// [2026-12-08 10:13 PM Johnny Chu - Chu Hoàng Anh] S003-20a — nhóm bản ghi có tiêu đề nguồn, dòng phụ, "còn nữa"; đang tìm / lỗi là một dòng chữ, không chặn phần màn
export function MenuSearchDrop({ menu, commands = [], rec, index, onGo, onHover }: { menu: FoundItem[]; commands?: NavCommand[]; rec: RecordState; index: number; onGo: (href: string) => void; onHover: (i: number) => void }) {
  const { t } = useT();
  const groups = rec.kind === 'done' ? rec.groups : [];
  const noRecords = rec.kind === 'idle' || (rec.kind === 'done' && groups.length === 0);
  let n = menu.length + commands.length;
  return (
    <div className="bz-msearch-drop" role="listbox">
      {menu.length === 0 && commands.length === 0 && noRecords && <div className="bz-msearch-none">{t(rec.kind === 'done' ? 'nav.search_none_all' : 'nav.search_none')}</div>}
      {menu.length > 0 && (groups.length > 0 || commands.length > 0) && <div className="bz-msearch-head">{t('nav.search_screens')}</div>}
      {menu.map((x, i) => (
        <button key={x.href} type="button" role="option" aria-selected={i === index} className={cx(i === index && 'bz-msearch-active')}
          onMouseDown={(e) => { e.preventDefault(); onGo(x.href); }} onMouseEnter={() => onHover(i)}>
          <span className="bz-msearch-code">{x.code}</span><span>{x.label}</span><span className="bz-msearch-group">{x.groupLabel}</span>
        </button>
      ))}
      {/* [2026-12-08 11:57 PM Johnny Chu - Chu Hoàng Anh] S003-20c — nhóm "Thao tác": dấu ＋, nhãn action, tên màn */}
      {commands.length > 0 && <div className="bz-msearch-cmd">
        <div className="bz-msearch-head">{t('nav.search_commands')}</div>
        {commands.map((c, j) => {
          const i = menu.length + j;
          return <button key={c.key} type="button" role="option" aria-selected={i === index} className={cx(i === index && 'bz-msearch-active')} data-cmd={c.key}
            onMouseDown={(e) => { e.preventDefault(); onGo(c.href); }} onMouseEnter={() => onHover(i)}>
            <span className="bz-msearch-code" aria-hidden="true">＋</span><span>{c.label}</span><span className="bz-msearch-group">{c.hint ?? ''}</span>
          </button>;
        })}
      </div>}
      {rec.kind === 'loading' && <div className="bz-msearch-note" role="status">{t('nav.records_loading')}</div>}
      {rec.kind === 'error' && <div className="bz-msearch-note bz-msearch-err" role="alert">{rec.text}</div>}
      {groups.map((g) => (
        <div key={g.source} className="bz-msearch-rec" data-source={g.source}>
          <div className="bz-msearch-head">{g.label}</div>
          {g.hits.map((x) => {
            if (!x.href) return <div key={x.key} className="bz-msearch-off" title={t('nav.records_no_link')}><span>{x.title}</span>{x.subtitle && <span className="bz-msearch-group">{x.subtitle}</span>}</div>;
            const i = n++;
            const href = x.href;
            return <button key={x.key} type="button" role="option" aria-selected={i === index} className={cx(i === index && 'bz-msearch-active')}
              onMouseDown={(e) => { e.preventDefault(); onGo(href); }} onMouseEnter={() => onHover(i)}>
              <span className="bz-msearch-title">{x.title}</span><span className="bz-msearch-group">{x.subtitle ?? ''}</span>
            </button>;
          })}
          {g.more && <div className="bz-msearch-note">{t('nav.records_more')}</div>}
        </div>
      ))}
    </div>
  );
}

/**
 * Menu trên điện thoại / máy tính bảng dọc: khung trượt từ bên trái, cùng bộ nhóm với menu trái; bấm mục thì mở màn và đóng khung.
 * @bizcity-role UIX
 */
export function MobileNav({ groups, current, onNavigate, onClose, extra, preferGroup }: Nav & { groups: NavGroup[]; current: string; onClose: () => void; extra?: ReactNode; preferGroup?: string }) {
  const { t } = useT();
  const act = activeOf(groups, current, preferGroup);
  const [open, setOpen] = useState<string | null>(act.group ?? null);
  const go = (href: string) => { onNavigate(href); onClose(); };
  return (
    <>
      <div className="bz-mnav-mask" onClick={onClose} />
      <nav className="bz-mnav" aria-label={t('nav.menu')}>
        <div className="bz-mnav-head"><b>{t('nav.menu')}</b><button type="button" className="bz-btn bz-btn-sm bz-btn-ghost" onClick={onClose} aria-label={t('nav.close')}>✕</button></div>
        <div className="bz-mnav-body">
          {groups.map((g) => (
            <div key={g.key} className="bz-mnav-group">
              <button type="button" className={cx('bz-mnav-group-head', act.group === g.key && 'bz-nav-active')} aria-expanded={open === g.key} onClick={() => setOpen((x) => (x === g.key ? null : g.key))}>
                <span aria-hidden="true">{open === g.key ? '▾' : '▸'}</span>{g.icon ? <span className="bz-nav-ico" aria-hidden="true">{g.icon}</span> : null}<span>{g.label}</span>
              </button>
              {open === g.key && <>
                {g.home && <a href={g.home} className={cx('bz-mnav-item', matchScore(g.home, current) > 0 && act.item === undefined && 'bz-nav-active')} onClick={(e) => { if (isPlainClick(e)) { e.preventDefault(); go(g.home!); } }}>{g.homeLabel ?? t('nav.overview')}</a>}
                {g.sections.map((s, i) => <div key={s.label ?? i}>
                  {s.label && <div className="bz-mnav-section">{s.label}</div>}
                  {s.items.map((m) => m.href
                    ? <a key={m.key} href={m.href} className={cx('bz-mnav-item', act.group === g.key && act.item === m.key && 'bz-nav-active')} onClick={(e) => { if (isPlainClick(e)) { e.preventDefault(); go(m.href!); } }}>
                        <span>{m.label}</span>{m.code && <small className="bz-nav-code">{m.code}</small>}</a>
                    : <div key={m.key} className="bz-mnav-item bz-nav-soon"><span>{m.label}</span><small>{t('nav.soon')}</small></div>)}
                </div>)}
              </>}
            </div>
          ))}
          {extra}
        </div>
      </nav>
    </>
  );
}

/**
 * Khung app: thanh đầu (header) · menu trái (nav) · nội dung · chân. Màn hẹp: menu trái ẩn, nút ☰ ở thanh đầu mở MobileNav (app truyền `mobileNav`).
 * @bizcity-role UIX
 */
export function AppFrame({ header, nav, children, footer, mobileNav, onMenu }: { header?: ReactNode; nav?: ReactNode; children?: ReactNode; footer?: ReactNode; mobileNav?: ReactNode; onMenu?: () => void }) {
  const { t } = useT();
  return (
    <div className="bz-app">
      <header className="bz-app-head">{onMenu && <button type="button" className="bz-btn bz-btn-ghost bz-app-burger" aria-label={t('nav.open_menu')} onClick={onMenu}>☰</button>}{header}</header>
      <div className="bz-app-body">{nav}<main className="bz-app-main">{children}</main></div>
      {footer}
      {mobileNav}
    </div>
  );
}

/**
 * Ctrl + B thu gọn / mở menu trái (dùng cùng SideNav.onCollapse).
 * @bizcity-role UIX
 */
export function useCollapseHotkey(collapsed: boolean, onCollapse: (v: boolean) => void) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); onCollapse(!collapsed); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [collapsed, onCollapse]);
}

// [2026-12-08 01:11 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6a — CSS chỉ token, lớp `bz-nav*` / `bz-mnav*` / `bz-msearch*` / `bz-app*` riêng (L-99)
/**
 * CSS string for the nav kit: app frame, header, side navigation, flyout lists, mobile drawer and menu search.
 * @bizcity-role UIX
 */
export const NAV_KIT_CSS = `
.bz-app{display:grid;grid-template-rows:auto 1fr auto;min-height:100vh;background:var(--background);color:var(--foreground)}
.bz-app-head{display:flex;align-items:center;gap:var(--space-3);padding:var(--space-2) var(--space-4);background:var(--card);border-bottom:1px solid var(--border);position:sticky;top:0;z-index:40}
.bz-app-burger{display:none}
.bz-app-body{display:flex;min-height:0}
.bz-app-main{flex:1;min-width:0;padding:var(--space-4)}
.bz-nav{position:sticky;top:0;align-self:flex-start;display:flex;flex-direction:column;width:224px;max-height:100vh;background:var(--card);border-right:1px solid var(--border)}
.bz-nav-grip{position:absolute;top:0;right:-3px;width:6px;height:100%;cursor:col-resize;z-index:2}
.bz-nav-grip:hover,.bz-nav-grip:focus-visible{background:var(--primary);opacity:.4;outline:none}
.bz-nav-collapsed{width:56px}
.bz-nav-body{flex:1;overflow:auto;padding:var(--space-2);display:flex;flex-direction:column;gap:2px}
.bz-nav-row{display:flex;align-items:center;min-height:var(--control);border-radius:var(--radius-sm)}
.bz-nav-link{display:flex;align-items:center;gap:var(--space-2);flex:1;min-width:0;align-self:stretch;padding:0 var(--space-2);border:0;background:none;color:inherit;font:inherit;text-align:left;text-decoration:none;cursor:pointer}
.bz-nav-row:hover,.bz-nav-open{background:var(--accent)}
.bz-nav-active{background:var(--primary-soft);color:var(--primary);font-weight:600}
.bz-nav-ico{display:inline-flex;width:18px;justify-content:center;flex:none}
.bz-nav-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bz-nav-arrow{padding:0 var(--space-1);border:0;background:none;color:var(--muted-foreground);font:inherit;cursor:pointer}
.bz-nav-collapsed .bz-nav-label,.bz-nav-collapsed .bz-nav-arrow{display:none}
.bz-nav-toggle{margin:var(--space-2);height:var(--control-sm);border:1px solid var(--border);border-radius:var(--radius-sm);background:none;color:var(--muted-foreground);font:inherit;font-size:var(--fs-sm);cursor:pointer}
.bz-nav-fly{position:fixed;z-index:65;display:grid;gap:var(--space-1) var(--space-4);min-width:240px;overflow-y:auto;padding:var(--space-2);background:var(--popover);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow)}
.bz-nav-fly-2{grid-template-columns:repeat(2,minmax(220px,1fr))}.bz-nav-fly-3{grid-template-columns:repeat(3,minmax(220px,1fr))}
.bz-nav-sec{display:flex;flex-direction:column}
.bz-nav-head{padding:var(--space-1) var(--space-2);font-size:var(--fs-xs);font-weight:600;color:var(--muted-foreground);text-transform:uppercase}
.bz-nav-item{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-1) var(--space-2);border-radius:var(--radius-sm);color:var(--foreground);text-decoration:none;font-size:var(--fs-sm)}
.bz-nav-item>span{flex:1;min-width:0}
a.bz-nav-item:hover{background:var(--accent)}
.bz-nav-code{color:var(--subtle-foreground);font-family:var(--font-mono);font-size:var(--fs-xs)}
.bz-nav-pin{padding:0;border:0;background:none;color:var(--muted-foreground);cursor:pointer;opacity:0}
.bz-nav-item:hover .bz-nav-pin,.bz-nav-pinned .bz-nav-pin{opacity:1}
.bz-nav-soon{color:var(--subtle-foreground);cursor:default}
.bz-msearch{position:relative;display:inline-flex;align-items:center;gap:var(--space-1);padding:0 var(--space-2);height:var(--control-sm);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--muted-foreground)}
.bz-msearch input{border:0;outline:0;background:none;color:var(--foreground);font:inherit;width:220px}
.bz-msearch-drop{position:absolute;top:calc(100% + 4px);left:0;z-index:66;min-width:360px;padding:var(--space-1);background:var(--popover);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow)}
.bz-msearch-drop button{display:grid;grid-template-columns:72px 1fr auto;gap:var(--space-2);width:100%;padding:var(--space-1) var(--space-2);border:0;border-radius:var(--radius-sm);background:none;color:var(--foreground);font:inherit;text-align:left;cursor:pointer}
.bz-msearch-active{background:var(--selected)}
.bz-msearch-code{font-family:var(--font-mono);color:var(--muted-foreground)}
.bz-msearch-group{color:var(--subtle-foreground);font-size:var(--fs-xs)}
.bz-msearch-none{padding:var(--space-2);color:var(--muted-foreground)}
/* [2026-12-08 10:13 PM Johnny Chu - Chu Hoàng Anh] S003-20a — nhóm bản ghi: tiêu đề nguồn, dòng hai cột, dòng không mở được (mờ), câu đang tìm / lỗi / còn nữa */
.bz-msearch-drop{max-height:70vh;overflow:auto}
.bz-msearch-head{padding:var(--space-1) var(--space-2) 0;color:var(--subtle-foreground);font-size:var(--fs-xs);font-weight:600;text-transform:uppercase}
.bz-msearch-rec button{grid-template-columns:1fr auto}
.bz-msearch-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bz-msearch-off{display:grid;grid-template-columns:1fr auto;gap:var(--space-2);padding:var(--space-1) var(--space-2);color:var(--muted-foreground);cursor:default}
.bz-msearch-note{padding:var(--space-1) var(--space-2);color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-msearch-err{color:var(--destructive)}
.bz-mnav-mask{position:fixed;inset:0;z-index:68;background:var(--overlay)}
.bz-mnav{position:fixed;top:0;left:0;bottom:0;z-index:69;display:flex;flex-direction:column;width:min(320px,86vw);background:var(--card);box-shadow:var(--shadow)}
.bz-mnav-head{display:flex;align-items:center;justify-content:space-between;padding:var(--space-3);border-bottom:1px solid var(--border)}
.bz-mnav-body{flex:1;overflow:auto;padding:var(--space-2)}
.bz-mnav-group-head{display:flex;align-items:center;gap:var(--space-2);width:100%;min-height:var(--control);padding:0 var(--space-2);border:0;background:none;color:var(--foreground);font:inherit;font-weight:600;text-align:left;cursor:pointer}
.bz-mnav-item{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-2) var(--space-2) var(--space-2) var(--space-6);color:var(--foreground);text-decoration:none}
.bz-mnav-section{padding:var(--space-1) var(--space-2) 0 var(--space-6);font-size:var(--fs-xs);color:var(--muted-foreground)}
@media (max-width:900px){.bz-app-body>.bz-nav{display:none}.bz-app-burger{display:inline-flex}.bz-msearch input{width:120px}}
@media print{.bz-app-head,.bz-nav,.bz-mnav,.bz-mnav-mask{display:none}.bz-app-main{padding:0}}
`;
/**
 * CSS của nav-kit: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function NavKitStyles() { return styleEl('nav-kit', NAV_KIT_CSS); }
