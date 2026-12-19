// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-14 06:59 PM Johnny Chu - Chu Hoàng Anh] VFER-008 (#706) — khung chứng từ: đầu phiếu, nhóm trường, thẻ giữ dữ liệu, tóm tắt, đính kèm, tóm tắt lỗi, thanh lệnh do Document / Workflow cấp
import { useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { useFormat, useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { money, type FormatOptions } from './format.js';
import { Badge, Btn, cx } from './ui-kit.js';
import { confirmDialog } from './dialog-host.js';
import { useActionRunner } from './list-actions.js';
import { resolveActions, type ActionDef, type ResolvedAction } from './list-actions-model.js';

/**
 * One status shown in the header stack.
 * @bizcity-role CTR UIX
 */
export interface DocumentStatus { label: string; tone?: 'success' | 'warning' | 'danger' | 'info' }

/**
 * Header of a document: type, code, statuses and short facts such as branch and date.
 * @bizcity-role UIX
 */
export function DocumentHeader({ type, code, statuses = [], facts = [], children }: {
  type: string; code?: string | null; statuses?: DocumentStatus[]; facts?: { label: string; value: ReactNode }[]; children?: ReactNode;
}): ReactElement {
  const { t } = useT();
  return <header className="bz-doc-head">
    <div className="bz-doc-title"><small>{type}</small><h2>{code || t('doc.new')}</h2></div>
    <div className="bz-doc-status">{statuses.map((s) => <Badge key={s.label} tone={s.tone}>{s.label}</Badge>)}</div>
    {facts.length > 0 && <dl className="bz-doc-facts">{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}
    {children}
  </header>;
}

/**
 * Titled group of fields laid out in a responsive grid; `collapsible` groups keep their inputs mounted when closed.
 * @bizcity-role UIX
 */
export function FieldGroup({ title, collapsible, defaultOpen = true, children }: { title: string; collapsible?: boolean; defaultOpen?: boolean; children?: ReactNode }): ReactElement {
  if (collapsible) return <details className="bz-doc-group" open={defaultOpen}><summary>{title}</summary><div className="bz-doc-fields">{children}</div></details>;
  return <fieldset className="bz-doc-group"><legend>{title}</legend><div className="bz-doc-fields">{children}</div></fieldset>;
}

/**
 * One tab of a document.
 * @bizcity-role CTR UIX
 */
export interface DocumentTab { id: string; label: string; count?: number; errors?: number; content: ReactNode }

/**
 * Tabs that keep every panel mounted (hidden), so switching tabs never loses form state. Arrow keys move between tabs.
 * @bizcity-role UIX
 */
export function DocumentTabs({ tabs, value, onChange, initial }: { tabs: DocumentTab[]; value?: string; onChange?: (id: string) => void; initial?: string }): ReactElement {
  const [own, setOwn] = useState(initial ?? tabs[0]?.id);
  const active = tabs.some((x) => x.id === (value ?? own)) ? (value ?? own)! : tabs[0]?.id;
  const bar = useRef<HTMLDivElement>(null);
  const uid = useId();
  const go = (id: string) => { setOwn(id); onChange?.(id); };
  const onKey = (e: ReactKeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = (tabs.findIndex((x) => x.id === active) + step + tabs.length) % tabs.length;
    go(tabs[i]!.id);
    bar.current?.querySelectorAll<HTMLElement>('[role="tab"]')[i]?.focus();
  };
  return <div className="bz-doc-tabs">
    <div ref={bar} className="bz-doc-tabbar" role="tablist" onKeyDown={onKey}>
      {tabs.map((x) => <button key={x.id} type="button" role="tab" id={`${uid}tab-${x.id}`} aria-controls={`${uid}panel-${x.id}`} aria-selected={x.id === active} tabIndex={x.id === active ? 0 : -1} onClick={() => go(x.id)}>
        {x.label}{x.count !== undefined && <span className="bz-doc-count">{x.count}</span>}{!!x.errors && <span className="bz-doc-errs">{x.errors}</span>}
      </button>)}
    </div>
    {tabs.map((x) => <div key={x.id} role="tabpanel" id={`${uid}panel-${x.id}`} data-panel={x.id} aria-labelledby={`${uid}tab-${x.id}`} hidden={x.id !== active}>{x.content}</div>)}
  </div>;
}

/**
 * One line of the summary. The value comes from the app: the UI never computes money.
 * @bizcity-role CTR UIX
 */
export interface SummaryLine { key: string; label: string; value: number | string | null; strong?: boolean }

/**
 * Totals block with currency and rounding notes.
 * @bizcity-role UIX
 */
export function DocumentSummary({ lines, currency, note, format }: { lines: SummaryLine[]; currency?: string; note?: string; format?: FormatOptions }): ReactElement {
  // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — không truyền `format` ⇒ lấy locale số / múi giờ từ I18nProvider (đóng góp)
  const f = useFormat(format);
  return <div className="bz-doc-sum">
    <dl>{lines.map((l) => <div key={l.key} className={cx(l.strong && 'bz-doc-strong')} data-key={l.key}>
      <dt>{l.label}</dt><dd>{typeof l.value === 'number' ? money(l.value, { ...f, blankZero: false }) : l.value ?? '—'}{currency && l.value !== null ? ` ${currency}` : ''}</dd></div>)}</dl>
    {note && <small>{note}</small>}
  </div>;
}

/**
 * Check a file against size and type limits. `accept` takes MIME types (`image/*`, `application/pdf`) and extensions (`.xlsx`).
 * @bizcity-role UIX GRD
 */
export function fileProblem(file: { name: string; size: number; type: string }, rules: { maxBytes?: number; accept?: string[] }): 'size' | 'type' | null {
  if (rules.maxBytes !== undefined && file.size > rules.maxBytes) return 'size';
  if (!rules.accept?.length) return null;
  const name = file.name.toLowerCase(); const type = file.type.toLowerCase();
  const ok = rules.accept.some((a) => {
    const x = a.toLowerCase();
    return x.startsWith('.') ? name.endsWith(x) : x.endsWith('/*') ? type.startsWith(x.slice(0, -1)) : type === x;
  });
  return ok ? null : 'type';
}

/**
 * One stored attachment.
 * @bizcity-role CTR UIX
 */
export interface Attachment { id: string; name: string; size?: number; href?: string; canRemove?: boolean }

const sizeText = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * Attachments of a document. The app uploads and deletes; type and size are checked here only as a hint, the server decides.
 * Upload progress and failures are shown per file.
 * @bizcity-role UIX
 */
export function AttachmentPanel({ items, onUpload, onRemove, maxBytes, accept }: {
  items: Attachment[]; onUpload?: (file: File, progress: (percent: number) => void) => Promise<unknown>; onRemove?: (id: string) => Promise<unknown>; maxBytes?: number; accept?: string[];
}): ReactElement {
  const { t } = useT();
  const [queue, setQueue] = useState<{ key: number; name: string; percent: number; error?: string }[]>([]);
  const seq = useRef(0);
  const patch = (key: number, x: Partial<{ percent: number; error: string }>) => setQueue((q) => q.map((i) => (i.key === key ? { ...i, ...x } : i)));
  const add = (files: File[]) => {
    for (const file of files) {
      const key = ++seq.current;
      const bad = fileProblem(file, { maxBytes, accept });
      setQueue((q) => [...q, { key, name: file.name, percent: 0, ...(bad ? { error: bad === 'size' ? t('doc.file_too_big', { max: sizeText(maxBytes!) }) : t('doc.file_type') } : {}) }]);
      if (bad || !onUpload) continue;
      onUpload(file, (percent) => patch(key, { percent })).then(() => setQueue((q) => q.filter((i) => i.key !== key)),
        (e) => patch(key, { error: String((e as { message?: string })?.message ?? e) }));
    }
  };
  const remove = async (a: Attachment) => {
    if (await confirmDialog({ title: t('doc.remove_file_title'), body: a.name, confirmLabel: t('doc.remove_file'), danger: true })) await onRemove?.(a.id);
  };
  return <div className="bz-doc-files">
    <ul>{items.map((a) => <li key={a.id}>
      {a.href ? <a href={a.href} target="_blank" rel="noreferrer">{a.name}</a> : <span>{a.name}</span>}
      {a.size !== undefined && <small>{sizeText(a.size)}</small>}
      {onRemove && a.canRemove && <Btn size="sm" tone="ghost" aria-label={`${t('doc.remove_file')}: ${a.name}`} onClick={() => void remove(a)}>✕</Btn>}
    </li>)}
      {queue.map((i) => <li key={`q${i.key}`}>
        <span>{i.name}</span>
        {i.error ? <><span className="bz-doc-bad" role="alert">{i.error}</span><Btn size="sm" tone="ghost" aria-label={t('ui.close')} onClick={() => setQueue((q) => q.filter((x) => x.key !== i.key))}>✕</Btn></>
          : <progress value={i.percent} max={100} aria-label={i.name} />}
      </li>)}
    </ul>
    {items.length === 0 && queue.length === 0 && <p className="bz-doc-hint">{t('doc.no_files')}</p>}
    {onUpload && <label className="bz-doc-add">+ {t('doc.add_file')}<input type="file" multiple accept={accept?.join(',')} onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} /></label>}
  </div>;
}

const CONTROLS = 'input,select,textarea,button';
const pageRoot = (): ParentNode | null => (typeof document === 'undefined' ? null : document);

/** Open the closed `<details>` and ask for the hidden tab panel around a field. */
function reveal(hit: HTMLElement, showPanel?: (panelId: string) => void): void {
  for (let el: HTMLElement | null = hit; el; el = el.parentElement) {
    if (el.tagName === 'DETAILS') (el as HTMLDetailsElement).open = true;
    if (el.getAttribute('role') === 'tabpanel' && el.hidden) showPanel?.(el.getAttribute('data-panel') ?? el.id);
  }
}

/** The control to focus: the node itself, the first control inside it, or the node made focusable. */
function focusTarget(hit: HTMLElement): void {
  const target = hit.matches(CONTROLS) ? hit : hit.querySelector<HTMLElement>(CONTROLS) ?? hit;
  target.scrollIntoView?.({ block: 'center' });
  if (!target.matches(CONTROLS)) target.setAttribute('tabindex', '-1');
  target.focus();
}

/**
 * Focus the control of a field path from `error.fields` (matched by `data-field`, `name` or `id`). Opens closed `<details>` and reports the tab panel to show.
 * @bizcity-role UIX
 */
export function focusField(field: string, root: ParentNode | null = pageRoot(), showPanel?: (panelId: string) => void): boolean {
  const q = field.replace(/["\\]/g, '\\$&');
  const hit = root?.querySelector<HTMLElement>(`[data-field="${q}"],[name="${q}"],[id="${q}"]`);
  if (!hit) return false;
  reveal(hit, showPanel);
  setTimeout(() => focusTarget(hit), 0);
  return true;
}

/**
 * List of the save errors; each one jumps to its field.
 * @bizcity-role UIX
 */
export function ValidationSummary({ errors, labels, onShowTab, onJump }: {
  errors?: Record<string, string> | null; /** Field path to label. */ labels?: (field: string) => string | undefined; onShowTab?: (id: string) => void; onJump?: (field: string) => void;
}): ReactElement | null {
  const { t } = useT();
  const list = Object.entries(errors ?? {});
  if (!list.length) return null;
  return <div className="bz-doc-errors" role="alert">
    <b>{t('doc.errors', { count: list.length })}</b>
    <ul>{list.map(([field, message]) => <li key={field}><button type="button" data-jump={field} onClick={() => (onJump ? onJump(field) : focusField(field, document, onShowTab))}>{labels?.(field) ?? field}: {message}</button></li>)}</ul>
  </div>;
}

const cmdTone = (variant: ActionDef['variant']) => (!variant || variant === 'secondary' ? 'default' : variant);

function Command({ a, busy, onRun }: { a: ResolvedAction<void>; busy: string | null; onRun: () => void }): ReactElement {
  const locked = a.disabled || (busy !== null && busy !== a.def.id);
  return <span className="bz-doc-cmd">
    <Btn tone={cmdTone(a.def.variant)} data-act={a.def.id} busy={busy === a.def.id} disabled={locked} title={a.reason} onClick={onRun}>{a.def.label}</Btn>
    {a.reason && <small>{a.reason}</small>}
  </span>;
}

/**
 * Commands of a document, exactly those supplied by Document / Workflow: the bar never invents a transition,
 * and a posted document gets cancel / reverse commands from the workflow, never a delete made up by the UI.
 * @bizcity-role UIX GRD
 */
export function DocumentActionBar({ actions, can, note }: { actions: readonly ActionDef[]; can?: (permission: string) => boolean; note?: ReactNode }): ReactElement | null {
  const { t } = useT();
  const { busy, run } = useActionRunner<void>();
  const list = resolveActions<void>(actions, undefined, { can, denied: t('act.denied'), unavailable: t('act.unavailable') });
  if (!list.length && !note) return null;
  return <footer className="bz-doc-actions">
    {note && <div className="bz-doc-note">{note}</div>}
    {list.map((a) => <Command key={a.def.id} a={a} busy={busy} onRun={() => void run(a.def, undefined)} />)}
  </footer>;
}

/**
 * CSS of the document workspace kit.
 * @bizcity-role UIX
 */
export const DOCUMENT_CSS = `
.bz-doc-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-3);padding:var(--space-2) 0;border-bottom:1px solid var(--border)}
.bz-doc-title small{color:var(--muted-foreground)}
.bz-doc-title h2{margin:0;font-size:var(--fs-2xl)}
.bz-doc-status{display:flex;gap:var(--space-1)}
.bz-doc-facts{display:flex;flex-wrap:wrap;gap:var(--space-4);margin:0 0 0 auto}
.bz-doc-facts dt{font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-doc-facts dd{margin:0}
.bz-doc-group{border:1px solid var(--border);border-radius:var(--radius);padding:var(--space-2) var(--space-3);margin:var(--space-2) 0;min-width:0}
.bz-doc-group legend,.bz-doc-group summary{font-weight:600}
.bz-doc-group summary{cursor:pointer}
.bz-doc-fields{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--space-3);padding-top:var(--space-2)}
.bz-doc-tabbar{display:flex;gap:var(--space-1);overflow:auto;border-bottom:1px solid var(--border)}
.bz-doc-tabbar button{padding:var(--space-2) var(--space-3);border:0;border-bottom:2px solid transparent;background:none;color:var(--muted-foreground);font:inherit;cursor:pointer;white-space:nowrap}
.bz-doc-tabbar button[aria-selected="true"]{border-bottom-color:var(--primary);color:var(--foreground);font-weight:600}
.bz-doc-count,.bz-doc-errs{margin-left:var(--space-1);padding:0 var(--space-1);border-radius:var(--radius-sm);background:var(--muted);font-size:var(--fs-xs)}
.bz-doc-errs{background:var(--destructive);color:var(--primary-foreground)}
.bz-doc-sum{margin-left:auto;max-width:360px}
.bz-doc-sum dl{margin:0}
.bz-doc-sum dl>div{display:flex;justify-content:space-between;gap:var(--space-4);padding:2px 0}
.bz-doc-sum dd{margin:0;font-variant-numeric:tabular-nums;text-align:right}
.bz-doc-sum .bz-doc-strong{border-top:1px solid var(--border-strong);font-weight:700}
.bz-doc-sum small,.bz-doc-hint{color:var(--muted-foreground)}
.bz-doc-files ul{list-style:none;margin:0;padding:0}
.bz-doc-files li{display:flex;align-items:center;gap:var(--space-2);padding:2px 0}
.bz-doc-files small{color:var(--muted-foreground)}
.bz-doc-bad{color:var(--destructive);font-size:var(--fs-sm)}
.bz-doc-add{display:inline-block;cursor:pointer;color:var(--primary)}
.bz-doc-add input{position:absolute;width:1px;height:1px;opacity:0}
.bz-doc-add:focus-within{outline:2px solid var(--primary-soft)}
.bz-doc-errors{border:1px solid var(--destructive);border-radius:var(--radius);padding:var(--space-2) var(--space-3);color:var(--destructive)}
.bz-doc-errors ul{margin:var(--space-1) 0 0;padding-left:var(--space-5)}
.bz-doc-errors button{border:0;background:none;padding:0;color:inherit;font:inherit;text-decoration:underline;cursor:pointer;text-align:left}
.bz-doc-actions{position:sticky;bottom:0;display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:flex-end;gap:var(--space-2);padding:var(--space-2) 0;background:var(--card);border-top:1px solid var(--border)}
.bz-doc-note{margin-right:auto;font-size:var(--fs-sm);color:var(--muted-foreground)}
.bz-doc-cmd{display:flex;flex-direction:column;align-items:flex-end;max-width:220px}
.bz-doc-cmd small{font-size:var(--fs-xs);color:var(--muted-foreground);text-align:right}
@media print{.bz-doc-actions,.bz-doc-tabbar,.bz-doc-add{display:none}.bz-doc-tabs>[role="tabpanel"][hidden]{display:block}}
`;
/**
 * Inject the document-kit CSS once per page.
 * @bizcity-role UIX
 */
export function DocumentKitStyles(): ReactElement { return styleEl('document-kit', DOCUMENT_CSS); }
