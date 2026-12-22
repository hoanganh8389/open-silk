// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-007 (#701) — một host giữ thứ tự lớp; confirmDialog / alertDialog / promptDialog trả promise; bẫy Tab, trả tiêu điểm; useDialogState chống gửi đúp
// [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 (VFER-026 #882) — promptDialog: `minLength` (đếm sau khi bỏ khoảng trắng, chưa đủ thì nút xác nhận khoá + dòng nhắc còn thiếu mấy ký tự, Enter không gửi), `danger` như confirmDialog (đóng góp)
// [2026-12-22 05:21 PM Võ Hoàng] VFER-024 — tiêu điểm đầu của hộp: ô nhập ⇒ nút `data-dialog-autofocus` ⇒ tiêu đề; hộp thường đặt ở nút đồng ý (Enter đồng ý ngay), hộp nguy hiểm ở nút Huỷ (WAI-ARIA alertdialog: nút ít hại nhất), hộp báo ở nút Đóng (đóng góp)
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode, type RefObject } from 'react';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { Btn, FIRST_FIELD, lockScroll } from './ui-kit.js';
import { closeDecision, DIALOG_CLOSED, dialogNext, trapIndex, type CloseVia, type DialogEvent, type DialogState } from './dialog-model.js';

/**
 * Options of `confirmDialog`.
 * @bizcity-role CTR UIX
 */
export interface ConfirmOptions { title: string; body?: ReactNode; danger?: boolean; confirmLabel?: string; cancelLabel?: string }
/**
 * Options of `alertDialog`.
 * @bizcity-role CTR UIX
 */
export interface AlertOptions { title: string; body?: ReactNode; closeLabel?: string }
/**
 * Options of `promptDialog`: one labelled text input.
 * @bizcity-role CTR UIX
 */
export interface PromptOptions {
  title: string; label: string; body?: ReactNode; required?: boolean; initial?: string; multiline?: boolean; confirmLabel?: string; cancelLabel?: string;
  /** Ít nhất bấy nhiêu ký tự (sau khi bỏ khoảng trắng hai đầu) mới xác nhận được, vd lý do huỷ / bỏ duyệt. */ minLength?: number;
  /** Thao tác nguy hiểm: nút xác nhận màu đỏ, Enter không xác nhận, đã gõ chữ thì Esc / bấm nền không huỷ. */ danger?: boolean;
}

/**
 * How many characters a prompt answer still lacks: `0` when it can be confirmed. `required` counts as `minLength` 1.
 * @bizcity-role UIX GRD
 */
export function promptShortBy(o: Pick<PromptOptions, 'required' | 'minLength'>, text: string): number {
  const need = Math.max(o.minLength ?? 0, o.required ? 1 : 0);
  return Math.max(0, need - text.trim().length);
}

/**
 * One open dialog of the host's stack.
 * @bizcity-role CTR UIX
 */
export type DialogRequest = { id: number; done: (value: unknown) => void } & (
  | ({ kind: 'confirm' } & ConfirmOptions)
  | ({ kind: 'alert' } & AlertOptions)
  | ({ kind: 'prompt' } & PromptOptions)
);

let stack: readonly DialogRequest[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

/**
 * Dialogs currently open, oldest first (the last one is on top).
 * @bizcity-role UIX
 */
export const openDialogs = (): readonly DialogRequest[] => stack;

/**
 * Close the dialog `id` with `value`. Dialogs stacked above it are cancelled first (child closes before parent).
 * @bizcity-role UIX
 */
export function settleDialog(id: number, value: unknown): void {
  const at = stack.findIndex((d) => d.id === id);
  if (at < 0) return;
  const gone = stack.slice(at);
  stack = stack.slice(0, at);
  emit();
  for (let i = gone.length - 1; i > 0; i--) gone[i]!.done(cancelValue(gone[i]!.kind));
  gone[0]!.done(value);
}

const cancelValue = (kind: DialogRequest['kind']): unknown => (kind === 'confirm' ? false : kind === 'prompt' ? null : undefined);

function push<T>(req: Record<string, unknown>): Promise<T> {
  return new Promise<T>((resolve) => {
    stack = [...stack, { ...req, id: ++seq, done: resolve as (v: unknown) => void } as DialogRequest];
    emit();
  });
}

/**
 * Ask for a yes / no decision. Resolves `false` on cancel. Needs one mounted `DialogHost`.
 * @bizcity-role UIX GRD
 */
export const confirmDialog = (o: ConfirmOptions): Promise<boolean> => push<boolean>({ ...o, kind: 'confirm' });
/**
 * Show a message the user must acknowledge.
 * @bizcity-role UIX
 */
export const alertDialog = (o: AlertOptions): Promise<void> => push<void>({ ...o, kind: 'alert' });
/**
 * Ask for one line (or block) of text. Resolves `null` on cancel, the trimmed text otherwise.
 * @bizcity-role UIX
 */
export const promptDialog = (o: PromptOptions): Promise<string | null> => push<string | null>({ ...o, kind: 'prompt' });

/** Element a dialog focuses first when it has no field (VFER-024). */
const AUTOFOCUS = '[data-dialog-autofocus]:not([disabled])';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Focus behaviour of a modal surface: on open focus the first field, else the element marked `data-dialog-autofocus`, else the heading;
 * return focus to the trigger on close.
 * Returns the `onKeyDown` handler that keeps Tab inside `root`.
 * @bizcity-role UIX
 */
export function useDialogFocus(open: boolean, root: RefObject<HTMLElement | null>): (e: ReactKeyboardEvent) => void {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const back = document.activeElement as HTMLElement | null;
    const unlock = lockScroll(document.body);
    const el = root.current;
    (el?.querySelector<HTMLElement>(FIRST_FIELD) ?? el?.querySelector<HTMLElement>(AUTOFOCUS) ?? el?.querySelector<HTMLElement>('[data-dialog-title]'))?.focus();
    return () => { unlock(); if (back && back.isConnected) back.focus(); };
  }, [open, root]);
  return (e) => {
    if (e.key !== 'Tab' || !root.current) return;
    const items = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const next = trapIndex(items.indexOf(document.activeElement as HTMLElement), items.length, e.shiftKey);
    e.preventDefault();
    items[next]?.focus();
  };
}

/**
 * State of an editable dialog or sheet: the pure machine of `dialog-model` plus a double-submit lock and the discard question.
 * `submit` keeps the user's input on failure and moves to `conflict` on a stale version.
 * @bizcity-role UIX GRD
 */
export function useDialogState(opts: { onClose?: () => void } = {}): {
  state: DialogState; error: unknown; send: (e: DialogEvent) => void;
  submit: <T>(run: () => Promise<T>) => Promise<{ ok: true; value: T } | { ok: false }>;
  requestClose: (via?: CloseVia) => Promise<boolean>;
} {
  const { t } = useT();
  const [state, setState] = useState<DialogState>(DIALOG_CLOSED);
  const [error, setError] = useState<unknown>(null);
  const ref = useRef(state); ref.current = state;
  const send = useCallback((e: DialogEvent) => { ref.current = dialogNext(ref.current, e); setState(ref.current); if (e.type !== 'failed') setError(null); }, []);
  const submit = async <T,>(run: () => Promise<T>) => {
    const before = ref.current;
    send({ type: 'submit' });
    if (before.phase === 'submitting' || ref.current.phase !== 'submitting') return { ok: false as const };
    try { const value = await run(); send({ type: 'saved' }); return { ok: true as const, value }; }
    catch (err) { send({ type: 'failed', error: err }); setError(err); return { ok: false as const }; }
  };
  const requestClose = async (via: CloseVia = 'button') => {
    const d = closeDecision(ref.current, via);
    if (d === 'block') return false;
    if (d === 'ask' && !(await confirmDialog({ title: t('dlg.discard_title'), body: t('dlg.discard_body'), confirmLabel: t('dlg.discard'), cancelLabel: t('dlg.keep_editing'), danger: true }))) return false;
    send({ type: 'close' }); opts.onClose?.();
    return true;
  };
  return { state, error, send, submit, requestClose };
}

type DialogKey = { key: string; ctrlKey: boolean; metaKey: boolean; preventDefault: () => void; stopPropagation: () => void };

/** Keys inside the top dialog never reach the Modal / Sheet behind it (they listen on window): Escape, Ctrl + S. */
function dialogKey(e: DialogKey, onEscape: () => void, onTab: () => void): void {
  e.stopPropagation();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); return; }
  if (e.key !== 'Escape') { onTab(); return; }
  e.preventDefault();
  onEscape();
}

function PromptField({ req, value, onChange }: { req: DialogRequest & { kind: 'prompt' }; value: string; onChange: (v: string) => void }): ReactElement {
  const { t } = useT();
  const need = !!req.required || (req.minLength ?? 0) > 0;
  const short = req.minLength ? promptShortBy(req, value) : 0;
  return <label className="bz-dlg-field">{req.label}{need && <span aria-hidden="true"> *</span>}
    {req.multiline ? <textarea rows={3} value={value} required={need} minLength={req.minLength} onChange={(e) => onChange(e.target.value)} />
      : <input value={value} required={need} minLength={req.minLength} onChange={(e) => onChange(e.target.value)} autoComplete="off" />}
    {short > 0 && <small className="bz-dlg-hint" role="status">{t('dlg.min_length', { n: String(short), min: String(req.minLength) })}</small>}</label>;
}

function DialogFooter({ req, missing, ok, cancel }: { req: DialogRequest; missing: boolean; ok: () => void; cancel: () => void }): ReactElement {
  const { t } = useT();
  if (req.kind === 'alert') return <footer><Btn tone="primary" type="submit" data-dialog-autofocus>{req.closeLabel ?? t('ui.close')}</Btn></footer>;
  const danger = (req.kind === 'confirm' || req.kind === 'prompt') && !!req.danger;
  // thao tác nguy hiểm: không phải nút submit mặc định ⇒ Enter không chạy nhầm; tiêu điểm đầu ở nút Huỷ (Enter = huỷ, an toàn)
  const first = { 'data-dialog-autofocus': true };
  const [no, yes] = danger ? [first, { tone: 'danger', type: 'button', onClick: ok } as const] : [{}, { tone: 'primary', type: 'submit', ...first } as const];
  return <footer>
    <Btn onClick={cancel} {...no}>{req.cancelLabel ?? t('common.cancel')}</Btn>
    <Btn {...yes} disabled={missing}>{req.confirmLabel ?? t('ui.confirm')}</Btn>
  </footer>;
}

// [2026-12-22 02:47 PM Johnny Chu - Chu Hoàng Anh] L1-15 — Enter trong ô chữ của hộp nguy hiểm vẫn gửi form (HTML: form một ô chữ, không nút submit ⇒ Enter gửi), nên chặn ở chính onSubmit
/**
 * Whether submitting the dialog form (Enter) may confirm it. A dangerous confirm / prompt is confirmed only by clicking its button.
 * @bizcity-role UI
 */
export const submitConfirms = (req: Pick<DialogRequest, 'kind'> & { danger?: boolean }): boolean => !((req.kind === 'confirm' || req.kind === 'prompt') && req.danger);

const answerOf = (req: DialogRequest, text: string): unknown => (req.kind === 'confirm' ? true : req.kind === 'prompt' ? text.trim() : undefined);

/** Input state and the two ways out of one dialog. */
function useDialogAnswer(req: DialogRequest) {
  const initial = req.kind === 'prompt' ? req.initial ?? '' : '';
  const [text, setText] = useState(initial);
  const dirty = text !== initial;
  const cancel = () => settleDialog(req.id, cancelValue(req.kind));
  const escape = (via: 'escape' | 'backdrop') => {
    const destructive = req.kind === 'confirm' && !!req.danger;  // prompt nguy hiểm: đã gõ chữ (dirty) thì Esc / nền đã bị chặn
    if (closeDecision({ phase: dirty ? 'dirty' : 'ready', dirty }, via, { destructive }) === 'close') cancel();
  };
  const missing = req.kind === 'prompt' && promptShortBy(req, text) > 0;
  const ok = () => { if (!missing) settleDialog(req.id, answerOf(req, text)); };
  return { text, setText, cancel, escape, missing, ok };
}

/**
 * One dialog of the host. Only the top one takes the keyboard.
 * @bizcity-role UIX
 */
export function DialogView({ req, top }: { req: DialogRequest; top: boolean }): ReactElement {
  const root = useRef<HTMLElement>(null);
  const onTab = useDialogFocus(true, root);
  const a = useDialogAnswer(req);
  const titleId = `bz-dlg-${req.id}`;
  return <div className="bz-overlay bz-overlay-center bz-dlg-layer" aria-hidden={top ? undefined : true}
    onMouseDown={(e) => { if (top && e.target === e.currentTarget) a.escape('backdrop'); }}
    onKeyDown={(e) => { if (top) dialogKey(e, () => a.escape('escape'), () => onTab(e)); }}>
    <section ref={root} className="bz-panel bz-dialog" role={req.kind === 'prompt' ? 'dialog' : 'alertdialog'} aria-modal="true" aria-labelledby={titleId}>
      <form onSubmit={(e) => { e.preventDefault(); if (submitConfirms(req)) a.ok(); }}>
        <header><h3 id={titleId} data-dialog-title tabIndex={-1}>{req.title}</h3></header>
        <div className="bz-body">
          {req.body != null && <div>{req.body}</div>}
          {req.kind === 'prompt' && <PromptField req={req} value={a.text} onChange={a.setText} />}
        </div>
        <DialogFooter req={req} missing={a.missing} ok={a.ok} cancel={a.cancel} />
      </form>
    </section></div>;
}

/**
 * Mount once near the app root (with `UiKitStyles` and `DialogStyles`): renders every dialog opened by the imperative calls.
 * @bizcity-role UIX
 */
export function DialogHost(): ReactElement | null {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); listeners.add(f); f(); return () => { listeners.delete(f); }; }, []);
  if (!stack.length) return null;
  return <>{stack.map((d, i) => <DialogView key={d.id} req={d} top={i === stack.length - 1} />)}</>;
}

/**
 * CSS of the dialog host.
 * @bizcity-role UIX
 */
export const DIALOG_CSS = `
.bz-dlg-layer{z-index:80}
.bz-dlg-layer form{display:contents}
.bz-dlg-field{display:flex;flex-direction:column;gap:var(--space-1)}
.bz-dlg-field input,.bz-dlg-field textarea{padding:var(--space-1) var(--space-2);border:1px solid var(--input);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground);font:inherit}
`;
/**
 * Inject the dialog CSS once per page.
 * @bizcity-role UIX
 */
export function DialogStyles(): ReactElement { return styleEl('dialog-host', DIALOG_CSS); }
