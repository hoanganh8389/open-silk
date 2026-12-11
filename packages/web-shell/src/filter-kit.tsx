// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 12:58 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5a — khung lọc + ô ngày của open-ketoan về lõi (`@bizcity/web-shell/filter-kit`):
//   DateInput / TimeInput / DateTimeInput (open-ketoan NgayInput 68 tệp: dd/mm/yyyy, 24 giờ, tự chèn dấu, lịch tháng, phím), DateRange (47 tệp: kỳ chọn nhanh +
//   từ / đến, nhớ kỳ trong phiên), FilterLayout (49 tệp: bảng lọc bên trái, Tìm kiếm áp mọi bản nháp, In), CollapsibleFilter (open-ketoan KhoiGon),
//   FilterPanel (đăng ký bản nháp). Phần dính app (chi nhánh, bộ tham số đã lưu, react-query) KHÔNG vào lõi — app cắm qua props / context.
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type CSSProperties, type InputHTMLAttributes, type KeyboardEvent, type ReactNode,
} from 'react';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import {
  addDays, addMonths, autoInsert, checkLimits, inRange, isComplete, monthGrid, parseByKind, periodRange, PERIOD_KEYS, presetOf,
  rememberPeriod, showByKind, splitIso, todayIso, type DateError, type DateKind, type PeriodStore,
} from './date-model.js';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ') || undefined;

// ---------- ô ngày / giờ ----------

/**
 * Ô giờ: ↑ / ↓ tăng giảm giờ (con trỏ ở phần giờ) hoặc phút, vòng qua nửa đêm. Thuần — test được.
 * @bizcity-role UIX FND
 */
export function stepTime(text: string, atHour: boolean, delta: number): string {
  const r = parseByKind('time', text, { final: true });
  const [h, m] = (r.ok && r.value ? r.value : '00:00').split(':').map(Number) as [number, number];
  const total = (((atHour ? (h + delta) * 60 + m : h * 60 + m + delta) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`; // kiem-tien: bỏ qua — đổi phút ra giờ:phút của ô giờ, không phải tiền
}

/**
 * Sự kiện đổi giá trị cùng dạng ô gốc (`e.target.value`) để thay `<input type="date">` máy móc.
 * @bizcity-role CTR UIX
 */
export interface DateChangeEvent { target: { value: string; name: string; id: string }; currentTarget: { value: string; name: string; id: string } }
/**
 * Props of `DateInput`, `TimeInput` and `DateTimeInput`: ISO `value`, `onChange` / `onValueChange`, `min` / `max` and optional `today`, plus native input attributes.
 * @bizcity-role CTR UIX
 */
export interface DateInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'> {
  /** 'yyyy-mm-dd' · 'HH:mm' · 'yyyy-mm-ddTHH:mm'; '' = trống. */ value?: string;
  onChange?: (e: DateChangeEvent) => void; onValueChange?: (value: string) => void;
  min?: string | number; max?: string | number;
  /** Ngày "hôm nay" của lịch (test / múi giờ của app); mặc định giờ máy. */ today?: string;
}
const HINT: Record<DateKind, string> = { date: 'dd/mm/yyyy', time: 'hh:mm', 'datetime-local': 'dd/mm/yyyy hh:mm' };

function TimeField({ kind, value, onChange, onValueChange, min, max, className, placeholder, title, readOnly, disabled, onBlur, onKeyDown, today: today0, style, ...rest }: DateInputProps & { kind: DateKind }) {
  const { t } = useT();
  const v0 = value ?? '';
  const [text, setText] = useState(() => showByKind(kind, v0));
  const [err, setErr] = useState<DateError | null>(null);
  const sent = useRef(v0);
  const pending = useRef<string[]>([]);
  const ref = useRef<HTMLInputElement>(null);
  const hasCal = kind !== 'time';
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('');
  const locked = !!readOnly || !!disabled;
  const errText = err ? t(`date.err_${err.code}`, err.params) : null;
  // giá trị đổi từ ngoài (chọn kỳ nhanh, nạp phiếu…) ⇒ hiện lại; giá trị mình gửi mà về muộn thì không đè chữ đang gõ
  useEffect(() => {
    if (v0 === sent.current) { pending.current = []; return; }
    if (pending.current.includes(v0)) return;
    sent.current = v0; pending.current = []; setText(showByKind(kind, v0)); setErr(null);
  }, [v0, kind]);
  useEffect(() => { ref.current?.setCustomValidity(errText ?? ''); }, [errText]);
  const send = useCallback((v: string) => {
    if (v === sent.current) return;
    pending.current.push(v); sent.current = v;
    const x = { value: v, name: rest.name ?? '', id: rest.id ?? '' };
    onChange?.({ target: x, currentTarget: x }); onValueChange?.(v);
  }, [onChange, onValueChange, rest.name, rest.id]);
  const check = (s: string, final: boolean) => {
    const r = parseByKind(kind, s, { final, today: today0 });
    if (!r.ok) { setErr(final || isComplete(kind, s) ? { code: r.code, params: r.params } : null); return; }
    const lim = checkLimits(kind, r.value, min, max);
    if (lim) { setErr(lim); return; }
    setErr(null);
    if (final) setText(showByKind(kind, r.value));
    send(r.value);
  };
  const pick = (iso: string) => {
    let v = iso;
    if (kind === 'datetime-local' && iso) { const r = parseByKind(kind, text, { final: true }); v = `${iso}T${r.ok && r.value ? r.value.slice(11, 16) : (v0.slice(11, 16) || '00:00')}`; }
    setText(showByKind(kind, v)); setErr(null); send(v); setOpen(false);
  };
  const openCal = () => {
    if (locked || !hasCal) return;
    const r = parseByKind(kind, text, { final: true });
    const base = (r.ok && r.value) || v0;
    setView(splitIso(base) ? base.slice(0, 10) : (today0 ?? todayIso()));
    setOpen(true);
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || locked) return;
    const k = e.key;
    if (open) {
      const go: Record<string, () => string> = {
        ArrowLeft: () => addDays(view, -1), ArrowRight: () => addDays(view, 1), ArrowUp: () => addDays(view, -7), ArrowDown: () => addDays(view, 7),
        PageUp: () => addMonths(view, e.shiftKey ? -12 : -1), PageDown: () => addMonths(view, e.shiftKey ? 12 : 1),
      };
      if (go[k]) { e.preventDefault(); setView(go[k]!()); return; }
      if (k === 'Enter') { e.preventDefault(); if (inRange(view, min, max)) pick(view); return; }
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); return; }
      if (k === 'Tab') setOpen(false);
      return;
    }
    if (hasCal && (k === 'F4' || k === 'ArrowDown') && !e.ctrlKey && !e.metaKey) { e.preventDefault(); openCal(); return; }
    if (kind === 'time' && (k === 'ArrowUp' || k === 'ArrowDown')) {
      e.preventDefault();
      const el = e.currentTarget; const atHour = (el.selectionStart ?? 0) <= 2;
      const v = stepTime(text, atHour, k === 'ArrowUp' ? 1 : -1);
      if (checkLimits('time', v, min, max)) return;
      setText(v); setErr(null); send(v);
      requestAnimationFrame(() => el.setSelectionRange(atHour ? 0 : 3, atHour ? 2 : 5));
      return;
    }
    if (k === 'Enter') check(text, true);
    if (k === 'Escape' && err) { e.preventDefault(); e.stopPropagation(); setText(showByKind(kind, v0)); setErr(null); }
  };
  return (
    <span className={cx('bz-date', `bz-date-${kind === 'datetime-local' ? 'datetime' : kind}`, err && 'bz-date-err', className)} style={style}>
      <input {...rest} ref={ref} type="text" inputMode="numeric" autoComplete="off" data-kind={kind}
        value={text} placeholder={placeholder ?? (locked ? undefined : HINT[kind])} title={errText ?? title}
        readOnly={readOnly} disabled={disabled} aria-invalid={err ? true : undefined}
        aria-haspopup={hasCal ? 'dialog' : undefined} aria-expanded={hasCal ? open : undefined}
        onChange={(e) => { const s = autoInsert(kind, text, e.target.value); setText(s); check(s, false); }}
        onBlur={(e) => { setOpen(false); if (!locked) check(text, true); onBlur?.(e); }}
        onKeyDown={keys} />
      {hasCal && !locked && <button type="button" className="bz-date-btn" tabIndex={-1} aria-label={t('date.open_calendar')} title={t('date.open_calendar')}
        onMouseDown={(e) => e.preventDefault()} onClick={() => (open ? setOpen(false) : openCal())}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
      </button>}
      {open && <Calendar anchor={ref} view={view} setView={setView} pick={pick} min={min} max={max}
        selected={splitIso(v0) ? v0.slice(0, 10) : ''} clearable={!rest.required} today={today0 ?? todayIso()} />}
    </span>
  );
}

/**
 * Lịch tháng bật ra dưới ô (position:fixed — không bị khung cuộn / bảng cắt, không cần react-dom). Bấm trong lịch không làm ô mất con trỏ.
 * @bizcity-role UIX
 */
export function Calendar({ anchor, view, setView, pick, min, max, selected, clearable, today }: {
  anchor?: { current: HTMLElement | null }; view: string; setView: (v: string) => void; pick: (iso: string) => void;
  min?: string | number; max?: string | number; selected: string; clearable: boolean; today: string;
}) {
  const { t } = useT();
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = anchor?.current;
    if (!el) return;
    const place = () => {
      const r = el.getBoundingClientRect();
      const h = box.current?.offsetHeight ?? 260, w = box.current?.offsetWidth ?? 240;
      const below = window.innerHeight - r.bottom >= h + 4 || r.top < h + 4;
      setPos({ top: below ? r.bottom + 2 : r.top - h - 2, left: Math.max(4, Math.min(r.left, window.innerWidth - w - 4)) });
    };
    place();
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [anchor]);
  const p = splitIso(view)!;
  const cells = monthGrid(p.y, p.m);
  const wd = t('date.weekdays').split(',');
  const okToday = inRange(today, min, max);
  return (
    <div ref={box} className="bz-cal" role="dialog" aria-label={t('date.pick')} style={pos} onMouseDown={(e) => e.preventDefault()}>
      <div className="bz-cal-head">
        <button type="button" tabIndex={-1} title={t('date.prev_year')} onClick={() => setView(addMonths(view, -12))}>«</button>
        <button type="button" tabIndex={-1} title={t('date.prev_month')} onClick={() => setView(addMonths(view, -1))}>‹</button>
        <span className="bz-cal-month">{t('date.month_title', { month: String(p.m).padStart(2, '0'), year: p.y })}</span>
        <button type="button" tabIndex={-1} title={t('date.next_month')} onClick={() => setView(addMonths(view, 1))}>›</button>
        <button type="button" tabIndex={-1} title={t('date.next_year')} onClick={() => setView(addMonths(view, 12))}>»</button>
      </div>
      <table className="bz-cal-grid" role="grid">
        <thead><tr>{wd.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
        <tbody>{[0, 1, 2, 3, 4, 5].map((w) => <tr key={w}>{cells.slice(w * 7, w * 7 + 7).map((x) => (
          <td key={x.iso} role="gridcell" aria-selected={x.iso === selected}>
            <button type="button" tabIndex={-1} disabled={!inRange(x.iso, min, max)} onClick={() => pick(x.iso)} title={x.iso === today ? t('date.today') : undefined}
              className={cx(!x.inMonth && 'bz-cal-out', x.iso === today && 'bz-cal-today', x.iso === selected && 'bz-cal-sel', x.iso === view && 'bz-cal-view')}>{x.d}</button>
          </td>))}</tr>)}</tbody>
      </table>
      <div className="bz-cal-foot">
        <button type="button" tabIndex={-1} disabled={!okToday} onClick={() => pick(today)} title={okToday ? undefined : t('date.today_out')}>{t('date.today')}</button>
        {clearable && <button type="button" tabIndex={-1} onClick={() => pick('')}>{t('date.clear')}</button>}
      </div>
    </div>
  );
}

/**
 * Ô ngày dd/mm/yyyy — thay `<input type="date">`; value / onChange 'yyyy-mm-dd'. open-ketoan: NgayInput.
 * @bizcity-role UIX
 */
export function DateInput(p: DateInputProps) { return <TimeField {...p} kind="date" />; }
/**
 * Ô giờ HH:mm 24 giờ — thay `<input type="time">`. open-ketoan: GioInput.
 * @bizcity-role UIX
 */
export function TimeInput(p: DateInputProps) { return <TimeField {...p} kind="time" />; }
/**
 * Ô ngày giờ dd/mm/yyyy HH:mm — thay `<input type="datetime-local">`. open-ketoan: NgayGioInput.
 * @bizcity-role UIX
 */
export function DateTimeInput(p: DateInputProps) { return <TimeField {...p} kind="datetime-local" />; }

// ---------- bảng lọc ----------

/**
 * Ô lọc giữ BẢN NHÁP đăng ký một hàm áp dụng; bấm Tìm kiếm thì mọi hàm chạy (trả false ⇒ dừng, ô tự báo lỗi).
 * @bizcity-role CTR UIX
 */
export interface FilterPanelContext { register(apply: () => boolean | void): () => void }
const FilterPanelCtx = createContext<FilterPanelContext | null>(null);
/**
 * Return the enclosing `FilterLayout` panel context (for registering draft-apply functions), or null outside a filter panel.
 * @bizcity-role UIX
 */
export const useFilterPanel = () => useContext(FilterPanelCtx);
/**
 * Chạy các hàm áp dụng theo thứ tự đăng ký; một hàm trả false ⇒ dừng, trả false. Thuần — test được.
 * @bizcity-role UIX
 */
export function applyDrafts(appliers: Iterable<() => boolean | void>): boolean {
  for (const fn of appliers) if (fn() === false) return false;
  return true;
}

/**
 * Khung màn có bảng lọc bên trái (như màn báo cáo của phần mềm kế toán để bàn). `filters`: các ô lọc (DateRange, Field…), trong bảng tự xếp dọc.
 * Tìm kiếm: áp mọi bản nháp đã đăng ký, gửi các form tìm trong bảng (trừ form `data-no-search`), rồi gọi `onSearch` (app tải lại số liệu).
 * `print`: nút In của màn; bỏ trống ⇒ In nguyên trang; `false` ⇒ không có nút. Không `pinned` ⇒ có nút thu gọn / mở bảng lọc.
 * @bizcity-role UIX
 */
export function FilterLayout({ filters, children, onSearch, print, side, pinned, defaultOpen = true, label }: {
  filters: ReactNode; children?: ReactNode; onSearch?: () => void; print?: ReactNode | false; side?: ReactNode; pinned?: boolean; defaultOpen?: boolean; label?: string;
}) {
  const { t } = useT();
  const appliers = useRef(new Set<() => boolean | void>());
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(defaultOpen);
  const ctx = useMemo<FilterPanelContext>(() => ({ register: (fn) => { appliers.current.add(fn); return () => { appliers.current.delete(fn); }; } }), []);
  const search = () => {
    if (!applyDrafts(appliers.current)) return;
    box.current?.querySelectorAll<HTMLFormElement>('form:not([data-no-search])').forEach((f) => f.requestSubmit());
    onSearch?.();
  };
  const shown = pinned || open;
  return (
    <FilterPanelCtx.Provider value={ctx}>
      <div className={cx('bz-fpane', !shown && 'bz-fpane-closed')}>
        {!pinned && <button type="button" className="bz-btn bz-btn-sm bz-fpane-toggle" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          {open ? t('filter.hide') : t('filter.show')}</button>}
        <aside className="bz-fpane-panel" aria-label={label ?? t('filter.panel')} hidden={!shown}>
          <div className="bz-fpane-fields" ref={box}>{filters}</div>
          <div className="bz-fpane-actions">
            <button type="button" className="bz-btn bz-btn-primary" onClick={search}>{t('filter.search')}</button>
            {print === undefined ? <button type="button" className="bz-btn" onClick={() => window.print()}>{t('ui.print')}</button> : print || null}
          </div>
          {side ? <div className="bz-fpane-side">{side}</div> : null}
        </aside>
        <div className="bz-fpane-main">{children}</div>
      </div>
    </FilterPanelCtx.Provider>
  );
}

/**
 * Một bộ lọc nhiều lựa chọn: mặc định một dòng (nhãn + đang chọn gì), bấm mới mở. Phần chọn luôn được dựng (chỉ ẩn) nên không mất giá trị. open-ketoan: KhoiGon.
 * @bizcity-role UIX
 */
export function CollapsibleFilter({ label, summary, children, defaultOpen = false }: { label: string; summary: string; children?: ReactNode; defaultOpen?: boolean }) {
  const { t } = useT();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cx('bz-fold', open && 'bz-fold-open')}>
      <button type="button" className="bz-fold-row" onClick={() => setOpen((x) => !x)} aria-expanded={open} title={open ? t('filter.collapse') : t('filter.expand', { label: label.toLowerCase() })}>
        <span className="bz-fold-label">{label}</span><span className="bz-fold-value">{summary}</span><span className="bz-fold-mark" aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      <div className="bz-fold-body" hidden={!open}>{children}</div>
    </div>
  );
}

/**
 * Khoảng ngày kèm ô Kỳ chọn nhanh. Kỳ vừa chọn được nhớ trong phiên (chỗ nhớ + khoá truyền vào được; `remember={false}` ⇒ không đọc, không ghi).
 * @bizcity-role UIX
 */
export function DateRange({ from, to, onChange, remember = true, store, storeKey, now, today }: {
  from: string; to: string; onChange: (from: string, to: string) => void; remember?: boolean; store?: PeriodStore | null; storeKey?: string;
  /** Giờ máy cho kỳ chọn nhanh (test). */ now?: Date; today?: string;
}) {
  const { t } = useT();
  const preset = presetOf(from, to, now);
  const change = (a: string, b: string) => { if (remember) rememberPeriod(a, b, store === undefined ? undefined : store, storeKey); onChange(a, b); };
  return (
    <>
      <div className="bz-field">
        <label>{t('period.label')}</label>
        <select className="bz-period" value={preset} onChange={(e) => { const k = PERIOD_KEYS.find((x) => x === e.target.value); if (k) change(...periodRange(k, now)); }}>
          <option value="">{t('period.custom')}</option>
          {PERIOD_KEYS.map((k) => <option key={k} value={k}>{t(`period.${k.replace(/-/g, '_')}`)}</option>)}
        </select>
      </div>
      <div className="bz-field"><label>{t('period.from')}</label><DateInput value={from} today={today} onValueChange={(v) => change(v, to)} /></div>
      <div className="bz-field"><label>{t('period.to')}</label><DateInput value={to} min={from} today={today} onValueChange={(v) => change(from, v)} /></div>
    </>
  );
}

// [2026-12-08 12:58 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5a — CSS chỉ token, lớp `bz-` riêng (L-99)
/**
 * CSS string for the filter kit: date / time inputs, the popup calendar and the filter panel layout.
 * @bizcity-role UIX
 */
export const FILTER_KIT_CSS = `
.bz-date{display:inline-flex;align-items:center;position:relative;max-width:100%;vertical-align:middle}
.bz-date input{height:var(--control-sm);padding:0 var(--space-2);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground);font:inherit;font-variant-numeric:tabular-nums;min-width:0;width:100%}
.bz-date-date{width:9.5em}.bz-date-time{width:5.6em}.bz-date-datetime{width:13em}
.bz-date-date input,.bz-date-datetime input{padding-right:26px}
.bz-date-btn{position:absolute;right:2px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;background:none;color:var(--muted-foreground);border-radius:var(--radius-sm);cursor:pointer}
.bz-date-btn:hover{background:var(--muted);color:var(--foreground)}
.bz-date-err input{border-color:var(--destructive);color:var(--destructive)}
.bz-cal{position:fixed;z-index:70;width:240px;padding:var(--space-2);background:var(--popover);color:var(--foreground);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow);font-size:var(--fs-sm);user-select:none}
.bz-cal button{font:inherit;color:inherit;background:none;border:0;border-radius:var(--radius-sm);cursor:pointer}
.bz-cal button:disabled{color:var(--subtle-foreground);cursor:not-allowed}
.bz-cal-head{display:flex;align-items:center;gap:2px;margin-bottom:var(--space-1)}
.bz-cal-head button{width:24px;height:24px}
.bz-cal-head button:hover,.bz-cal-grid td button:hover:not(:disabled),.bz-cal-foot button:hover:not(:disabled){background:var(--accent)}
.bz-cal-month{flex:1;text-align:center;font-weight:600}
.bz-cal-grid{width:100%;border-collapse:collapse;table-layout:fixed}
.bz-cal-grid th{font-weight:600;font-size:var(--fs-xs);color:var(--muted-foreground);padding:2px 0;text-align:center}
.bz-cal-grid th:last-child{color:var(--destructive)}
.bz-cal-grid td{padding:1px;text-align:center}
.bz-cal-grid td button{width:100%;height:26px}
.bz-cal-out{color:var(--subtle-foreground)}
.bz-cal-today{box-shadow:inset 0 0 0 1px var(--primary);font-weight:700}
.bz-cal-view{background:var(--primary-soft)}
.bz-cal-grid td button.bz-cal-sel{background:var(--primary);color:var(--primary-foreground)}
.bz-cal-foot{display:flex;justify-content:space-between;margin-top:var(--space-1);padding-top:var(--space-1);border-top:1px solid var(--border)}
.bz-cal-foot button{padding:2px var(--space-2);color:var(--primary)}
.bz-fpane{display:grid;grid-template-columns:260px minmax(0,1fr);gap:var(--space-4);align-items:start}
.bz-fpane-closed{grid-template-columns:minmax(0,1fr)}
.bz-fpane-toggle{grid-column:1/-1;justify-self:start}
.bz-fpane-panel{position:sticky;top:var(--space-2);display:flex;flex-direction:column;gap:var(--space-3);padding:var(--space-3);background:var(--card);border:1px solid var(--border);border-radius:var(--radius)}
.bz-fpane-fields{display:flex;flex-direction:column;gap:var(--space-3)}
.bz-fpane-fields .bz-date,.bz-fpane-fields select,.bz-fpane-fields input{width:100%}
.bz-fpane-actions{display:flex;flex-wrap:wrap;gap:var(--space-2)}
.bz-fpane-actions .bz-btn-primary{flex:1}
.bz-fpane-side{display:flex;flex-direction:column;gap:var(--space-2)}
.bz-fpane-main{min-width:0}
.bz-fold{border:1px solid var(--border);border-radius:var(--radius-sm)}
.bz-fold-row{display:flex;align-items:center;gap:var(--space-2);width:100%;padding:var(--space-2);border:0;background:none;color:var(--foreground);font:inherit;text-align:left;cursor:pointer}
.bz-fold-label{font-weight:600}
.bz-fold-value{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted-foreground);font-size:var(--fs-sm)}
.bz-fold-body{padding:0 var(--space-2) var(--space-2)}
.bz-period{height:var(--control-sm);padding:0 var(--space-2);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground);font:inherit}
@media (max-width:900px){.bz-fpane{grid-template-columns:minmax(0,1fr)}.bz-fpane-panel{position:static}}
@media print{.bz-fpane{grid-template-columns:minmax(0,1fr)}.bz-fpane-panel,.bz-fpane-toggle,.bz-date-btn,.bz-cal{display:none}}
`;
/**
 * CSS của filter-kit: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function FilterKitStyles() { return styleEl('filter-kit', FILTER_KIT_CSS); }
