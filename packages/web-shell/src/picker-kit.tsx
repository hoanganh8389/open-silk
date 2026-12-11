// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 01:06 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5b — ô chọn mã có gợi ý của open-ketoan về lõi (`@bizcity/web-shell/picker-kit`):
//   CodePicker (một mã / nhiều mã kiểu tích, danh sách xổ dạng bảng, thêm mới tại chỗ F9, chỉ nhận mã có trong danh sách) + ListPicker (lọc tại chỗ, không dấu).
//   Cùng props open-ketoan; nguồn dữ liệu là của app (options / onSearch) — PartnerPicker / ItemPicker / AccountPicker ở lại app, bọc CodePicker.
//   Danh sách xổ position:fixed (không react-dom portal). Phần quyết định (lọc, chốt, Enter, vị trí, bề rộng) là hàm thuần — test được không cần DOM.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { fold } from './grid-model.js';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ') || undefined;

/**
 * Picker option: code and name, plus optional hint, indent level, bold flag and extra table cells.
 * @bizcity-role CTR UIX
 */
export interface PickOption {
  code: string; name: string;
  /** Chữ nhỏ bên phải: "TK tổng hợp", ĐVT, MST… */ hint?: string;
  /** Thụt lề theo cấp (tài khoản). */ level?: number;
  /** In đậm (tài khoản tổng hợp). */ strong?: boolean;
  /** Ô thêm sau Mã, Tên khi ô chọn có `columns`. */ cells?: (string | number | null | undefined)[];
}
/**
 * Cột thêm của danh sách xổ dạng bảng: tiêu đề, bề rộng (px), căn phải cho số.
 * @bizcity-role CTR UIX
 */
export interface PickColumn { label: string; width: number; num?: boolean }

// ---------- hàm thuần ----------

/**
 * Maximum number of options rendered in a picker dropdown.
 * @bizcity-role UIX
 */
export const MAX_SHOWN = 300;
/**
 * Tách danh sách mã gõ / dán: phẩy, chấm phẩy, dấu cách; bỏ trùng, giữ thứ tự.
 * @bizcity-role UIX FND
 */
export const splitCodes = (v: string): string[] => [...new Set(v.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean))];

/** ListPicker: lọc theo mọi từ (không dấu) trong mã + tên + chú thích; mã đúng / bắt đầu bằng chữ gõ lên đầu.
 *  Vừa bấm vào ô đang có giá trị (chữ chưa đổi) ⇒ đủ danh sách để chọn dòng khác.
 * @bizcity-role UIX
 */
export function filterOptions(items: PickOption[], q: string, value = ''): PickOption[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length || (value && q.trim() === value)) return items;
  const s = words.join(' ');
  const hit = items.filter((x) => { const t = `${fold(x.code)} ${fold(x.name)} ${fold(x.hint ?? '')}`; return words.every((w) => t.includes(w)); });
  return hit.sort((a, b) => Number(fold(b.code) === s) - Number(fold(a.code) === s) || Number(fold(b.code).startsWith(s)) - Number(fold(a.code).startsWith(s)));
}

/**
 * Chốt chữ trong ô (rời ô / Enter): chuẩn hoá; `strict` mà mã lạ ⇒ null (giữ giá trị cũ).
 * @bizcity-role UIX GRD
 */
export function commitText(v: string, o: { multiple?: boolean; strict?: boolean; known: (code: string) => boolean }): string | null {
  const clean = o.multiple ? splitCodes(v).join(',') : v.trim();
  if (o.strict && !o.multiple && clean && !o.known(clean)) return null;
  return clean;
}

/** Enter trong ô một mã: gõ đúng một mã có sẵn (trong gợi ý, hoặc có tên trong danh mục khi gợi ý chưa kịp lọc) ⇒ chốt chữ đang gõ;
 *  danh sách đang mở + có chữ + không khớp ⇒ lấy dòng đang chọn (trả chỉ số).
 * @bizcity-role UIX
 */
export function enterChoice(query: string, shown: PickOption[], active: number, open: boolean, known: (code: string) => boolean): 'commit' | number {
  const exact = shown.some((o) => o.code === query) || (!!query && known(query));
  return open && query && !exact && shown[active] ? active : 'commit';
}

/**
 * Gõ / dán nhiều mã trong ô chọn nhiều rồi Enter: thêm cả loạt (≥ 2 mã, hoặc 1 mã có thật). null = không phải gõ mã, để Enter lấy dòng đang chọn.
 * @bizcity-role UIX
 */
export function typedCodes(q: string, shown: PickOption[], known: (code: string) => boolean): string[] | null {
  const ds = splitCodes(q);
  if (ds.length > 1 || (ds.length === 1 && (shown.some((o) => o.code === ds[0]) || known(ds[0]!)))) return ds;
  return null;
}

/**
 * Bề rộng danh sách xổ dạng bảng: Mã + Tên + cột thêm + khe + lề dòng + viền + chỗ thanh cuộn (cột cuối căn phải không bị thanh cuộn che).
 * @bizcity-role UIX
 */
export function dropTableWidth(columns: readonly { width: number }[], nameWidth: number): number {
  const n = 2 + columns.length;
  return 110 + nameWidth + columns.reduce((s, c) => s + c.width, 0) + (n - 1) * 8 + 16 + 2 + 18;
}
/**
 * Vị trí danh sách xổ: dưới ô; thiếu chỗ (< 260px) mà trên rộng hơn thì bật lên trên. Không tràn mép cửa sổ.
 * @bizcity-role UIX
 */
export function dropPlace(r: { left: number; top: number; bottom: number; width: number }, view: { width: number; height: number }, minWidth: number): { left: number; width: number; top?: number; bottom?: number } {
  const below = view.height - r.bottom;
  const width = Math.min(Math.max(r.width, minWidth), view.width - 16);
  const left = Math.max(8, Math.min(r.left, view.width - width - 8));
  const up = below < 260 && r.top > below;
  return up ? { left, width, bottom: view.height - r.top + 2 } : { left, width, top: r.bottom + 2 };
}
const cellText = (v: string | number | null | undefined, locale?: string) => (typeof v === 'number' ? new Intl.NumberFormat(locale ?? 'vi-VN', { maximumFractionDigits: 2 }).format(v) : v ?? '');

// ---------- thành phần ----------

interface BaseProps {
  value: string; onChange: (v: string) => void;
  placeholder?: string; className?: string; style?: CSSProperties; disabled?: boolean; multiple?: boolean; autoFocus?: boolean;
  /** Mã là số nội bộ (ID): khi không gõ, ô hiện TÊN. */ nameFirst?: boolean;
  /** Không hiện tên trong chú thích rê chuột. */ hideName?: boolean;
  /** Chỉ nhận mã có trong danh sách: gõ chữ lạ rồi rời ô / Enter ⇒ giữ giá trị cũ. */ strict?: boolean;
  /** Thêm mới tại chỗ (nút +, F9, dòng cuối danh sách); nhận chữ đang gõ để điền sẵn. */ onAdd?: (typed: string) => void; addLabel?: string;
  locale?: string;
}
/**
 * Props of `CodePicker`: suggestion `options`, `nameOf` lookup, `onSearch` for remote filtering, loading and empty text, and optional table `columns`.
 * @bizcity-role CTR UIX
 */
export interface CodePickerProps extends BaseProps {
  /** Gợi ý theo chữ đang gõ (đã lọc sẵn hoặc lọc phía máy chủ). */ options: PickOption[];
  /** Tên của mã (undefined = mã không có trong danh mục). */ nameOf: (code: string) => string | undefined;
  /** Báo chữ đang gõ để nguồn dữ liệu lọc theo. */ onSearch?: (q: string) => void;
  loading?: boolean; emptyText?: string; title?: string;
  /** Danh sách xổ dạng bảng: tiêu đề Mã, Tên + các cột này (ô lấy từ PickOption.cells). */ columns?: PickColumn[]; nameWidth?: number;
}

/** Ô chọn mã có gợi ý (số tài khoản, mã đối tượng, mã hàng): bấm là hiện "mã — tên"; gõ có dấu / không dấu để lọc; ↑ ↓ Enter Esc; rời ô lấy đúng chữ gõ.
 *  `onChange` chỉ gọi khi chốt (chọn dòng, Enter, rời ô). `multiple`: danh sách mã cách nhau dấu phẩy, chọn kiểu tích.
 * @bizcity-role UIX
 */
export function CodePicker(p: CodePickerProps) { return p.multiple ? <MultiPicker {...p} /> : <SinglePicker {...p} />; }

function useDrop(open: boolean, anchor: { current: HTMLElement | null }, minWidth: number, dep?: unknown) {
  const [pos, setPos] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => { const r = anchor.current?.getBoundingClientRect(); if (r) setPos(dropPlace(r, { width: window.innerWidth, height: window.innerHeight }, minWidth)); };
    place();
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [open, minWidth, dep]); // eslint-disable-line react-hooks/exhaustive-deps
  return pos;
}

function SinglePicker({ value, onChange, options, nameOf, onSearch, loading, emptyText, placeholder, className, style, disabled, autoFocus, title, hideName, nameFirst, strict, onAdd, addLabel, columns, nameWidth = 240, locale }: CodePickerProps) {
  const { t } = useT();
  const [text, setTextState] = useState(value);
  const textRef = useRef(value);
  const committed = useRef(value);
  const setText = (v: string) => { textRef.current = v; setTextState(v); };
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const [hasFocus, setHasFocus] = useState(false);
  const known = (c: string) => nameOf(c) !== undefined;
  // giá trị đổi từ ngoài (dán từ Excel, tự điền) khi ô đang focus: hiện ngay, rời ô không ghi đè bằng chữ cũ
  useEffect(() => { const outside = value !== committed.current; committed.current = value; if (!focused.current || outside) setText(value); }, [value]);
  const query = text.trim();
  useEffect(() => { onSearch?.(query); }, [query, onSearch]);
  useEffect(() => { setActive(0); }, [query]);
  const shown = options.slice(0, MAX_SHOWN);
  const pos = useDrop(open, input, columns ? dropTableWidth(columns, nameWidth) : 380);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView?.({ block: 'nearest' }); }, [active]);
  const commit = (v: string) => {
    const clean = commitText(v, { strict, known });
    if (clean === null) { setText(committed.current); return; }
    setText(clean);
    if (clean !== committed.current) { committed.current = clean; onChange(clean); }
  };
  const pick = (o: PickOption) => { commit(o.code); setOpen(false); input.current?.blur(); };
  const add = () => { if (!onAdd) return; const q = query; setOpen(false); setText(committed.current); input.current?.blur(); onAdd(q); };
  const addText = addLabel ?? t('pick.add');
  const grid = columns ? ({ gridTemplateColumns: `110px ${nameWidth}px ${columns.map((c) => `${c.width}px`).join(' ')}` } as CSSProperties) : undefined;
  const name = value ? nameOf(value) : undefined;
  const asName = Boolean(nameFirst && name && !hasFocus && !open);
  return (
    <span className={cx('bz-pick', onAdd && !disabled && 'bz-pick-has-add')} style={style} title={title ?? (name && !hideName ? `${value} — ${name}` : undefined)}>
      <input ref={input} className={cx('bz-pick-input', className)} value={asName ? name : text} disabled={disabled} placeholder={placeholder} autoFocus={autoFocus}
        type="search" autoComplete="off" data-lpignore="true" data-form-type="other" spellCheck={false} role="combobox" aria-expanded={open} aria-autocomplete="list"
        onFocus={() => { focused.current = true; setHasFocus(true); setOpen(true); requestAnimationFrame(() => input.current?.select()); }}
        onClick={() => setOpen(true)}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onBlur={() => { focused.current = false; setHasFocus(false); setOpen(false); commit(textRef.current); }}
        onKeyDown={(e) => {
          if (e.key === 'F9' && onAdd) { e.preventDefault(); add(); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, shown.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); const c = enterChoice(query, shown, active, open, known); if (c === 'commit') { commit(textRef.current); setOpen(false); } else pick(shown[c]!); }
          // Esc khi danh sách mở chỉ đóng danh sách (không thoát cả hộp thoại); preventDefault: ô search của Chrome tự xoá chữ khi Esc
          else if (e.key === 'Escape') { e.preventDefault(); if (open) e.stopPropagation(); setOpen(false); setText(committed.current); }
          else if (e.key === 'Tab' && open && query && shown[active] && !shown.some((o) => o.code === query)) pick(shown[active]!);
        }} />
      {onAdd && !disabled && <button type="button" tabIndex={-1} className="bz-pick-add" title={`${addText} (F9)`} aria-label={addText} onMouseDown={(e) => e.preventDefault()} onClick={add}>+</button>}
      {open && pos && !disabled && (
        <div ref={list} className="bz-pick-drop" role="listbox" style={pos} onMouseDown={(e) => e.preventDefault()}>
          {columns && <div className="bz-pick-opt bz-pick-head" style={grid}><span>{t('pick.code')}</span><span>{t('pick.name')}</span>{columns.map((c) => <span key={c.label} className={cx(c.num && 'bz-num')}>{c.label}</span>)}</div>}
          {shown.map((o, i) => (
            <div key={o.code} data-i={i} role="option" aria-selected={i === active} className={cx('bz-pick-opt', i === active && 'bz-pick-active', o.strong && 'bz-pick-strong')}
              style={{ ...grid, ...(o.level ? { paddingLeft: 8 + (o.level - 1) * 12 } : {}) }} onMouseEnter={() => setActive(i)} onClick={() => pick(o)}>
              <span className="bz-pick-code">{o.code}</span><span className="bz-pick-label">{o.name}</span>
              {columns ? columns.map((c, k) => <span key={c.label} className={cx(c.num && 'bz-num')} title={String(o.cells?.[k] ?? '')}>{cellText(o.cells?.[k], locale)}</span>)
                : o.hint && <span className="bz-pick-hint">{o.hint}</span>}
            </div>
          ))}
          {shown.length === 0 && <div className="bz-pick-empty">{loading ? t('state.loading') : emptyText ?? t('pick.empty')}</div>}
          {options.length > MAX_SHOWN && <div className="bz-pick-empty">{t('pick.more', { count: options.length - MAX_SHOWN })}</div>}
          <div className="bz-pick-foot">
            {onAdd && <button type="button" className="bz-pick-foot-add" onClick={add}>+ {addText}{query && !shown.some((o) => o.code === query) ? ` "${query}"` : ''} (F9)</button>}
            <span>{t('pick.keys')}</span>
          </div>
        </div>
      )}
    </span>
  );
}

function MultiPicker({ value, onChange, options, nameOf, onSearch, loading, emptyText, placeholder, className, style, disabled, title }: CodePickerProps) {
  const { t } = useT();
  const sel = splitCodes(value);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const known = (c: string) => nameOf(c) !== undefined;
  const query = q.trim();
  useEffect(() => { onSearch?.(query); }, [query, onSearch]);
  useEffect(() => { setActive(0); }, [query]);
  const shown = options.slice(0, MAX_SHOWN);
  const pos = useDrop(open, box, 380, value);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView?.({ block: 'nearest' }); }, [active]);
  const set = (ds: string[]) => { const v = [...new Set(ds)].join(','); if (v !== value) onChange(v); };
  const toggle = (code: string) => set(sel.includes(code) ? sel.filter((x) => x !== code) : [...sel, code]);
  const addTyped = () => { const ds = typedCodes(q, shown, known); if (ds) { set([...sel, ...ds]); setQ(''); return true; } return false; };
  return (
    <span ref={box} className="bz-pick bz-pick-multi" style={style} title={title ?? (sel.length ? sel.map((c) => `${c} — ${nameOf(c) ?? ''}`).join('\n') : undefined)}>
      {sel.length > 0 && <span className="bz-pick-tags">
        {sel.map((c) => <span key={c} className="bz-badge bz-badge-info bz-pick-tag" title={nameOf(c) ?? c}>{c}
          {!disabled && <button type="button" title={t('pick.remove', { code: c })} aria-label={t('pick.remove', { code: c })} onClick={() => toggle(c)}>×</button>}</span>)}
        {!disabled && sel.length > 1 && <button type="button" className="bz-btn bz-btn-sm" title={t('pick.clear_title')} onClick={() => set([])}>{t('pick.clear')}</button>}
      </span>}
      <input className={cx('bz-pick-input', className)} value={q} disabled={disabled}
        placeholder={sel.length ? t('pick.multi_more') : placeholder ?? t('pick.multi')}
        type="search" autoComplete="off" data-lpignore="true" data-form-type="other" spellCheck={false} role="combobox" aria-expanded={open} aria-autocomplete="list"
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onBlur={() => { addTyped(); setOpen(false); setQ(''); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, shown.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); if (!addTyped() && shown[active]) { toggle(shown[active]!.code); setQ(''); } }
          else if (e.key === 'Backspace' && !q && sel.length) set(sel.slice(0, -1));
          else if (e.key === 'Escape') { e.preventDefault(); if (open) e.stopPropagation(); setOpen(false); setQ(''); }
        }} />
      {open && pos && !disabled && (
        <div ref={list} className="bz-pick-drop" role="listbox" aria-multiselectable="true" style={pos} onMouseDown={(e) => e.preventDefault()}>
          {shown.map((o, i) => (
            <div key={o.code} data-i={i} role="option" aria-selected={sel.includes(o.code)} className={cx('bz-pick-opt', i === active && 'bz-pick-active', o.strong && 'bz-pick-strong')}
              style={o.level ? { paddingLeft: 8 + (o.level - 1) * 12 } : undefined} onMouseEnter={() => setActive(i)} onClick={() => toggle(o.code)}>
              <input type="checkbox" readOnly tabIndex={-1} checked={sel.includes(o.code)} />
              <span className="bz-pick-code">{o.code}</span><span className="bz-pick-label">{o.name}</span>{o.hint && <span className="bz-pick-hint">{o.hint}</span>}
            </div>
          ))}
          {shown.length === 0 && <div className="bz-pick-empty">{loading ? t('state.loading') : emptyText ?? t('pick.empty')}</div>}
          {options.length > MAX_SHOWN && <div className="bz-pick-empty">{t('pick.more', { count: options.length - MAX_SHOWN })}</div>}
          <div className="bz-pick-foot"><span>{t('pick.multi_keys', { count: sel.length })}</span></div>
        </div>
      )}
    </span>
  );
}

/**
 * Ô chọn từ một danh sách có sẵn (lọc tại chỗ, không dấu). Mặc định chỉ nhận mã có trong danh sách.
 * @bizcity-role UIX
 */
export function ListPicker({ items, emptyText, strict = true, ...p }: BaseProps & { items: PickOption[]; emptyText?: string; columns?: PickColumn[]; nameWidth?: number; title?: string }) {
  const [q, setQ] = useState('');
  const options = useMemo(() => filterOptions(items, q, p.value), [items, q, p.value]);
  const names = useMemo(() => new Map(items.map((x) => [x.code, x.name])), [items]);
  return <CodePicker {...p} strict={strict} options={options} nameOf={(c) => names.get(c)} onSearch={setQ} emptyText={emptyText} />;
}

// [2026-12-08 01:06 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5b — CSS chỉ token, lớp `bz-pick*` riêng (L-99)
/**
 * CSS string for the picker kit: code input, add button, multi-select tags and the dropdown option list or table.
 * @bizcity-role UIX
 */
export const PICKER_KIT_CSS = `
.bz-pick{position:relative;display:inline-block;max-width:100%;vertical-align:middle}
.bz-pick-multi{display:block}
.bz-pick-input{width:100%;height:var(--control-sm);padding:0 var(--space-2);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground);font:inherit;min-width:0}
.bz-pick-input::-webkit-search-cancel-button{display:none}
.bz-pick-has-add .bz-pick-input{padding-right:26px}
.bz-pick-add{position:absolute;right:2px;top:50%;transform:translateY(-50%);width:22px;height:22px;padding:0;border:0;background:none;color:var(--primary);font-weight:700;border-radius:var(--radius-sm);cursor:pointer}
.bz-pick-add:hover{background:var(--accent)}
.bz-pick-tags{display:flex;flex-wrap:wrap;gap:var(--space-1);margin-bottom:var(--space-1)}
.bz-pick-tag{display:inline-flex;align-items:center;gap:var(--space-1);font-family:var(--font-mono)}
.bz-pick-tag button{padding:0;border:0;background:none;color:inherit;line-height:1;cursor:pointer}
.bz-pick-drop{position:fixed;z-index:70;max-height:320px;overflow:auto;background:var(--popover);color:var(--foreground);border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow);font-size:var(--fs-sm)}
.bz-pick-opt{display:grid;grid-template-columns:auto minmax(0,1fr) auto;column-gap:var(--space-2);align-items:center;padding:var(--space-1) var(--space-2);cursor:pointer}
.bz-pick-multi .bz-pick-opt{grid-template-columns:auto auto minmax(0,1fr) auto}
.bz-pick-opt>span{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.bz-pick-opt .bz-num{text-align:right;font-variant-numeric:tabular-nums}
.bz-pick-active{background:var(--selected)}
.bz-pick-strong{font-weight:600}
.bz-pick-head{position:sticky;top:0;background:var(--muted);font-weight:600;color:var(--muted-foreground);cursor:default}
.bz-pick-code{font-family:var(--font-mono);color:var(--muted-foreground)}
.bz-pick-hint{color:var(--subtle-foreground);font-size:var(--fs-xs)}
.bz-pick-empty{padding:var(--space-2);color:var(--muted-foreground)}
.bz-pick-foot{position:sticky;bottom:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-2);padding:var(--space-1) var(--space-2);background:var(--muted);border-top:1px solid var(--border);font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-pick-foot-add{padding:0;border:0;background:none;color:var(--primary);font:inherit;font-weight:600;cursor:pointer}
@media print{.bz-pick-add,.bz-pick-drop{display:none}.bz-pick-input{border:0;padding:0}}
`;
/**
 * CSS của picker-kit: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function PickerKitStyles() { return styleEl('picker-kit', PICKER_KIT_CSS); }
