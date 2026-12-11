// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 05:47 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — thanh + bảng Bàn soi theo mockup ban-soi.html #i1…#i5 (Q-I5-1…4 chấp nhận theo đề xuất)
/**
 * Thanh Bàn soi gắn ở chân app (ngay trên chân trang Open Silk). App gắn MỘT lần:
 *
 *   import { InspectorBar } from '@bizcity/web-shell/inspector-bar';
 *   import { InspectorStyles } from '@bizcity/web-shell/inspector-css';
 *   <InspectorStyles /><InspectorBar call={call} />
 *
 * Luật:
 *   - chỉ đọc qua `call` của app: core.inspect.traces / trace / links / caches (quyền devtools:read); không fetch riêng;
 *   - Bàn soi tắt (INSPECTOR rỗng / off ⇒ `enabled:false` hoặc NOT_READY) ⇒ KHÔNG vẽ gì;
 *   - bốn trạng thái (R-UX-5): đang tải · rỗng · lỗi (mã · câu · cách sửa · mục trợ giúp) · không quyền;
 *   - thanh hiện mặc định, thu gọn được, nhớ lựa chọn trong máy (Q-I5-2); Esc đóng bảng, Ctrl+` mở / đóng;
 *   - điện thoại: bảng thành sheet đáy, bảng biểu thành thẻ (Q-I5-4, CSS của inspector-css);
 *   - không hiện giá trị khách: lõi đã chuẩn hoá câu SQL, đệm chỉ có số đếm.
 * Khe: gọi `registerInspectorBar()` để thanh cắm vào khe công khai `shell:footer:before` (S007-V-6, slots.tsx); app chỉ đặt `<Slot name="shell:footer:before" ctx={{ call }} />`.
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { slots, type SlotRegistry } from './slots.js';
import {
  barItems, COLLAPSE_KEY, dupInfo, errorSpans, errorView, fmtMs, httpStatus, panelState, shortTrace, spanTree, sqlRows, stepTrace, tabBadges, TABS,
  type InspectorError, type LinksLike, type TabKey, type TraceDetailLike, type TraceSummaryLike,
  SOI_EVENT, readSoi, soiHref, autoTab,
} from './inspector-model.js';
// [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — thanh tự mang CSS (chân trang chung gắn sẵn, app không phải nhớ InspectorStyles)
import { INSPECTOR_CSS } from './inspector-css.js';
import { styleEl } from './style-el.js';

// [2026-11-30 06:14 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — ô Môi trường (#i1) từ core.inspect.traces.env
/**
 * Runtime environment summary shown by the inspector: Open Silk version, app, module versions, last migration and tenant.
 * @bizcity-role CTR DEV
 */
export interface EnvLike { openSilk: string; app: string | null; modules: { key: string; version: string }[]; lastMigration: string | null; tenant: string }
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- phong bì action của app
const unwrap = (r: Any) => (r && typeof r === 'object' && 'data' in r ? r.data : r);
const errOf = (e: Any): InspectorError => ({ code: e?.code ?? e?.error?.code, message: e?.message ?? e?.error?.message, requestId: e?.requestId ?? e?.error?.requestId });

/**
 * Trạng thái đã nạp — truyền `initial` để vẽ sẵn (render máy chủ, ảnh chụp, test).
 * @bizcity-role CTR DEV
 */
export interface InspectorInitial {
  traces?: TraceSummaryLike[];
  enabled?: boolean;
  mode?: string;
  env?: EnvLike;
  error?: InspectorError;
  detail?: TraceDetailLike;
  links?: LinksLike;
  caches?: Any[];
  open?: boolean;
  tab?: TabKey;
  collapsed?: boolean;
}

// [2026-11-30 06:50 PM Johnny Chu - Chu Hoàng Anh] S007-V-6 / S006-I5-2 — thanh Bàn soi cắm vào khe công khai shell:footer:before (app không tự đặt thanh nữa)
/**
 * Đăng ký thanh Bàn soi vào khe `shell:footer:before`. App đặt `<Slot name="shell:footer:before" ctx={{ call }} />` ngay trên chân trang.
 * @bizcity-role DEV UIX
 */
export function registerInspectorBar(reg: SlotRegistry = slots): void {
  reg.register({ id: 'core.inspector-bar', slot: 'shell:footer:before', priority: 0, render: ({ call }) => (call ? <InspectorBar call={call} /> : null) });
}

// [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — mở Bàn soi ở đúng một lượt từ ngoài (nút "trace lỗi", khay mã tra cứu…)
/**
 * Mở Bàn soi ở lượt `traceId`, thẻ `tab` (bỏ trống: Lỗi nếu lượt có lỗi, không thì Tổng quan).
 * Vị trí đi vào URL (`?soi=…&soi_the=…`, R-ROUTE: mở một chỗ = đẩy lịch sử) ⇒ F5 vẫn ở đúng lượt; Back đóng bảng.
 * Bàn soi tắt / người dùng không có devtools:read ⇒ không có thanh, lời gọi không làm gì thấy được.
 * @bizcity-role DEV UIX
 */
export function openInspector(traceId: string, tab?: TabKey): void {
  const loc = globalThis.location, hist = globalThis.history;
  if (!loc || !hist) return;
  hist.pushState(hist.state, '', soiHref(loc.href, traceId, tab));
  globalThis.dispatchEvent?.(new Event(SOI_EVENT));
}

/**
 * Đường dẫn (tương đối) mở Bàn soi ở lượt `traceId` trên trang hiện tại — cho thẻ `<a href>`, menu, thư báo lỗi.
 * @bizcity-role DEV UIX
 */
export function inspectorHref(traceId: string, tab?: TabKey): string {
  return soiHref(globalThis.location?.href ?? '/', traceId, tab);
}

/** Một trang chỉ một thanh: chân trang chung gắn sẵn, app cũ còn cắm vào khe ⇒ thanh gắn trước giữ quyền vẽ. */
let owner: symbol | null = null;

const readCollapsed = (): boolean => { try { return globalThis.localStorage?.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };
const saveCollapsed = (v: boolean): void => { try { globalThis.localStorage?.setItem(COLLAPSE_KEY, v ? '1' : '0'); } catch { /* kho bị chặn: chỉ nhớ trong trang */ } };

/**
 * `auto` (chân trang chung đặt): lỗi khi đọc danh sách (chưa gắn `core.inspect.*`, không quyền…) ⇒ ẩn hẳn thay vì hiện khung lỗi —
 * người dùng thường không thấy gì; app chủ động gắn thanh (không `auto`) thì vẫn thấy bốn trạng thái.
 * @bizcity-role UIX DEV TRS
 */
export function InspectorBar({ call, initial, limit = 20, auto = false }: { call: Call; initial?: InspectorInitial; limit?: number; auto?: boolean }): ReactElement | null {
  const [traces, setTraces] = useState<TraceSummaryLike[] | undefined>(initial?.traces);
  const [enabled, setEnabled] = useState<boolean>(initial?.enabled ?? true);
  const [mode, setMode] = useState<string | undefined>(initial?.mode);
  const [env, setEnv] = useState<EnvLike | undefined>(initial?.env);
  const [error, setError] = useState<InspectorError | undefined>(initial?.error);
  const [current, setCurrent] = useState<string | undefined>(initial?.detail?.traceId ?? initial?.traces?.[0]?.traceId);
  const [detail, setDetail] = useState<TraceDetailLike | undefined>(initial?.detail);
  const [detailErr, setDetailErr] = useState<InspectorError | undefined>();
  const [links, setLinks] = useState<LinksLike | undefined>(initial?.links);
  const [caches, setCaches] = useState<Any[] | undefined>(initial?.caches);
  const [open, setOpen] = useState<boolean>(initial?.open ?? false);
  const [tab, setTab] = useState<TabKey>(initial?.tab ?? 'overview');
  const [collapsed, setCollapsed] = useState<boolean>(initial?.collapsed ?? false);
  const [onlyDup, setOnlyDup] = useState(false);
  // [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — giữ quyền vẽ (một thanh / trang) · lượt ghim từ URL · thẻ chờ chọn theo lượt
  const [me] = useState(() => Symbol('bz-ins'));
  const [isOwner, setIsOwner] = useState(false);
  const pinned = useRef<string | undefined>(undefined);
  const [wantAutoTab, setWantAutoTab] = useState(false);
  const wasOpen = useRef(false);

  const load = useCallback(() => {
    setError(undefined); setTraces(undefined);
    call('core.inspect.traces', { limit }).then((r) => {
      const d = unwrap(r) ?? {};
      setEnabled(d.enabled !== false); setMode(d.mode); setEnv(d.env);
      const ts: TraceSummaryLike[] = Array.isArray(d.traces) ? d.traces : [];
      setTraces(ts); setCurrent((c) => (c && (c === pinned.current || ts.some((t) => t.traceId === c)) ? c : ts[0]?.traceId));
    }).catch((e) => setError(errOf(e)));
  }, [call, limit]);

  useEffect(() => { if (!initial) { setCollapsed(readCollapsed()); load(); } }, [initial, load]);
  // [2026-12-02 02:22 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — mở bảng ⇒ đọc lại danh sách (lần đọc lúc tải trang chạy song song với lời gọi đầu của app nên thường rỗng; trình duyệt thật báo "chưa có lượt" dù máy chủ đã có 8)
  const [opened, setOpened] = useState(0);
  useEffect(() => { if (open && !initial) setOpened((n) => n + 1); }, [open, initial]);
  useEffect(() => { if (opened > 0) load(); }, [opened, load]);

  // một lượt: chi tiết (thanh cần action gốc); sự kiện + đệm chỉ đọc khi bảng mở
  useEffect(() => {
    if (initial || !current) return;
    let live = true;
    setDetail(undefined); setDetailErr(undefined); setLinks(undefined);
    call('core.inspect.trace', { traceId: current }).then((r) => { if (live) setDetail(unwrap(r)); }).catch((e) => { if (live) setDetailErr(errOf(e)); });
    return () => { live = false; };
  }, [call, current, initial]);
  useEffect(() => {
    if (initial || !open || !current || links) return;
    call('core.inspect.links', { traceId: current }).then((r) => setLinks(unwrap(r))).catch(() => setLinks({ events: [], audit: [] }));
  }, [call, current, open, links, initial]);
  useEffect(() => {
    if (initial || !open || tab !== 'cache' || caches) return;
    call('core.inspect.caches', {}).then((r) => setCaches(unwrap(r)?.caches ?? [])).catch(() => setCaches([]));
  }, [call, open, tab, caches, initial]);

  // Esc đóng · Ctrl+` mở / đóng
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      else if (e.ctrlKey && (e.key === '`' || e.code === 'Backquote')) { e.preventDefault(); setOpen((o) => !o); }
    };
    globalThis.addEventListener?.('keydown', on);
    return () => globalThis.removeEventListener?.('keydown', on);
  }, []);

  // [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 — giữ quyền vẽ; đọc ?soi= lúc mở trang, khi Back / Forward và khi openInspector() gọi
  useEffect(() => {
    if (initial) return;
    if (!owner) { owner = me; setIsOwner(true); }
    return () => { if (owner === me) owner = null; };
  }, [initial, me]);
  const readUrl = useCallback(() => {
    const s = readSoi(globalThis.location?.search ?? '');
    if (!s.traceId) { if (pinned.current) { pinned.current = undefined; setOpen(false); } return; }
    pinned.current = s.traceId;
    setCurrent(s.traceId); setCollapsed(false); setOpen(true);
    if (s.tab) { setTab(s.tab); setWantAutoTab(false); } else setWantAutoTab(true);
  }, []);
  useEffect(() => {
    if (initial || !isOwner) return;
    readUrl();
    const on = () => readUrl();
    globalThis.addEventListener?.('popstate', on);
    globalThis.addEventListener?.(SOI_EVENT, on);
    return () => { globalThis.removeEventListener?.('popstate', on); globalThis.removeEventListener?.(SOI_EVENT, on); };
  }, [initial, isOwner, readUrl]);
  useEffect(() => { if (wantAutoTab && detail) { setTab(autoTab(detail)); setWantAutoTab(false); } }, [wantAutoTab, detail]);
  // URL theo bảng: đổi lượt khi đang soi ⇒ thay tham số (không đẩy lịch sử); đóng bảng ⇒ gỡ tham số
  useEffect(() => {
    if (initial || !isOwner) return;
    const loc = globalThis.location, hist = globalThis.history;
    if (!loc || !hist) return;
    const inUrl = readSoi(loc.search).traceId;
    if (open && current && inUrl && inUrl !== current) { pinned.current = current; hist.replaceState(hist.state, '', soiHref(loc.href, current, tab)); }
    else if (wasOpen.current && !open && inUrl) { pinned.current = undefined; hist.replaceState(hist.state, '', soiHref(loc.href)); }
    wasOpen.current = open;
  }, [open, current, tab, initial, isOwner]);

  const state = panelState({ loading: !traces && !error, error, traces });
  if (!initial && !isOwner) return null;
  if (auto && error) return null;
  if (!enabled || state === 'off') return null;

  const toggleCollapsed = () => { const v = !collapsed; setCollapsed(v); saveCollapsed(v); if (v) setOpen(false); };
  const ids = (traces ?? []).map((t) => t.traceId);
  const summary = detail ?? (traces ?? []).find((t) => t.traceId === current);

  return (
    <div className={`bz-ins${collapsed ? ' bz-ins-collapsed' : ''}`} role="region" aria-label="Bàn soi">
      {!initial ? styleEl('inspector', INSPECTOR_CSS) : null}
      {open && !collapsed ? (
        <div className="bz-ins-panel" role="dialog" aria-label="Bàn soi — chi tiết lượt">
          <div className="bz-ins-grab" aria-hidden="true" />
          <Tabs tab={tab} setTab={setTab} detail={detail} links={links} disabled={state !== 'ready'} onClose={() => setOpen(false)} />
          <div className="bz-ins-body">
            {state !== 'ready' ? <PanelState state={state} error={error} onReload={load} />
              : detailErr ? <ErrorBox e={detailErr} onReload={() => setCurrent(ids[0])} action="Mở lượt mới nhất" />
              : !detail ? <PanelState state="loading" onReload={load} />
              : <TabBody tab={tab} d={detail} links={links} caches={caches} env={env} onlyDup={onlyDup} setOnlyDup={setOnlyDup} />}
          </div>
        </div>
      ) : null}
      <Bar state={state} summary={summary} detail={detail} mode={mode} collapsed={collapsed} open={open} count={ids.length}
        onOpen={() => setOpen((o) => !o)} onCollapse={toggleCollapsed}
        onStep={(dir) => setCurrent((c) => stepTrace(ids, c, dir))} />
    </div>
  );
}

function Bar({ state, summary, detail, mode, collapsed, open, count, onOpen, onCollapse, onStep }: {
  state: string; summary?: TraceSummaryLike; detail?: TraceDetailLike; mode?: string; collapsed: boolean; open: boolean; count: number;
  onOpen: () => void; onCollapse: () => void; onStep: (dir: -1 | 1) => void;
}): ReactElement {
  const head = <button type="button" className={`bz-ins-it${open ? ' bz-on' : ''}`} onClick={onOpen} aria-expanded={open}>🔍 <b>Bàn soi</b></button>;
  const tail = <button type="button" className="bz-ins-it" onClick={onCollapse} aria-label={collapsed ? 'Mở rộng thanh' : 'Thu gọn thanh'}>{collapsed ? '▴' : '▾'}</button>;
  if (state !== 'ready' || !summary) {
    const text = state === 'loading' ? 'đang đọc lượt gần nhất…' : state === 'empty' ? 'chưa có lượt' : state === 'forbidden' ? 'không có quyền' : 'lỗi không đọc được';
    return <div className={`bz-ins-bar bz-ins-${state}`}>{head}<span className="bz-ins-lbl">{state === 'forbidden' ? '🔒 ' : ''}{text}</span><span className="bz-ins-sp" />{tail}</div>;
  }
  const items = barItems(detail ?? summary);
  // dạng gọn (#i5): khi thu gọn, và trên điện thoại (CSS ẩn dạng đủ `bz-ins-f`, hiện dạng gọn `bz-ins-c`)
  const dup = dupInfo(detail ?? summary).groups;
  const compact = (cls: string) => (
    <>
      <span className={`bz-ins-it ${cls}`}><b>{fmtMs(summary.durationMs)}</b></span>
      <span className={`bz-ins-it ${cls}`}><b>{summary.sqlCount ?? 0}</b> <span className="bz-ins-lbl">SQL</span></span>
      {dup ? <span className={`bz-ins-it bz-warn ${cls}`}><b>⚠ {dup}</b></span> : null}
      <span className={`bz-ins-it${summary.errors ? ' bz-bad' : ''} ${cls}`}><b>{summary.errors ?? 0}</b> <span className="bz-ins-lbl">lỗi</span></span>
    </>
  );
  if (collapsed) return <div className="bz-ins-bar">{head}{compact('bz-ins-k')}<span className="bz-ins-sp" />{tail}</div>;
  const status = detail ? httpStatus(detail) : undefined;
  return (
    <div className="bz-ins-bar">
      {head}
      {compact('bz-ins-c')}
      {items.map((it) => (
        <span key={it.key} className={`bz-ins-it bz-ins-f${it.tone ? ` bz-${it.tone}` : ''}`}>
          <span className="bz-ins-lbl">{it.label}</span> <b className={it.mono ? 'bz-mono' : undefined}>{it.value}</b>
          {it.key === 'root' && status ? <span className={`bz-ins-st ${status >= 500 ? 'bz-bad' : status >= 400 ? 'bz-warn' : 'bz-ok'}`}>{status}</span> : null}
        </span>
      ))}
      <span className="bz-ins-sp" />
      <span className="bz-ins-it bz-ins-f"><span className="bz-ins-lbl">trace</span> <span className="bz-mono bz-ins-tid" title={summary.traceId}>{shortTrace(summary.traceId)}</span></span>
      <span className="bz-ins-it bz-ins-f">
        <button type="button" className="bz-ins-nav" onClick={() => onStep(-1)} aria-label="Lượt cũ hơn">◀</button>
        <button type="button" className="bz-ins-nav" onClick={() => onStep(1)} aria-label="Lượt mới hơn">▶</button>
        <span className="bz-ins-lbl">{count} lượt gần nhất</span>
      </span>
      {mode ? <span className="bz-ins-mode">INSPECTOR={mode}</span> : null}
      {tail}
    </div>
  );
}

function Tabs({ tab, setTab, detail, links, disabled, onClose }: { tab: TabKey; setTab: (t: TabKey) => void; detail?: TraceDetailLike; links?: LinksLike; disabled: boolean; onClose: () => void }): ReactElement {
  const badges = detail ? tabBadges(detail, links) : undefined;
  return (
    <div className="bz-ins-tabs" role="tablist">
      {TABS.map((t) => {
        const b = badges?.[t.key];
        return (
          <button type="button" role="tab" key={t.key} aria-selected={tab === t.key} className={tab === t.key ? 'bz-on' : undefined} disabled={disabled && t.key !== 'overview'} onClick={() => setTab(t.key)}>
            {t.label}{b ? <em className={b.tone ? `bz-${b.tone}` : undefined}>{b.text}</em> : null}
          </button>
        );
      })}
      <span className="bz-ins-sp" />
      <span className="bz-ins-note">Esc đóng · Ctrl ` mở / đóng · chỉ đọc · không lưu ra đĩa</span>
      <button type="button" className="bz-ins-x" onClick={onClose} aria-label="Đóng bảng">✕</button>
    </div>
  );
}

function PanelState({ state, error, onReload }: { state: string; error?: InspectorError; onReload: () => void }): ReactElement {
  if (state === 'loading') return <div className="bz-ins-center" role="status" aria-busy="true"><span className="bz-skeleton" /><span className="bz-ins-note">Đang đọc core.inspect.trace…</span></div>;
  if (state === 'empty') {
    return (
      <div className="bz-ins-center">
        <h4>Chưa có lượt nào trong bộ đệm</h4>
        <p>Bàn soi chỉ giữ lượt trong bộ nhớ tiến trình (mất khi khởi động lại). Bấm một nút trong app rồi quay lại đây.</p>
        <button type="button" className="bz-btn" onClick={onReload}>⟳ Đọc lại</button>
      </div>
    );
  }
  return <ErrorBox e={error} onReload={onReload} action="⟳ Đọc lại" />;
}

function ErrorBox({ e, onReload, action }: { e?: InspectorError; onReload: () => void; action: string }): ReactElement {
  const v = errorView(e);
  return (
    <div className="bz-ins-center" role="alert">
      <div className={`bz-ins-err${v.state === 'forbidden' ? ' bz-ins-forbidden' : ''}`}>
        <b>{v.title}</b>
        <span>{v.message}</span>
        <span>Cách sửa: {v.hint}</span>
        <code className="bz-code">code={v.code} · help={v.help}</code>
      </div>
      {v.state === 'error' ? <button type="button" className="bz-btn bz-pri" onClick={onReload}>{action}</button> : null}
    </div>
  );
}

function TabBody({ tab, d, links, caches, env, onlyDup, setOnlyDup }: { tab: TabKey; d: TraceDetailLike; links?: LinksLike; caches?: Any[]; env?: EnvLike; onlyDup: boolean; setOnlyDup: (v: boolean) => void }): ReactElement {
  if (tab === 'overview') {
    const dup = dupInfo(d), reads = d.cacheReads ?? 0, errs = errorSpans(d).length;
    const first = sqlRows(d, true)[0];
    const kpi = (label: string, value: string, tone?: string) => <div className={`bz-ins-kpi${tone ? ` bz-${tone}` : ''}`}><small>{label}</small><div>{value}</div></div>;
    return (
      <>
        <div className="bz-ins-kpis">
          {kpi('Thời gian lượt', fmtMs(d.durationMs))}
          {kpi('SQL', `${d.sqlCount ?? 0} câu · ${fmtMs(d.sqlMs)}`)}
          {kpi('Câu lặp (N+1)', dup.groups ? (dup.maxCount ? `${dup.groups} nhóm ×${dup.maxCount}` : `${dup.groups} nhóm`) : '0', dup.groups ? 'warn' : undefined)}
          {kpi('Đệm', reads ? `${d.cacheHits ?? 0} / ${reads} trúng` : 'không đọc')}
          {kpi('Sự kiện ra hộp thư đi', links ? String(links.events?.length ?? 0) : '…')}
          {kpi('Lỗi', String(errs), errs ? 'bad' : undefined)}
        </div>
        <div className="bz-ins-two">
        <div className="bz-ins-box">
          <h4>Cây span — trace <span className="bz-mono">{shortTrace(d.traceId)}</span></h4>
          <ul className="bz-ins-tree">
            {spanTree(d.spans).map((r, i) => (
              <li key={i} style={{ paddingLeft: r.depth * 16 }} className={r.error ? 'bz-bad' : undefined}>
                <span className="bz-mono">{r.name}</span>{r.count > 1 ? <b> ×{r.count}</b> : null}<span className="bz-ins-note"> {fmtMs(r.ms)}</span>
              </li>
            ))}
          </ul>
        </div>
        {env ? (
          <div className="bz-ins-box">
            <h4>Môi trường</h4>
            <dl className="bz-ins-env">
              <dt>Lõi</dt><dd className="bz-mono">@bizcity/platform {env.openSilk}</dd>
              {env.app ? <><dt>App</dt><dd className="bz-mono">{env.app}</dd></> : null}
              <dt>Module</dt><dd className="bz-mono">{env.modules.length ? env.modules.map((m) => `${m.key} ${m.version}`).join(' · ') : '—'}</dd>
              <dt>Migration cuối</dt><dd className="bz-mono">{env.lastMigration ?? '—'}</dd>
              <dt>Đơn vị</dt><dd className="bz-mono">{env.tenant}</dd>
              <dt>Người gọi</dt><dd>quyền <code>devtools:read</code></dd>
            </dl>
          </div>
        ) : null}
        </div>
        {first ? <div className="bz-ins-hint">Câu lặp ×{first.count}{first.callers?.[0] ? <> ở <code>{first.callers[0].caller}</code></> : null} — gom thành một câu (vd <code>WHERE … = ANY(…)</code>). Mở thẻ SQL.</div> : null}
      </>
    );
  }
  if (tab === 'errors') {
    const errs = errorSpans(d), bad = (d.actions ?? []).filter((a) => a.outcome !== 'ok');
    if (!errs.length && !bad.length) return <div className="bz-ins-center"><h4>Lượt này không có lỗi</h4></div>;
    return (
      <table className="bz-ins-table">
        <thead><tr><th>Nơi</th><th>Kết quả</th><th>Mã</th><th className="bz-num">ms</th></tr></thead>
        <tbody>
          {bad.map((a) => <tr key={a.spanId} className={a.outcome === 'error' ? 'bz-bad' : 'bz-warn'}><td data-l="Nơi" className="bz-mono">action {a.action}</td><td data-l="Kết quả">{a.outcome === 'rejected' ? 'từ chối đúng luật' : a.outcome}</td><td data-l="Mã" className="bz-mono">{a.code ?? '—'}</td><td data-l="ms" className="bz-num">{fmtMs(a.durationMs)}</td></tr>)}
          {errs.filter((s) => !bad.some((a) => a.spanId === s.spanId)).map((s) => <tr key={s.spanId} className="bz-bad"><td data-l="Nơi" className="bz-mono">{s.name}</td><td data-l="Kết quả">lỗi</td><td data-l="Mã" className="bz-mono">{String(s.attributes?.['bizcity.error.code'] ?? '—')}</td><td data-l="ms" className="bz-num">{fmtMs(s.durationMs)}</td></tr>)}
        </tbody>
      </table>
    );
  }
  if (tab === 'sql') {
    const rows = sqlRows(d, onlyDup);
    return (
      <>
        <div className="bz-ins-row">
          <button type="button" className={`bz-chip${onlyDup ? ' bz-on' : ''}`} aria-pressed={onlyDup} onClick={() => setOnlyDup(!onlyDup)}>Chỉ câu trùng</button>
          <span className="bz-ins-note">Câu đã chuẩn hoá — không có tham số, không có giá trị</span>
        </div>
        {rows.length ? (
          <table className="bz-ins-table">
            <thead><tr><th>Dấu câu</th><th>Loại</th><th>Bảng</th><th>Câu đã chuẩn hoá</th><th className="bz-num">Lần</th><th className="bz-num">Tổng ms</th><th>Nơi gọi</th></tr></thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.fingerprint} className={g.dup ? 'bz-warn' : undefined}>
                  <td data-l="Dấu câu" className="bz-mono">{g.fingerprint.slice(0, 4)}…</td><td data-l="Loại">{g.op}</td><td data-l="Bảng">{g.table ?? '—'}</td>
                  <td data-l="Câu" className="bz-mono bz-ins-sql">{g.text || '(chế độ lấy mẫu: không giữ câu)'}</td>
                  <td data-l="Lần" className="bz-num">{g.count}</td><td data-l="Tổng ms" className="bz-num">{fmtMs(g.totalMs)}</td>
                  <td data-l="Nơi gọi" className="bz-mono">{g.callers?.[0]?.caller ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="bz-ins-center"><h4>{onlyDup ? 'Không có câu trùng' : 'Lượt này không chạy câu SQL nào'}</h4></div>}
        <div className="bz-ins-note">Dòng vàng = cùng một dấu câu chạy nhiều lần trong một lượt (dấu hiệu N+1). Nơi gọi là đường dẫn tương đối trong repo.</div>
      </>
    );
  }
  if (tab === 'actions') {
    const as = d.actions ?? [];
    if (!as.length) return <div className="bz-ins-center"><h4>Lượt này không chạy action nào</h4></div>;
    return (
      <table className="bz-ins-table">
        <thead><tr><th>Action</th><th>Kết quả</th><th className="bz-num">ms</th><th>Cửa quyền</th><th>Gửi lặp</th><th className="bz-num">SQL</th></tr></thead>
        <tbody>
          {as.map((a) => (
            <tr key={a.spanId}>
              <td data-l="Action" className="bz-mono">{a.action}</td>
              <td data-l="Kết quả"><span className={`bz-ins-st ${a.outcome === 'ok' ? 'bz-ok' : a.outcome === 'rejected' ? 'bz-warn' : 'bz-bad'}`}>{a.code ?? a.outcome}</span></td>
              <td data-l="ms" className="bz-num">{fmtMs(a.durationMs)}</td>
              <td data-l="Cửa quyền">{a.authz === 'denied' ? 'bị từ chối' : a.authz === 'unauthenticated' ? 'chưa đăng nhập' : 'đã qua'}</td>
              <td data-l="Gửi lặp">{a.idempotency === 'replayed' ? 'trả lại kết quả cũ' : a.idempotency === 'new' ? 'lần đầu' : '—'}</td>
              <td data-l="SQL" className="bz-num">{a.sql?.count ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (tab === 'events') {
    if (!links) return <PanelState state="loading" onReload={() => undefined} />;
    const ev = links.events ?? [];
    if (!ev.length) return <div className="bz-ins-center"><h4>Lượt này không đẩy sự kiện nào</h4><p>Sự kiện đọc từ hộp thư đi (event_outbox) theo trace của lượt.</p></div>;
    return (
      <table className="bz-ins-table">
        <thead><tr><th>Loại</th><th>Bên nhận</th><th>Trạng thái</th><th className="bz-num">Lần giao</th><th>Lỗi cuối</th></tr></thead>
        <tbody>
          {ev.flatMap((e) => (e.deliveries?.length ? e.deliveries : [{ consumer: '—', status: 'chưa giao', attempts: 0, lastError: null }]).map((x, i) => (
            <tr key={`${e.id}-${i}`} className={x.status === 'failed' || x.status === 'dead' ? 'bz-bad' : undefined}>
              <td data-l="Loại" className="bz-mono">{e.type}</td><td data-l="Bên nhận">{x.consumer}</td><td data-l="Trạng thái">{x.status ?? '—'}</td>
              <td data-l="Lần giao" className="bz-num">{x.attempts ?? 0}</td><td data-l="Lỗi cuối">{x.lastError ?? '—'}</td>
            </tr>
          )))}
        </tbody>
      </table>
    );
  }
  // cache
  const mine = d.cacheGroups ?? [];
  return (
    <>
      <div className="bz-ins-box">
        <h4>Lượt này</h4>
        {mine.length ? (
          <table className="bz-ins-table">
            <thead><tr><th>Vùng tên</th><th className="bz-num">Trúng</th><th className="bz-num">Trượt</th><th className="bz-num">Cũ</th><th className="bz-num">Lỗi</th><th className="bz-num">Nạp ms</th><th className="bz-num">Khoá</th></tr></thead>
            <tbody>{mine.map((c) => <tr key={c.cache} className={c.errors ? 'bz-bad' : undefined}><td data-l="Vùng tên" className="bz-mono">{c.cache}</td><td data-l="Trúng" className="bz-num">{c.hits}</td><td data-l="Trượt" className="bz-num">{c.misses}</td><td data-l="Cũ" className="bz-num">{c.stale}</td><td data-l="Lỗi" className="bz-num">{c.errors}</td><td data-l="Nạp ms" className="bz-num">{fmtMs(c.loadMs)}</td><td data-l="Khoá" className="bz-num">{c.keys}</td></tr>)}</tbody>
          </table>
        ) : <p className="bz-ins-note">Lượt này không đọc đệm (hoặc CACHE=off).</p>}
      </div>
      <div className="bz-ins-box">
        {/* [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — lõi trả số của đơn vị người gọi; vùng dùng chung không có cỡ theo đơn vị */}
        <h4>Của đơn vị này (core.inspect.caches)</h4>
        {!caches ? <span className="bz-skeleton" /> : caches.length ? (
          <table className="bz-ins-table">
            <thead><tr><th>Vùng tên</th><th>Phạm vi</th><th className="bz-num">Mục</th><th className="bz-num">Hạn</th><th className="bz-num">Trúng / trượt</th><th>Cái gì làm đệm cũ</th></tr></thead>
            <tbody>{caches.map((c, i) => (
              <tr key={i}>
                <td data-l="Vùng tên" className="bz-mono">{String(c.name ?? '—')}</td><td data-l="Phạm vi">{String(c.scope ?? '—')}</td>
                <td data-l="Mục" className="bz-num">{c.size === null ? <span title="Vùng dùng chung mọi đơn vị — cỡ chỉ xem ở chế độ Vận hành">dùng chung</span> : <>{String(c.size ?? '—')}{c.max ? ` / ${c.max}` : ''}</>}</td>
                <td data-l="Hạn" className="bz-num">{typeof c.ttlMs === 'number' ? (c.ttlMs >= 60_000 ? `${Math.round(c.ttlMs / 60_000)} phút` : `${Math.round(c.ttlMs / 1000)} s`) : '—'}</td>
                <td data-l="Trúng / trượt" className="bz-num">{String(c.hits ?? 0)} / {String(c.misses ?? 0)}</td>
                <td data-l="Làm cũ" className="bz-mono">{Array.isArray(c.invalidatedBy) ? c.invalidatedBy.join(' · ') : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="bz-ins-note">Chưa có vùng đệm nào được khai.</p>}
        <p className="bz-ins-note">Chỉ số đếm — không hiện khoá, không hiện giá trị.</p>
      </div>
    </>
  );
}
