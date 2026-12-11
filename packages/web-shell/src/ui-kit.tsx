// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 12:00 AM Johnny Chu - Chu Hoàng Anh] M2 S003-12 — ui-kit của Open Silk (`@bizcity/web-shell/ui-kit`): token một nguồn + thành phần chung theo
//   bizcity_ux@1 §4 — bốn trạng thái (R-UX-5), lỗi message / hint / help_code (R-UX-6), xác nhận nói hậu quả + gõ lại (R-UX-7), nút khoá nói vì sao + cách mở
//   (R-UX-8), thông báo ngắn (R-UX-9), Esc đóng sheet (R-UX-10). Gói riêng `@bizcity/ui-kit` (PHASE-005 10-GOI) do lane R tạo, chuyển tiếp về đường này.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type RefObject } from 'react';
import { TOKENS_CSS } from './ui-kit-tokens.js';
import { UI_KIT_CSS } from './ui-kit-css.js';
import { styleEl } from './style-el.js';
import { shellT, type ShellT } from './i18n-core.js';
import { useT } from './i18n.js';

export { TOKENS_CSS, TOKEN_NAMES, ACCENTS } from './ui-kit-tokens.js';
export { UI_KIT_CSS } from './ui-kit-css.js';

// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — chữ ui-kit đi qua khoá `shell` (`uiText(t)`); không truyền `text` ⇒ theo ngôn ngữ của I18nProvider (mặc định tiếng Việt)
/**
 * Chữ hiển thị theo một hàm dịch.
 * @bizcity-role UIX
 */
export function uiText(t: ShellT) {
  return {
    loading: t('state.loading'), empty: t('state.empty'), error: t('ui.error'), denied: t('ui.denied'),
    hint: t('ui.hint'), code: t('ui.code'), request: t('ui.request'), close: t('ui.close'), cancel: t('common.cancel'), confirm: t('ui.confirm'),
    typeToConfirm: (w: string) => t('ui.type_to_confirm', { word: w }), page: (p: number, n: number) => t('ui.page', { page: p, total: n }),
    prev: t('ui.prev'), next: t('ui.next'), search: t('common.search'),
    refresh: t('ui.refresh'), refreshTitle: t('ui.refresh_title'), print: t('ui.print'), printTitle: t('ui.print_title'), help: t('ui.help'), about: t('ui.about'),
  };
}
/**
 * Chữ hiển thị tiếng Việt; app vẫn đổi chữ được bằng cách truyền `text` (R-WEB-11).
 * @bizcity-role UIX
 */
export const UI_TEXT = uiText(shellT);
type Text = typeof UI_TEXT;

/**
 * Join the truthy class names into one space-separated string.
 * @bizcity-role UIX FND
 */
export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

/**
 * Gắn token (tuỳ chọn — app đã có tokens.css thì bỏ) và CSS thành phần. Một lần mỗi trang.
 * @bizcity-role UIX
 */
export function UiKitStyles({ tokens = true }: { tokens?: boolean }) {
  // <style>{chuỗi}</style> bị React thoát " thành &quot; khi render máy chủ ⇒ hỏng font-family; chèn chuỗi HẰNG của gói như dashboard-css (không phải dữ liệu người dùng)
  // [2026-12-01 09:04 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-99 — qua styleEl (một chỗ chèn <style>, không thoát ký tự khi render máy chủ)
  return styleEl('ui-kit', (tokens ? TOKENS_CSS : '') + UI_KIT_CSS);
}

/**
 * Props of `Btn`: native button attributes plus `tone`, `size` and `busy`.
 * @bizcity-role CTR UIX
 */
export type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'default' | 'primary' | 'danger' | 'ghost'; size?: 'sm' | 'md'; busy?: boolean };
/**
 * Button with `tone` (default, primary, danger, ghost), `size` (`sm` / `md`) and `busy` state that disables it and sets `aria-busy`.
 * @bizcity-role UIX
 */
export function Btn({ tone = 'default', size = 'md', busy, disabled, className, type = 'button', children, ...rest }: BtnProps) {
  return <button type={type} {...rest} disabled={disabled || busy} aria-busy={busy || undefined}
    className={cx('bz-btn', tone !== 'default' && `bz-btn-${tone}`, size === 'sm' && 'bz-btn-sm', className)}>{children}</button>;
}

/**
 * R-UX-8: nút bị khoá luôn nói vì sao và cách mở.
 * @bizcity-role UIX GRD
 */
export function Locked({ label, why, how }: { label: ReactNode; why: string; how: string }) {
  return <span className="bz-locked"><Btn disabled title={`${why} ${how}`}>{label}</Btn><small>{why} {how}</small></span>;
}

/**
 * Inline status badge (`bz-badge`) with an optional `success`, `warning`, `danger` or `info` tone.
 * @bizcity-role UIX
 */
export function Badge({ tone, children }: { tone?: 'success' | 'warning' | 'danger' | 'info'; children?: ReactNode }) {
  return <span className={cx('bz-badge', tone && `bz-badge-${tone}`)}>{children}</span>;
}

/**
 * Toggle chip button whose `on` prop sets `aria-pressed`.
 * @bizcity-role UIX
 */
export function Chip({ on, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return <button type="button" {...rest} className="bz-chip" aria-pressed={!!on}>{children}</button>;
}

/** `text` do app truyền thắng; không có ⇒ chữ theo ngôn ngữ của provider. */
function useText(text?: Text): Text {
  const { t } = useT();
  return text ?? (t === shellT ? UI_TEXT : uiText(t));
}

/**
 * Search input with a magnifier icon that reports each change via `onChange`, with translated default placeholder and label.
 * @bizcity-role UIX
 */
export function Search({ value, onChange, placeholder, label, text: text0 }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string; text?: Text }) {
  const text = useText(text0);
  return <label className="bz-search"><span aria-hidden="true">⌕</span>
    <input type="search" value={value} placeholder={placeholder ?? text.search} aria-label={label ?? placeholder ?? text.search} onChange={(e) => onChange(e.target.value)} /></label>;
}

/**
 * Tab list of buttons with optional count badges, marking the selected `value` and calling `onChange` with the tab id.
 * @bizcity-role UIX
 */
export function Tabs({ items, value, onChange }: { items: { id: string; label: string; count?: number }[]; value: string; onChange: (id: string) => void }) {
  return <div className="bz-tabs" role="tablist">{items.map((t) => (
    <button key={t.id} type="button" role="tab" aria-selected={t.id === value} onClick={() => onChange(t.id)}>
      {t.label}{t.count != null && <span className="bz-n">{t.count}</span>}</button>))}</div>;
}

/**
 * Plain card container rendered as a `section.bz-card` around its children.
 * @bizcity-role UIX
 */
export function Card({ children }: { children?: ReactNode }) { return <section className="bz-card">{children}</section>; }

/**
 * Previous / next pager showing `page` of `total`; renders nothing when there is only one page.
 * @bizcity-role UIX
 */
export function Pager({ page, total, onPage, text: text0 }: { page: number; total: number; onPage: (p: number) => void; text?: Text }) {
  const text = useText(text0);
  if (total <= 1) return null;
  return <nav className="bz-pager" aria-label={text.page(page, total)}>
    <Btn size="sm" disabled={page <= 1} aria-label={text.prev} onClick={() => onPage(page - 1)}>‹</Btn>
    <span>{text.page(page, total)}</span>
    <Btn size="sm" disabled={page >= total} aria-label={text.next} onClick={() => onPage(page + 1)}>›</Btn></nav>;
}

/**
 * Lỗi theo phong bì lõi / R-ERROR-UX.
 * @bizcity-role CTR UIX
 */
export type UiError = { message: string; hint?: string; help_code?: string; code?: string; requestId?: string };

/**
 * R-UX-5: một khối luôn ở một trong bốn trạng thái; rỗng có lý do + nút làm tiếp; lỗi có cách sửa (R-UX-6).
 * @bizcity-role UIX
 */
export function State({ kind, title, desc, error, action, text: text0 }: {
  kind: 'loading' | 'empty' | 'error' | 'denied'; title?: string; desc?: ReactNode; error?: UiError; action?: ReactNode; text?: Text;
}) {
  const text = useText(text0);
  if (kind === 'loading') return <div className="bz-state" role="status" aria-busy="true"><span className="bz-skeleton" /><span className="bz-skeleton" /><span>{title ?? text.loading}</span></div>;
  const head = title ?? (kind === 'error' ? error?.message ?? text.error : kind === 'denied' ? text.denied : text.empty);
  return <div className={cx('bz-state', `bz-state-${kind}`)} role={kind === 'error' ? 'alert' : undefined}>
    <h4>{head}</h4>
    {desc && <p>{desc}</p>}
    {error?.hint && <p className="bz-hint">{text.hint} {error.hint}</p>}
    {(error?.help_code || error?.code || error?.requestId) && <code>
      {[error.help_code ?? error.code, error.requestId && `${text.request} ${error.requestId}`].filter(Boolean).join(' · ')}</code>}
    {action}</div>;
}

// [2026-12-07 11:54 PM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 1 — chuyển Loading / ErrorBox / Empty của open-ketoan (221 · 219 · 63 chỗ dùng) về lõi:
//   cùng tên, cùng props, vẽ bằng State; lỗi đọc qua MỘT hàm toUiError (chuỗi, phong bì lõi, ApiError của app) thay cho bộ chuẩn hoá riêng từng màn.
type ErrLike = { message?: unknown; hint?: unknown; help_code?: unknown; helpCode?: unknown; code?: unknown; requestId?: unknown; details?: unknown };
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
/**
 * Mọi thứ ném ra ⇒ UiError (message · hint · help_code · code · requestId). Rỗng ⇒ null (không vẽ gì).
 * @bizcity-role UIX
 */
export function toUiError(e: unknown): UiError | null {
  if (e == null || e === false || e === '') return null;
  if (typeof e === 'string') return { message: e };
  if (typeof e !== 'object') return { message: String(e) };
  const x = e as ErrLike;
  const d = (x.details && typeof x.details === 'object' && !Array.isArray(x.details) ? x.details : {}) as ErrLike & { remedy?: { hint?: unknown } };
  const issues = Array.isArray(x.details) ? x.details.map((i) => str(i) ?? str((i as ErrLike)?.message)).filter(Boolean) : [];
  const base = str(x.message) ?? str(x.code);
  if (!base) return null;
  const message = issues.length ? `${base}: ${issues.join('; ')}` : base;
  const hint = str(x.hint) ?? str(d.remedy?.hint) ?? str(d.hint);
  const help_code = str(x.help_code) ?? str(x.helpCode) ?? str(d.help_code);
  const code = str(x.code); const requestId = str(x.requestId);
  return { message, ...(hint ? { hint } : {}), ...(help_code ? { help_code } : {}), ...(code ? { code } : {}), ...(requestId ? { requestId } : {}) };
}

/**
 * Đang tải (tên và props như open-ketoan `Loading`).
 * @bizcity-role UIX
 */
export function Loading({ text }: { text?: string }) { return <State kind="loading" title={text} />; }

/**
 * Lỗi: rỗng ⇒ không vẽ; có ⇒ câu + gợi ý + mã. `fix` = nút sửa nhanh của app (vd SuaNhanhLoi của open-ketoan), nhận lỗi đã chuẩn hoá.
 * @bizcity-role UIX
 */
export function ErrorBox({ error, fix, action }: { error: unknown; fix?: (e: UiError) => ReactNode; action?: ReactNode }) {
  const e = toUiError(error);
  if (!e) return null;
  return <State kind="error" error={e} action={(fix || action) && <>{fix?.(e)}{action}</>} />;
}

/**
 * Trống có hình + một câu + nút làm tiếp (`actions`), như open-ketoan `Empty`; hình chỉ dùng token.
 * @bizcity-role UIX
 */
export function Empty({ text, desc, actions, labels }: { text?: string; desc?: ReactNode; actions?: ReactNode; labels?: Text }) {
  const words = useText(labels);
  const art = <svg className="bz-empty-art" width="72" height="60" viewBox="0 0 72 60" aria-hidden="true">
    <rect className="bz-ea-box" x="10" y="14" width="52" height="40" rx="5" /><path className="bz-ea-line" d="M10 22h52" />
    <rect className="bz-ea-bar" x="18" y="29" width="22" height="3" rx="1.5" /><rect className="bz-ea-bar" x="18" y="36" width="34" height="3" rx="1.5" />
    <rect className="bz-ea-bar" x="18" y="43" width="16" height="3" rx="1.5" />
    <circle className="bz-ea-dot" cx="56" cy="14" r="9" /><path className="bz-ea-plus" d="M56 10v8M52 14h8" /></svg>;
  return <div className="bz-state bz-state-empty">{art}<h4>{text ?? words.empty}</h4>{desc && <p>{desc}</p>}
    {actions && <div className="bz-empty-actions">{actions}</div>}</div>;
}

// [2026-12-08 12:12 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 2 — PageHeader của open-ketoan (155 tệp, title 182 · code 173 · helpKey 150 · subtitle 146)
//   về lõi: cùng props vẽ; phần dính app (tải lại số liệu, in, mở hướng dẫn, nút riêng) thành chỗ cắm — lõi không kéo react-query / router (ADR-0005).
/**
 * Tiêu đề trang: tên + mã chức năng + mô tả rê chuột (i) + dòng ghi chú theo dữ liệu + nút. Làm mới / In / Hướng dẫn chỉ hiện khi app đưa hàm vào.
 * @bizcity-role UIX
 */
// [2026-12-10 06:24 PM Johnny Chu - Chu Hoàng Anh] S046-9 #593 — móc ổn định cho app: mỗi nút sẵn có một lớp (bz-page-refresh / -print / -help), extra trong bz-page-extra, className cho đầu trang;
//   app ẩn / đổi kiểu nút theo lớp, không phải khớp title đã dịch. Không đổi hành vi.
export function PageHeader({ title, code, subtitle, note, actions, extra, orgName, onRefresh, refreshing, onPrint, onHelp, labels, className }: {
  title: string; code?: string; subtitle?: string; note?: ReactNode; actions?: ReactNode;
  /** Nút đứng sau In / Hướng dẫn (vd "Khôi phục dữ liệu chuẩn" của open-ketoan). */ extra?: ReactNode;
  /** Tên đơn vị — chỉ hiện khi in. */ orgName?: string;
  onRefresh?: () => void; refreshing?: boolean; /** true ⇒ window.print(). */ onPrint?: true | (() => void); onHelp?: () => void; labels?: Text;
  /** Lớp thêm cho thẻ đầu trang — app khoanh luật CSS theo màn. */ className?: string;
}) {
  const text = useText(labels);
  const print = onPrint === true ? () => window.print() : onPrint;
  return <header className={cx('bz-page-head', className)}>
    {orgName && <div className="bz-print-org">{orgName}</div>}
    <div className="bz-page-title">
      <h1>{title}</h1>
      {code && <span className="bz-page-code">{code}</span>}
      {subtitle && <span className="bz-page-info" role="img" title={subtitle} aria-label={`${text.about}: ${subtitle}`}>i</span>}
      {note && <p className="bz-page-note">{note}</p>}
    </div>
    <div className="bz-page-actions">
      {onRefresh && <Btn className="bz-page-refresh" onClick={onRefresh} title={text.refreshTitle} data-refreshing={refreshing ? "" : undefined}>
        <span className={cx('bz-page-ico', refreshing && 'bz-spin')} aria-hidden="true">⟳</span> {text.refresh}</Btn>}
      {actions}
      {print && <Btn className="bz-page-print" onClick={print} title={text.printTitle}><span className="bz-page-ico" aria-hidden="true">⎙</span> {text.print}</Btn>}
      {onHelp && <Btn className="bz-page-help" onClick={onHelp}><span className="bz-page-ico" aria-hidden="true">?</span> {text.help}</Btn>}
      {extra != null && extra !== false && <span className="bz-page-extra">{extra}</span>}
    </div>
  </header>;
}

/**
 * Toast message with `ok` (status) or `err` (alert) tone.
 * @bizcity-role UIX
 */
export function Toast({ tone = 'ok', children }: { tone?: 'ok' | 'err'; children?: ReactNode }) {
  return <div className={cx('bz-toast', tone === 'err' && 'bz-toast-err')} role={tone === 'err' ? 'alert' : 'status'}>{children}</div>;
}

// [2026-12-09 09:32 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2a — MỘT hành vi cho mọi sheet / lớp phủ (ui-kit Sheet và SheetFrame của web-shell): Esc đóng (trừ khi đang bận), khoá cuộn trang, đưa con trỏ vào ô nhập đầu.
//   Trước: SheetFrame tự viết ba việc này; ui-kit Sheet chỉ có Esc (không khoá cuộn, không đưa con trỏ vào ô đầu).
/**
 * Ô nhập đầu tiên nhận con trỏ khi sheet mở.
 * @bizcity-role UIX
 */
export const FIRST_FIELD = 'input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])';
/**
 * Khoá cuộn trang; trả hàm mở lại về đúng giá trị cũ (sheet lồng nhau mở / đóng theo thứ tự).
 * @bizcity-role UIX
 */
export function lockScroll(body: { style: { overflow: string } } | null | undefined): () => void {
  if (!body) return () => {};
  const prev = body.style.overflow; body.style.overflow = 'hidden';
  return () => { body.style.overflow = prev; };
}
/**
 * Đưa con trỏ vào ô nhập đầu trong `root`; trả true khi có ô.
 * @bizcity-role UIX
 */
export function focusFirstField(root: { querySelector(sel: string): { focus(): void } | null } | null | undefined): boolean {
  const el = root?.querySelector(FIRST_FIELD);
  if (!el) return false;
  el.focus(); return true;
}
/**
 * Hành vi chung của sheet: Esc · khoá cuộn · con trỏ vào ô đầu (khi mở).
 * @bizcity-role UIX
 */
export function useSheetBehavior(open: boolean, onClose: () => void, opts: { busy?: boolean; root?: RefObject<{ querySelector(sel: string): { focus(): void } | null } | null> } = {}): void {
  useEsc(open && !opts.busy, onClose);
  useEffect(() => (open && typeof document !== 'undefined' ? lockScroll(document.body) : undefined), [open]);
  useEffect(() => { if (open) focusFirstField(opts.root?.current); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
}

function useEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
}

/**
 * Sheet trượt phải (FormSheet): tiêu đề = động từ + đối tượng, lỗi trong sheet, thanh nút cố định, Esc đóng (không đóng khi đang lưu).
 * @bizcity-role UIX
 */
export function Sheet({ open, title, onClose, error, busy, footer, children, text: text0 }: {
  open: boolean; title: string; onClose: () => void; error?: string | null; busy?: boolean; footer?: ReactNode; children?: ReactNode; text?: Text;
}) {
  const text = useText(text0);
  // [2026-12-09 09:32 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2a — Sheet dùng hành vi chung (thêm khoá cuộn + con trỏ vào ô đầu)
  const root = useRef<HTMLElement>(null);
  useSheetBehavior(open, onClose, { busy, root });
  if (!open) return null;
  return <div className="bz-overlay" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section ref={root} className="bz-panel" role="dialog" aria-modal="true" aria-label={title} aria-busy={busy || undefined}>
      <header><h3>{title}</h3><Btn tone="ghost" size="sm" aria-label={text.close} disabled={busy} onClick={onClose}>✕</Btn></header>
      <div className="bz-body">{children}</div>
      <footer>{error && <span className="bz-err" role="alert">{error}</span>}{footer}</footer>
    </section></div>;
}

/**
 * R-UX-7: xác nhận thao tác rủi ro nói HẬU QUẢ; rủi ro cao ⇒ phải gõ lại `typeToConfirm` mới bật nút.
 * @bizcity-role UIX GRD
 */
export function Confirm({ open, title, consequence, confirmLabel, typeToConfirm, danger = true, busy, onConfirm, onCancel, text: text0 }: {
  open: boolean; title: string; consequence: ReactNode; confirmLabel?: string; typeToConfirm?: string; danger?: boolean; busy?: boolean;
  onConfirm: () => void; onCancel: () => void; text?: Text;
}) {
  const text = useText(text0);
  const [typed, setTyped] = useState('');
  useEsc(open && !busy, onCancel);
  useEffect(() => { if (!open) setTyped(''); }, [open]);
  if (!open) return null;
  const ready = !typeToConfirm || typed.trim() === typeToConfirm;
  return <div className="bz-overlay bz-overlay-center">
    <section className="bz-panel bz-dialog" role="alertdialog" aria-modal="true" aria-label={title}>
      <header><h3>{title}</h3></header>
      <div className="bz-body"><p>{consequence}</p>
        {typeToConfirm && <label>{text.typeToConfirm(typeToConfirm)}<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></label>}</div>
      <footer><Btn disabled={busy} onClick={onCancel}>{text.cancel}</Btn>
        <Btn tone={danger ? 'danger' : 'primary'} busy={busy} disabled={!ready} onClick={onConfirm}>{confirmLabel ?? text.confirm}</Btn></footer>
    </section></div>;
}

// [2026-12-01 06:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — mã ghép 4 chữ số kiểu Bluetooth (chủ 2026-12-01): một thành phần cho chuyển chủ (c3) và ghép cặp
//   hai ứng dụng (k2b). PinDisplay ở bên MỜI (mã to + hạn), PinInput ở bên kia (4 ô số, dán 4 số được, mã điện thoại tự điền). Thành phần không giữ, không gửi mã.
/**
 * Number of digits in a pairing PIN (4).
 * @bizcity-role UIX GRD
 */
export const PIN_LENGTH = 4;

/**
 * Chỉ giữ chữ số, tối đa 4 (gõ, dán "47 29", "4-7-2-9" đều ra "4729").
 * @bizcity-role UIX GRD
 */
export const normalizePin = (s: string) => s.replace(/\D/g, '').slice(0, PIN_LENGTH);

/**
 * Thời gian còn lại "m:ss" (hết ⇒ "0:00").
 * @bizcity-role UIX FND
 */
export function pinCountdown(expiresAt: string | number, now: number = Date.now()): string {
  const ms = Math.max(0, (typeof expiresAt === 'number' ? expiresAt : Date.parse(expiresAt)) - now);
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Một thao tác trên 4 ô ⇒ giá trị mới + ô cần focus (hàm thuần — PinInput dùng, test được không cần trình duyệt).
 * @bizcity-role CTR UIX
 */
export type PinEdit = { type: 'digit'; d: string } | { type: 'back' } | { type: 'paste'; text: string };
/**
 * Apply one digit, backspace or paste edit at box `i` of a 4-digit PIN and return the new value and the box index to focus.
 * @bizcity-role UIX
 */
export function pinEdit(value: string, i: number, e: PinEdit): { value: string; focus: number } {
  const v = normalizePin(value);
  if (e.type === 'paste') { const n = normalizePin(e.text); return { value: n, focus: Math.min(n.length, PIN_LENGTH - 1) }; }
  if (e.type === 'back') { const at = v[i] ? i : i - 1; return at < 0 ? { value: v, focus: 0 } : { value: v.slice(0, at), focus: at }; }
  const d = normalizePin(e.d).slice(-1);
  if (!d) return { value: v, focus: i };
  if (v[i]) { const n = v.slice(0, i) + d + v.slice(i + 1); return { value: n, focus: Math.min(i + 1, PIN_LENGTH - 1) }; } // ô đã có số ⇒ thay số đó
  const n = v + d; // ô trống ⇒ điền vào ô trống đầu tiên (không để lỗ)
  return { value: n, focus: Math.min(n.length, PIN_LENGTH - 1) };
}

/**
 * Bên mời: hiện mã + hạn + "Cấp mã mới". `code` chỉ có ở bên mời, đúng lúc vừa cấp.
 * @bizcity-role UIX
 */
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — chữ mặc định của PinDisplay / PinInput qua khoá `pin.*` (app truyền `label` thì giữ của app)
export function PinDisplay({ code, expiresAt, now, onRenew, renewBusy, label: label0 }: {
  code: string; expiresAt?: string | number; now?: number; onRenew?: () => void; renewBusy?: boolean; label?: string;
}) {
  const { t } = useT();
  const label = label0 ?? t('pin.display_label');
  const digits = normalizePin(code).padEnd(PIN_LENGTH, ' ').split('');
  const left = expiresAt != null ? pinCountdown(expiresAt, now) : null;
  const dead = left === '0:00';
  return <div className={cx('bz-pin-box', dead && 'bz-pin-dead')}>
    <div><small>{label}</small>
      <div className="bz-pin" role="img" aria-label={`${label}: ${digits.join(' ').trim()}`}>{digits.map((d, i) => <b key={i} aria-hidden="true">{d}</b>)}</div></div>
    <div className="bz-pin-meta">
      {left != null && <span>{dead ? t('pin.expired') : <>{t('pin.expires_in')} <b>{left}</b></>}</span>}
      <span>{t('pin.attempts')}</span>
      {onRenew && <Btn size="sm" busy={renewBusy} onClick={onRenew}>{t('pin.renew')}</Btn>}
    </div></div>;
}

/**
 * Bên kia: 4 ô số. Mỗi ô một chữ số; gõ ⇒ sang ô sau; Xoá ở ô trống ⇒ về ô trước; dán ⇒ điền cả 4. `onComplete` khi đủ 4 số.
 * @bizcity-role UIX
 */
export function PinInput({ value, onChange, onComplete, disabled, error, label: label0, idPrefix = 'bz-pin' }: {
  value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean; error?: string | null; label?: string; idPrefix?: string;
}) {
  const { t } = useT();
  const label = label0 ?? t('pin.input_label');
  const v = normalizePin(value);
  const focus = (i: number) => { if (typeof document !== 'undefined') (document.getElementById(`${idPrefix}-${Math.max(0, Math.min(PIN_LENGTH - 1, i))}`) as HTMLInputElement | null)?.focus(); };
  const apply = (i: number, e: PinEdit) => { const r = pinEdit(v, i, e); if (r.value !== v) { onChange(r.value); if (r.value.length === PIN_LENGTH) onComplete?.(r.value); } focus(r.focus); };
  return <div className="bz-pin-in" role="group" aria-label={label}>
    <small>{label}</small>
    <div className="bz-pin">{Array.from({ length: PIN_LENGTH }, (_, i) => (
      <input key={i} id={`${idPrefix}-${i}`} inputMode="numeric" pattern="[0-9]*" autoComplete={i === 0 ? 'one-time-code' : 'off'}
        aria-label={t('pin.digit', { n: i + 1, total: PIN_LENGTH })} aria-invalid={error ? true : undefined} disabled={disabled}
        className={cx(i === v.length && !disabled && 'bz-pin-cur')} value={v[i] ?? ''}
        onChange={(e) => apply(i, { type: 'digit', d: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Backspace') { e.preventDefault(); apply(i, { type: 'back' }); } }}
        onPaste={(e) => { e.preventDefault(); apply(i, { type: 'paste', text: e.clipboardData.getData('text') }); }} />))}</div>
    {error && <span className="bz-err" role="alert">{error}</span>}
  </div>;
}
