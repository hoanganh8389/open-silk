// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 12:49 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 4 — hộp thoại nhập liệu + ô nhập của open-ketoan về lõi (`@bizcity/web-shell/form-kit`):
//   Modal (chế độ xem trước rồi Sửa, Ctrl+S, Esc chỉ hộp trên cùng, "Ghi và thoát", khung chứng từ), Field, NumInput, dấu ? / !, useViewAgain, openNextInEdit.
//   Cùng props vẽ với open-ketoan (Modal 110 tệp, Field 60, NumInput 23, Money 25). Phần dính app thành chỗ cắm: ngăn hướng dẫn (onHelp), thu nhỏ xuống
//   thanh dưới (minimized / headRef / headExtra), báo lỗi tại ô khi bấm Ghi đang khoá (footBanner / onBlockedSave). Lõi không kéo lucide / router (ADR-0005).
// [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 (VFER-027 #883, VFER-028 #884) — Modal: `dirty` / `trackDirty` (Esc, bấm nền đi qua closeDecision; ✕ / Thoát hỏi khi `askOnClose`),
//   `bodyProps` / `bodyRef` / `footProps`, `buttonClass`, `className` / `maskClassName`, `titleWrap`, `isTopDialog` (thuộc tính `data-bz-dialog`). Chỉ thêm tham số tuỳ chọn (K1) (đóng góp)
import {
  Children, Fragment, isValidElement, useCallback, useEffect, useRef, useState,
  type HTMLAttributes, type InputHTMLAttributes, type ReactElement, type ReactNode, type Ref, type SyntheticEvent,
} from 'react';
import { closeDecision, type CloseVia } from './dialog-model.js';
import { confirmDialog } from './dialog-host.js';
import { useFormat, useT } from './i18n.js';
import { money, parseNum, price, type FormatOptions } from './format.js';
import { styleEl } from './style-el.js';

export { Money } from './data-grid.js';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ') || undefined;

// ---------- dấu nhỏ ----------

/**
 * Dấu ? nhỏ: rê chuột xem giải thích (thay dòng chữ giải thích dài trên màn). open-ketoan: `Hoi`.
 * @bizcity-role UIX
 */
export function HelpMark({ text }: { text: string }) {
  return <span className="bz-mark bz-mark-help" role="img" title={text} aria-label={text}>?</span>;
}
/**
 * Dấu ! nhỏ màu đỏ: lỗi / cảnh báo phụ, rê chuột xem chi tiết. open-ketoan: `CanhBao`.
 * @bizcity-role UIX
 */
export function WarnMark({ text }: { text: string }) {
  return <span className="bz-mark bz-mark-warn" role="img" title={text} aria-label={text}>!</span>;
}

// ---------- Field ----------

const REQ = /\s*\(\*\)$/;
/** Ô nhập có nhãn — cùng lớp với ô của FormScreen (`bz-field` / `bz-invalid` / `bz-field-error` / `bz-req`, CSS ở ScreenStyles). Nhãn kết thúc "(*)" hoặc `required` ⇒ dấu sao bắt buộc; `hint` / `tip` ⇒ dấu ? cạnh nhãn; `error` ⇒ viền đỏ + chữ dưới ô;
 *  `name` = tên trường gửi lên máy chủ (`data-field`) để app tô đỏ đúng ô khi máy chủ báo lỗi trường đó (open-ketoan: `truong`).
 * @bizcity-role UIX
 */
export function Field({ label, children, full, hint, tip, error, name, required, htmlFor }: {
  label: string; children?: ReactNode; full?: boolean; hint?: string; tip?: string; error?: string | null; name?: string; required?: boolean; htmlFor?: string;
}) {
  const { t } = useT();
  const req = required || REQ.test(label);
  const text = req ? label.replace(REQ, '') : label;
  const help = tip ?? hint;
  return (
    <div className={cx('bz-field', full && 'bz-field-full', error && 'bz-invalid')} title={help} data-field={name}>
      <label htmlFor={htmlFor}>{text}{req && <span className="bz-req" aria-label={t('form.required_mark')}>*</span>}{help && text.trim() ? <HelpMark text={help} /> : null}</label>
      {children}
      {error ? <p className="bz-field-error" role="alert">{error}</p> : null}
    </div>
  );
}

// ---------- NumInput ----------

/**
 * Chữ hiện trong ô số khi KHÔNG gõ: trống nếu null / 0 (blankZero), làm tròn `decimals` chữ số lẻ, dấu theo ngôn ngữ.
 * @bizcity-role UIX FND
 */
export function numText(value: number | null | undefined, decimals = 4, blankZero = true, format?: FormatOptions): string {
  if (value === null || value === undefined || (value === 0 && blankZero)) return '';
  return price(Math.round(value * 10 ** decimals) / 10 ** decimals, format); // kiem-tien: bỏ qua — chữ hiện trong ô số khi không gõ (hiển thị, cùng cách làm tròn của open-ketoan), không phải phép tính tiền ghi sổ
}
/**
 * Bấm ▲▼ (hoặc Ctrl + ↑ ↓): cộng `delta`, làm tròn, không âm trừ khi allowNegative.
 * @bizcity-role UIX FND
 */
export function numStep(value: number | null | undefined, delta: number, decimals = 4, allowNegative?: boolean): number {
  const n = Math.round(((value ?? 0) + delta) * 10 ** decimals) / 10 ** decimals;
  return allowNegative ? n : Math.max(0, n);
}
/**
 * Gõ vào ô số, đọc theo `format.locale` (mặc định kiểu Việt Nam): bỏ dấu trừ nếu không nhận số âm; trống ⇒ null. Trả về cả chữ (giữ nguyên chữ người dùng đang gõ) và số.
 * @bizcity-role UIX FND
 */
export function numTyped(raw: string, decimals = 4, allowNegative?: boolean, format?: FormatOptions): { text: string; value: number | null } {
  const text = allowNegative ? raw : raw.replace(/-/g, '');
  return { text, value: parseNum(text, decimals, format) }; // [2026-12-14 11:07 PM Johnny Chu - Chu Hoàng Anh] VFER-013 — đọc cùng kiểu số với chữ đang hiện
}

/**
 * Ô nhập số có số lẻ (đơn giá, số lượng): đang gõ thì giữ nguyên chữ người dùng gõ (gõ được "506.018,52"), rời ô mới định dạng lại.
 * Không nhận số âm (trừ khi allowNegative). Trống ⇒ onChange(null). `step` ⇒ nút ▲▼ (và Ctrl + ↑ ↓ trong ô).
 * @bizcity-role UIX FND
 */
export function NumInput({ value, onChange, decimals = 4, allowNegative, blankZero = true, step, className, format, ...rest }: {
  value: number | null | undefined; onChange: (v: number | null) => void; decimals?: number; allowNegative?: boolean; blankZero?: boolean;
  step?: number; format?: FormatOptions;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const { t } = useT();
  const [text, setText] = useState<string | null>(null);
  // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — không truyền `format` ⇒ lấy locale số / múi giờ từ I18nProvider (đóng góp)
  const f = useFormat(format);
  const shown = numText(value, decimals, blankZero, f);
  const bump = (d: number) => { setText(null); onChange(numStep(value, d, decimals, allowNegative)); };
  const input = <input {...rest} className={cx('bz-num-input', className)} inputMode="decimal" value={text ?? shown}
    onFocus={(e) => { setText(shown); rest.onFocus?.(e); }}
    onBlur={(e) => { setText(null); rest.onBlur?.(e); }}
    onKeyDown={(e) => { if (step && e.ctrlKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); bump(e.key === 'ArrowUp' ? step : -step); } rest.onKeyDown?.(e); }}
    onChange={(e) => { const r = numTyped(e.target.value, decimals, allowNegative, f); setText(r.text); onChange(r.value); }} />;
  if (!step || rest.disabled) return input;
  return (
    <span className="bz-num-step">
      {input}
      <span className="bz-num-step-btns">
        <button type="button" tabIndex={-1} title={t('form.step_up', { step })} aria-label={t('form.step_up', { step })} onClick={(e) => { e.stopPropagation(); bump(step); }}>▲</button>
        <button type="button" tabIndex={-1} title={t('form.step_down', { step })} aria-label={t('form.step_down', { step })} onClick={(e) => { e.stopPropagation(); bump(-step); }}>▼</button>
      </span>
    </span>
  );
}

// ---------- Modal: phần thuần (test được không cần DOM) ----------

function nodeText(n: ReactNode): string {
  if (n === null || n === undefined || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(nodeText).join('');
  if (isValidElement(n)) return nodeText((n.props as { children?: ReactNode }).children);
  return '';
}
/**
 * Định danh hướng dẫn của một hộp thoại: đường dẫn màn + phần tiêu đề trước " — ", bỏ các từ có chữ số (số phiếu, mã) để ổn định.
 * @bizcity-role UIX
 */
export function modalHelpKey(title: ReactNode, path: string, fallback: { key: string; label: string } = { key: 'hop-thoai', label: 'Hộp thoại' }): { key: string; label: string } {
  const head = nodeText(title).split(/\s[—–-]\s/)[0] ?? '';
  const label = head.split(/\s+/).filter((w) => w && !/\d/.test(w)).join(' ').trim();
  return { key: `modal:${path}#${label || fallback.key}`, label: label || fallback.label };
}

/**
 * Action resolved from a key press inside a modal: `close`, `save`, `edit` or null.
 * @bizcity-role CTR UIX
 */
export type ModalKey = 'close' | 'save' | 'edit' | null;
/**
 * Phím trong hộp thoại: Esc đóng; đang sửa thì Ctrl/⌘ + S = Ghi; đang xem thì F2 hoặc Enter (không ở nút / liên kết / ô nhiều dòng) = Sửa.
 * @bizcity-role UIX
 */
export function modalKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; inButtonOrText?: boolean }, locked: boolean): ModalKey {
  if (e.key === 'Escape') return 'close';
  if (!locked && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') return 'save';
  if (locked && (e.key === 'F2' || (e.key === 'Enter' && !e.inButtonOrText))) return 'edit';
  return null;
}
/** Đang XEM: có chặn thao tác này không. Không chặn: phần tử của hộp con mở chồng, phần tử được phép khi xem (thẻ, Hướng dẫn, liên kết, data-view-ok),
 *  phần tử không nhập liệu; với phím: Tab, Esc, Ctrl + C / A (chép, chọn chữ).
 * @bizcity-role UIX GRD
 */
export function blockInView(e: { type: string; key?: string; ctrlKey?: boolean; metaKey?: boolean }, at: { sameModal: boolean; viewOk: boolean; interactive: boolean }): boolean {
  if (!at.sameModal || at.viewOk || !at.interactive) return false;
  if (e.type === 'keydown') {
    const k = e.key ?? '';
    if (k === 'Tab' || k === 'Escape' || ((e.ctrlKey || e.metaKey) && (k === 'c' || k === 'a'))) return false;
  }
  return true;
}

/** Nút Sửa ở thanh công cụ gọi trước khi mở form: hộp thoại viewFirst mở kế tiếp vào thẳng chế độ sửa. Hết hạn sau 8 giây. */
let editIntentAt = 0;
/**
 * Mark that the next `viewFirst` `Modal` opened within 8 seconds should start in edit mode instead of view mode.
 * @bizcity-role UIX
 */
export function openNextInEdit(now: number = Date.now()) { editIntentAt = now; }
function takeEditIntent(now: number = Date.now()) { const hit = now - editIntentAt < 8000; editIntentAt = 0; return hit; }

/**
 * Tuple returned by `useViewAgain`: a counter and a callback that returns the `Modal` to view mode after saving.
 * @bizcity-role CTR UIX
 */
export type ViewAgain = readonly [number, () => void];
/**
 * Ghi xong bản ghi đã có: `const viewAgain = useViewAgain()`, truyền `<Modal viewAgain={viewAgain}>`, lưu xong gọi `viewAgain[1]()` thay cho onClose().
 * @bizcity-role UIX
 */
export function useViewAgain(): ViewAgain {
  const [n, setN] = useState(0);
  const back = useCallback(() => setN((x) => x + 1), []);
  return [n, back] as const;
}

/** Các nút ở chân form gắn data-view-ok (bóc các lớp <>…</>) — hiện cả khi hộp thoại đang xem. */
function keepInView(node: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  Children.toArray(node).forEach((c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ children?: ReactNode; 'data-view-ok'?: unknown }>;
    if (el.type === Fragment) out.push(...keepInView(el.props.children));
    else if (el.props['data-view-ok']) out.push(el);
  });
  return out;
}

const VIEW_OK = '[data-view-ok], [role="tab"], [role="tablist"], .bz-tabs, .bz-modal-help, a[href]';

// [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 — một quy ước "hộp trên cùng" cho hộp của lõi và hộp / ngăn của app (VFER-028) (đóng góp)
/**
 * Attribute an app dialog / sheet mask carries to share the keyboard with core `Modal` (whose `.bz-modal-mask` counts already). Value `"min"` = minimized, never on top.
 * @bizcity-role CTR UIX
 */
export const DIALOG_ATTR = 'data-bz-dialog';
const OPEN_DIALOG = `.bz-modal-mask:not(.bz-modal-min), [${DIALOG_ATTR}]:not([${DIALOG_ATTR}="min"])`;
/**
 * Whether `el` is the top open dialog mask: the last one in document order among core `Modal` masks (not minimized) and elements carrying `data-bz-dialog` (not `"min"`). Only that one takes Esc.
 * @bizcity-role UIX
 */
export function isTopDialog(el: Element | null, doc: Pick<Document, 'querySelectorAll'> | undefined = typeof document === 'undefined' ? undefined : document): boolean {
  if (!el || !doc) return false;
  const all = doc.querySelectorAll(OPEN_DIALOG);
  return all.length > 0 && all[all.length - 1] === el;
}

// [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 — ô nào tính là "đang sửa dữ liệu" (VFER-027; cùng luật Modal của open-ketoan S047-48 đợt 1) (đóng góp)
const EDITABLE = 'input, select, textarea, [contenteditable="true"]';
const NOT_AN_EDIT = '[data-no-dirty], [type="search"], [role="searchbox"], .bz-grid-filter, .bz-grid-picker';
/**
 * Whether an input / change event on `target` makes the dialog `box` dirty: an editable element of that dialog itself
 * (not a nested dialog), not a search box, grid filter row or picker, not inside `[data-no-dirty]`.
 * @bizcity-role UIX GRD
 */
export function isDialogEdit(target: Pick<Element, 'closest'> | null, box: Element | null): boolean {
  if (!target?.closest || !box || !target.closest(EDITABLE)) return false;
  if (target.closest(NOT_AN_EDIT)) return false;
  return target.closest('[role="dialog"], [role="alertdialog"]') === box;
}
/**
 * What a close request does to a `Modal`: `close`, `block` (Esc / backdrop while dirty: stay open, show the hint) or `ask`
 * (✕ / Exit while dirty and `askOnClose`). Same rule as `useDialogState` (`closeDecision`).
 * @bizcity-role UIX GRD
 */
export function modalCloseAction(dirty: boolean, via: CloseVia, opts: { askOnClose?: boolean } = {}): 'close' | 'block' | 'ask' {
  const d = closeDecision({ phase: dirty ? 'dirty' : 'ready', dirty }, via);
  return d === 'ask' && !opts.askOnClose ? 'close' : d;
}
const INTERACTIVE = 'input, select, textarea, button, label, [role="button"], [role="option"], [contenteditable="true"], [data-pick]';

/**
 * Voucher-style modal options: total amount shown large in the header, its label and the shortcut-key hint line.
 * @bizcity-role CTR UIX
 */
export interface VoucherFrame { total?: number | null; totalLabel?: string; keys?: string }
/**
 * Props of `Modal`: title, close handler, body and footer, size variants, view-first mode with edit actions, voucher frame, help button and keyboard selectors.
 * @bizcity-role CTR UIX
 */
export interface ModalProps {
  title: ReactNode; onClose: () => void; children?: ReactNode; footer?: ReactNode;
  /** Bản rộng cho phiếu có bảng nhiều cột. */ wide?: boolean;
  /** Hộp nhỏ, cao theo nội dung (khai báo vài ô). */ small?: boolean;
  /** Bản ghi đã có: mở ở chế độ XEM — ô nhập, nút trong thân bị khoá; chân hộp chỉ có Sửa / Thoát (+ viewActions + nút footer gắn data-view-ok). */
  viewFirst?: boolean; viewActions?: ReactNode; onEdit?: () => void;
  /** Từ useViewAgain: ghi xong gọi viewAgain[1]() ⇒ ở lại hộp, quay về chế độ xem (hoặc đóng nếu bấm "Ghi và thoát"). */
  viewAgain?: ViewAgain;
  /** Hộp thoại CHỨNG TỪ: gần toàn màn, tổng tiền chữ lớn góc trên phải, dòng phím tắt ở chân. */
  voucher?: VoucherFrame;
  /** Nút Hướng dẫn: app mở ngăn hướng dẫn của mình. Không truyền ⇒ không có nút. */
  onHelp?: (key: { key: string; label: string }) => void; helpKey?: string; helpPath?: string;
  /** Nút chính của chân hộp (Ghi) mà Ctrl + S bấm. Mặc định `.bz-btn-primary`; open-ketoan đưa `.btn-primary`. */ primarySelector?: string;
  /** Thêm phần tử được bấm khi đang xem / phần tử bị khoá khi đang xem (CSS selector của app). */ viewOk?: string; lockAlso?: string;
  /** Bấm Ghi (hoặc Ctrl + S) khi nút Ghi đang khoá: app giải thích vì sao (vd tô đỏ ô thiếu). */ onBlockedSave?: (btn: HTMLButtonElement) => void;
  /** Chỗ cắm ở chân, trước các nút (vd dải báo lỗi tại ô của app). */ footBanner?: ReactNode;
  /** Thu nhỏ xuống thanh dưới của app: ẩn bằng CSS, không gỡ — dữ liệu đang nhập còn nguyên. */ minimized?: boolean;
  /** Chỗ cắm ở đầu, trước nút ✕ (vd nút thu nhỏ). */ headExtra?: ReactNode; headRef?: (el: HTMLDivElement | null) => void;
  format?: FormatOptions;
  // [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 — các tham số tuỳ chọn dưới đây không truyền ⇒ hành vi như cũ (đóng góp)
  /** Form đang có dữ liệu chưa lưu (app tự biết). Esc / bấm nền khi đang sửa: không đóng, hiện lời nhắc. Có `dirty` thì bỏ qua `trackDirty`. */ dirty?: boolean;
  /** Lõi tự đánh dấu đang sửa khi có input / change trong thân hộp (trừ ô tìm, hàng lọc, hộp con, `[data-no-dirty]`); `viewAgain` xoá dấu. */ trackDirty?: boolean;
  /** ✕ / Thoát khi đang sửa: hỏi "Bỏ thay đổi?" bằng `confirmDialog` (cần `DialogHost`). Không bật ⇒ đóng ngay như cũ. */ askOnClose?: boolean;
  /** Thuộc tính / ref thêm cho thân và chân hộp (vd móc tô lỗi tại ô của app). Handler của app chạy sau handler của lõi. */
  bodyProps?: HTMLAttributes<HTMLDivElement>; bodyRef?: Ref<HTMLDivElement>; footProps?: HTMLAttributes<HTMLDivElement>;
  /** Lớp của các nút dựng sẵn (Sửa / Ghi và thoát = primary, Thoát = secondary). Mặc định `bz-btn bz-btn-primary` / `bz-btn`. */ buttonClass?: { primary?: string; secondary?: string };
  /** Lớp thêm vào hộp / lớp nền, giữ cùng lớp của lõi (vd app còn CSS theo `.modal` / `.modal-mask`). */ className?: string; maskClassName?: string;
  /** Tiêu đề xuống dòng, không cắt một dòng bằng dấu "…". */ titleWrap?: boolean;
}

// [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 — đang sửa: Esc / bấm nền không đóng (nhắc 4 giây), ✕ / Thoát hỏi khi askOnClose; lưu xong (viewAgain) hết đang sửa (đóng góp)
/** Đóng hộp có giữ dữ liệu đang sửa: `requestClose(via)` cho Esc / nền / ✕ / Thoát, `markEdit` gắn vào input / change của thân hộp, `held` > 0 khi đang hiện lời nhắc. */
function useCloseGuard(p: ModalProps, locked: boolean, viewSignal: number) {
  const { t } = useT();
  const tracked = useRef(false);
  const asking = useRef(false);
  const [held, setHeld] = useState(0);
  useEffect(() => { if (!held) return; const x = window.setTimeout(() => setHeld(0), 4000); return () => window.clearTimeout(x); }, [held]);
  useEffect(() => { tracked.current = false; }, [viewSignal]);
  const discard = () => {
    if (asking.current) return;
    asking.current = true;
    void confirmDialog({ title: t('dlg.discard_title'), body: t('dlg.discard_body'), confirmLabel: t('dlg.discard'), cancelLabel: t('dlg.keep_editing'), danger: true })
      .then((yes) => { asking.current = false; if (yes) p.onClose(); });
  };
  const requestClose = (via: CloseVia) => {
    const dirty = !locked && (p.dirty ?? (!!p.trackDirty && tracked.current));
    const act = modalCloseAction(dirty, via, { askOnClose: p.askOnClose });
    if (act === 'close') p.onClose();
    else if (act === 'block') setHeld(Date.now());
    else discard();
  };
  const markEdit = (e: SyntheticEvent) => {
    if (p.trackDirty && isDialogEdit(e.target as Element, (e.currentTarget as HTMLElement).closest('[role="dialog"]'))) tracked.current = true;
  };
  return { requestClose, markEdit, hint: held > 0 && !locked };
}

/** Lớp của lớp nền, hộp, tiêu đề và nút dựng sẵn: lớp lõi + cỡ hộp + lớp thêm của app (`maskClassName`, `className`, `titleWrap`, `buttonClass`). */
function modalLook(p: ModalProps, locked: boolean) {
  return {
    mask: cx('bz-modal-mask', p.minimized && 'bz-modal-min', p.maskClassName),
    box: boxClass(p, locked),
    title: cx('bz-modal-title', p.titleWrap && 'bz-modal-title-wrap'),
    primary: p.buttonClass?.primary ?? 'bz-btn bz-btn-primary',
    secondary: p.buttonClass?.secondary ?? 'bz-btn',
  };
}

/** Handler của lõi trước, của app sau (bỏ qua khi lõi đã chặn lan truyền). */
const both = <E extends SyntheticEvent>(ours: (e: E) => void, theirs?: (e: E) => void) => (e: E) => { ours(e); if (!e.isPropagationStopped()) theirs?.(e); };
/** Lớp của hộp: cỡ (rộng / nhỏ / chứng từ), đang xem, lớp thêm của app. */
function boxClass(p: ModalProps, locked: boolean) {
  const big = !!(p.wide || p.voucher);
  return cx('bz-modal', big && 'bz-modal-wide', !big && p.small && 'bz-modal-small', p.voucher && 'bz-modal-voucher', locked && 'bz-modal-locked', p.className);
}
/** Thuộc tính của `.bz-modal-foot`: footProps của app + bắt bấm của lõi trước. */
function footAttrs(fp: HTMLAttributes<HTMLDivElement> = {}, ours: (e: SyntheticEvent) => void): HTMLAttributes<HTMLDivElement> {
  return { ...fp, className: cx('bz-modal-foot', fp.className), onClickCapture: both(ours, fp.onClickCapture) };
}
/** Thuộc tính của `.bz-modal-body`: bodyProps của app + ref + chặn khi đang xem + đánh dấu đang sửa. */
function bodyAttrs(bp: HTMLAttributes<HTMLDivElement> = {}, ref: Ref<HTMLDivElement> | undefined, guard: (e: SyntheticEvent) => void, markEdit: (e: SyntheticEvent) => void): HTMLAttributes<HTMLDivElement> & { ref: (el: HTMLDivElement | null) => void } {
  const setRef = (el: HTMLDivElement | null) => { if (typeof ref === 'function') ref(el); else if (ref) (ref as { current: HTMLDivElement | null }).current = el; };
  return {
    ...bp, className: cx('bz-modal-body', bp.className), ref: setRef,
    onClickCapture: both(guard, bp.onClickCapture), onMouseDownCapture: both(guard, bp.onMouseDownCapture), onKeyDownCapture: both(guard, bp.onKeyDownCapture),
    onPasteCapture: both(guard, bp.onPasteCapture), onDropCapture: both(guard, bp.onDropCapture), onCutCapture: both(guard, bp.onCutCapture),
    onInputCapture: both(markEdit, bp.onInputCapture), onChangeCapture: both(markEdit, bp.onChangeCapture),
  };
}

/**
 * Hộp thoại nhập liệu của lõi (cùng hành vi Modal open-ketoan).
 * @bizcity-role UIX
 */
export function Modal(p: ModalProps) {
  const { t } = useT(); const fmt = useFormat(p.format); // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — không truyền `format` ⇒ ngữ cảnh (đóng góp)
  const { title, onClose, footer, viewFirst, viewAgain, voucher } = p;
  const primary = p.primarySelector ?? '.bz-btn-primary';
  const [locked, setLocked] = useState(() => Boolean(viewFirst) && !takeEditIntent());
  // bấm vào ô đang khoá: nhắc "bấm Sửa", nháy nút Sửa
  const [nudge, setNudge] = useState(0);
  useEffect(() => { if (!nudge) return; const x = window.setTimeout(() => setNudge(0), 2500); return () => window.clearTimeout(x); }, [nudge]);
  const viewSignal = viewAgain?.[0] ?? 0;
  const closeAfterSave = useRef(false);
  useEffect(() => { if (!viewSignal) return; if (closeAfterSave.current) { closeAfterSave.current = false; onClose(); } else setLocked(true); }, [viewSignal]); // eslint-disable-line react-hooks/exhaustive-deps
  const mask = useRef<HTMLDivElement>(null);
  const foot = (q: string) => mask.current?.querySelector<HTMLButtonElement>(`.bz-modal-foot ${q}`) ?? null;
  const pressSave = (andClose: boolean) => {
    const btn = foot(`${primary}:not(:disabled):not(.bz-save-close)`);
    const off = foot(`${primary}:disabled:not(.bz-save-close)`);
    if (btn) { btn.click(); if (andClose) closeAfterSave.current = true; return true; }
    if (off) { p.onBlockedSave?.(off); return true; }
    return false;
  };
  const edit = () => { setLocked(false); p.onEdit?.(); };
  const { requestClose, markEdit, hint } = useCloseGuard(p, locked, viewSignal); const look = modalLook(p, locked); // [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 (đóng góp)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // hộp thoại lồng nhau: chỉ hộp trên cùng (đang hiện) nhận phím — cùng quy ước data-bz-dialog với hộp / ngăn của app
      if (!isTopDialog(mask.current)) return;
      const tg = e.target as HTMLElement | null;
      const act = modalKey({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, inButtonOrText: !!tg?.closest?.('button, a, textarea') }, locked);
      if (act === 'close') requestClose('escape');
      else if (act === 'save') { if (pressSave(false)) e.preventDefault(); }
      else if (act === 'edit') { e.preventDefault(); edit(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, locked, p.dirty, p.trackDirty, p.askOnClose]); // eslint-disable-line react-hooks/exhaustive-deps
  const guard = (e: SyntheticEvent) => {
    if (!locked) return;
    const tg = e.target as HTMLElement;
    const box = (e.currentTarget as HTMLElement).closest('.bz-modal');
    const k = e as unknown as KeyboardEvent;
    const block = blockInView({ type: e.type, key: k.key, ctrlKey: k.ctrlKey, metaKey: k.metaKey }, {
      sameModal: (e.currentTarget as HTMLElement).contains(tg) && tg.closest('.bz-modal') === box,
      viewOk: !!tg.closest(p.viewOk ? `${VIEW_OK}, ${p.viewOk}` : VIEW_OK),
      interactive: !!tg.closest(p.lockAlso ? `${INTERACTIVE}, ${p.lockAlso}` : INTERACTIVE),
    });
    if (!block) return;
    e.preventDefault(); e.stopPropagation();
    if (e.type === 'mousedown') setNudge(Date.now());
  };
  const help = () => p.onHelp?.(p.helpKey ? { key: p.helpKey, label: modalHelpKey(title, '').label } : modalHelpKey(title, p.helpPath ?? (typeof window === 'undefined' ? '' : window.location.pathname), { key: 'hop-thoai', label: t('modal.dialog') }));
  const totalLabel = voucher?.totalLabel ?? t('modal.total');
  return (
    <div className={look.mask} ref={mask} onMouseDown={(e) => { if (e.target === e.currentTarget) requestClose('backdrop'); }}>
      <div className={look.box} role="dialog" aria-modal="true" aria-label={nodeText(title) || undefined}>
        <div className="bz-modal-head" ref={p.headRef}>
          <span className={look.title}>{title}</span>
          {locked && <span className="bz-badge bz-badge-info bz-modal-viewing">{t('modal.viewing')}</span>}
          {voucher && voucher.total !== undefined && <span className="bz-modal-total" title={totalLabel}><small>{totalLabel}</small><b>{money(voucher.total ?? 0, fmt)}</b></span>}
          {p.onHelp && <button type="button" className="bz-modal-help" data-view-ok onClick={help} title={t('modal.help_title')}>? {t('ui.help')}</button>}
          {p.headExtra}
          <button type="button" className="bz-modal-x" data-view-ok onClick={() => requestClose('button')} aria-label={t('ui.close')} title={t('modal.close_title')}>✕</button>
        </div>
        <div {...bodyAttrs(p.bodyProps, p.bodyRef, guard, markEdit)}>{p.children}</div>
        {voucher && <div className="bz-modal-keys">{voucher.keys ?? t('modal.keys')}</div>}
        <div {...footAttrs(p.footProps, (e) => { if ((e.target as HTMLElement).closest?.(`${primary}:not(.bz-save-close)`)) closeAfterSave.current = false; })}>
          {p.footBanner}
          {hint && <span className="bz-modal-nudge bz-modal-dirty" role="status">{t('modal.dirty_hint')}</span>}
          {locked ? <>
            {p.viewActions}{keepInView(footer)}
            {nudge > 0 && <span className="bz-modal-nudge" role="status">{t('modal.edit_hint')}</span>}
            <button key={nudge} type="button" className={cx(look.primary, nudge > 0 && 'bz-blink')} onClick={edit} autoFocus title={t('modal.edit_title')}>{t('modal.edit')}</button>
            <button type="button" className={look.secondary} onClick={() => requestClose('button')}>{t('modal.exit')}</button>
          </> : <>
            {viewFirst && viewAgain && <button type="button" className={cx(look.primary, 'bz-save-close')} title={t('modal.save_close_title')} onClick={() => pressSave(true)}>{t('modal.save_close')}</button>}
            {footer}
          </>}
        </div>
      </div>
    </div>
  );
}

// [2026-12-08 12:49 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 4 — CSS chỉ đọc token, lớp `bz-` riêng của form-kit (L-99: không trùng hằng khác)
/**
 * CSS string for the form kit: help / warning marks, number inputs with steppers, and modal dialog layout.
 * @bizcity-role UIX
 */
export const FORM_KIT_CSS = `
.bz-field-full{grid-column:1/-1}
.bz-mark{display:inline-flex;margin-left:var(--space-1);vertical-align:middle;align-items:center;justify-content:center;width:14px;height:14px;border-radius:50%;font-size:10px;font-weight:700;line-height:1;cursor:help;flex:none}
.bz-mark-help{border:1px solid var(--border-strong);color:var(--muted-foreground)}
.bz-mark-warn{background:var(--destructive);color:var(--primary-foreground)}
.bz-num-input{height:var(--control-sm);padding:0 var(--space-2);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground);font:inherit;min-width:0;text-align:right;font-variant-numeric:tabular-nums}
.bz-num-step{display:inline-flex;align-items:stretch;min-width:0}
.bz-num-step .bz-num-input{flex:1;border-top-right-radius:0;border-bottom-right-radius:0}
.bz-num-step-btns{display:flex;flex-direction:column}
.bz-num-step-btns button{flex:1;padding:0 var(--space-1);border:1px solid var(--input);border-left:0;background:var(--muted);color:var(--muted-foreground);font-size:8px;line-height:1;cursor:pointer}
.bz-num-step-btns button:first-child{border-top-right-radius:var(--radius-sm);border-bottom:0}
.bz-num-step-btns button:last-child{border-bottom-right-radius:var(--radius-sm)}
.bz-modal-mask{position:fixed;inset:0;z-index:60;background:var(--overlay);display:flex;align-items:center;justify-content:center;padding:var(--space-4)}
.bz-modal-min{display:none}
.bz-modal{background:var(--card);color:var(--foreground);border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow);display:grid;grid-template-rows:auto 1fr auto auto;width:min(880px,100%);max-height:calc(100vh - 2*var(--space-4))}
.bz-modal-wide{width:min(1280px,100%)}
.bz-modal-small{width:min(680px,100%)}
.bz-modal-voucher{width:100%;height:100%;max-height:none}
.bz-modal-head{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-3) var(--space-4);border-bottom:1px solid var(--border);font-weight:600}
.bz-modal-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bz-modal-title-wrap{white-space:normal;overflow-wrap:anywhere}
.bz-modal-total{display:flex;flex-direction:column;align-items:flex-end;line-height:1.1}
.bz-modal-total small{font-size:var(--fs-xs);font-weight:400;color:var(--muted-foreground)}
.bz-modal-total b{font-size:var(--fs-2xl);color:var(--primary);font-variant-numeric:tabular-nums}
.bz-modal-help,.bz-modal-x{height:var(--control-sm);padding:0 var(--space-2);border:0;background:none;color:var(--muted-foreground);font:inherit;cursor:pointer;border-radius:var(--radius-sm)}
.bz-modal-help:hover,.bz-modal-x:hover{background:var(--muted);color:var(--foreground)}
.bz-modal-body{overflow:auto;padding:var(--space-4);display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--space-3);align-content:start}
.bz-modal-body>:not(.bz-field){grid-column:1/-1}
.bz-modal-locked .bz-modal-body input,.bz-modal-locked .bz-modal-body select,.bz-modal-locked .bz-modal-body textarea{background:var(--muted);cursor:default}
.bz-modal-keys{padding:var(--space-1) var(--space-4);font-size:var(--fs-xs);color:var(--muted-foreground);border-top:1px solid var(--border)}
.bz-modal-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:var(--space-2);padding:var(--space-3) var(--space-4);border-top:1px solid var(--border)}
.bz-modal-nudge{margin-right:auto;font-size:var(--fs-sm);color:var(--warning)}
.bz-blink{animation:bz-blink .5s ease-in-out 3}
@keyframes bz-blink{50%{box-shadow:0 0 0 4px var(--primary-soft)}}
@media (max-width:640px){.bz-modal-mask{padding:0}.bz-modal{width:100%;height:100%;max-height:none;border-radius:0}.bz-modal-body{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){.bz-blink{animation:none}}
@media print{.bz-modal-mask{position:static;background:none;padding:0}.bz-modal{box-shadow:none;border:0}.bz-modal-help,.bz-modal-x,.bz-modal-foot,.bz-modal-keys{display:none}}
`;
/**
 * CSS của form-kit: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function FormKitStyles() { return styleEl('form-kit', FORM_KIT_CSS); }
