// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 08:22 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — desk frame, seat switcher, work queue, closing card. They draw what the server answered; every button is decided again on the server.
import { useEffect, useState, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { dateTime, money, num, type FormatOptions } from './format.js';
import { useFormat, useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { Badge, Btn, ErrorBox } from './ui-kit.js';
import { blockMessageKey, reasonOf, type BlockState, type DeskFrameBlock, type SeatHandle, type WorkspaceSession, type WorkspaceState } from './workspace-model.js';

/**
 * State of a workspace session, redrawn on every change.
 * @bizcity-role UIX
 */
export const useWorkspace = (session: WorkspaceSession): WorkspaceState => useSyncExternalStore(session.subscribe, session.getState, session.getState);

/** Sentence of a reason code; a code without one is shown as it is, never hidden. */
function useReason(): (code: string | null | undefined) => string {
  const { t } = useT();
  return (code) => {
    if (!code) return '';
    const key = `ws.reason.${code.replace(/^WS-/, '').toLowerCase().replace(/-/g, '_')}`, s = t(key);
    return s === key || s.endsWith(key) ? code : s;
  };
}

/**
 * Seat picker. A seat that cannot be used stays in the list with its reason.
 * @bizcity-role UIX
 */
export function SeatSwitcher({ session, machine }: { session: WorkspaceSession; machine?: string }): ReactElement {
  const s = useWorkspace(session), { t } = useT(), reason = useReason();
  return <label className="bz-wd-seat"><span>{t('ws.seat')}</span>
    <select value={s.current ?? ''} disabled={s.phase === 'loading'} onChange={(e) => { if (e.target.value) void session.switchSeat(e.target.value, machine); }}>
      {!s.current && <option value="">{t('ws.choose_seat')}</option>}
      {s.seats.map((x) => <option key={x.id} value={x.id} disabled={!x.selectable}>{`${x.roleLabel}${x.placeCode ? ` · ${x.placeCode}` : ''}${x.reason ? ` (${reason(x.reason)})` : ''}`}</option>)}
    </select></label>;
}

type Figure = { key: string; labelKey: string; value: string | null; unit: string; tone?: string };
type Source = { key: string; labelKey?: string; state: string; asOf: string | null; expected: number | null; actual: number | null };
/** An unknown figure is written out as unknown, never 0. */
const figureText = (f: Figure, o: FormatOptions, unknown: string) =>
  (f.value === null ? unknown : f.unit === 'money' ? money(Number(f.value), { ...o, blankZero: false }) : `${num(Number(f.value), o)}${f.unit === 'percent' ? '%' : ''}`);
function Figures({ items }: { items: Figure[] }): ReactElement {
  const { t } = useT(), fmt = useFormat();
  return <dl className="bz-wd-figs">{items.map((f) => <div key={f.key} className={`bz-wd-fig bz-wd-${f.tone ?? 'ok'}`}><dt>{t(f.labelKey)}</dt><dd>{figureText(f, fmt, t('ws.unknown_value'))}</dd></div>)}</dl>;
}
/** What the numbers were computed from, how much of it arrived, and when. */
function Sources({ items, state }: { items: Source[]; state: string }): ReactElement {
  const { t } = useT(), fmt = useFormat();
  return <div className="bz-wd-src"><Badge tone={state === 'complete' ? 'success' : state === 'missing' ? 'danger' : 'warning'}>{t(`ws.source.${state}`)}</Badge>
    {items.map((x) => <span key={x.key}>{x.labelKey ? t(x.labelKey) : x.key}: {x.actual ?? '?'} / {x.expected ?? '?'}{x.asOf ? ` · ${dateTime(x.asOf, fmt)}` : ''}</span>)}</div>;
}
const Note = ({ children, role = 'note' }: { children?: ReactNode; role?: 'note' | 'status' | 'alert' }): ReactElement => <p className="bz-wd-note" role={role}>{children}</p>;

/**
 * Props of `WorkspaceDesk`. `render` draws a block of the app (kind `view`) or replaces one; return undefined to keep the default.
 * @bizcity-role CTR UIX
 */
export interface WorkspaceDeskProps {
  session: WorkspaceSession; machine?: string;
  render?: (block: DeskFrameBlock, state: BlockState | undefined, session: WorkspaceSession) => ReactNode | undefined;
  onOpenDuty?: (dutyId: string) => void; onOpenScreen?: (screen: string) => void;
}
const loads = (b: DeskFrameBlock): boolean => b.state === 'ok' && ['figures', 'alerts', 'view'].includes(b.kind);
/**
 * The desk of the chosen seat: frame first, then each block on its own, so one slow or failed source does not hide the others.
 * @bizcity-role UIX
 */
export function WorkspaceDesk({ session, machine, render, onOpenDuty, onOpenScreen }: WorkspaceDeskProps): ReactElement {
  const s = useWorkspace(session), { t } = useT(), reason = useReason(), [shut, setShut] = useState<Record<string, boolean>>({});
  useEffect(() => { for (const b of s.desk?.blocks ?? []) if (loads(b)) void session.loadBlock(b.key); }, [session, s.epoch, s.desk]);
  const body = (b: DeskFrameBlock): ReactNode => {
    const st = s.blocks[b.key], own = render?.(b, st, session);
    if (own !== undefined) return own;
    if (b.state !== 'ok') return <Note>{t(`ws.state.${b.state}`)} {reason(b.reason)}</Note>;
    if (b.kind === 'queue' || b.kind === 'closing') return <WorkQueue session={session} duty={b.kind === 'closing' ? b.duty : null} {...(onOpenDuty ? { onOpenDuty } : {})} />;
    if (b.kind === 'shortcuts') return <div className="bz-wd-row">{b.screens.map((x) => <Btn key={x} size="sm" onClick={() => onOpenScreen?.(x)}>{x}</Btn>)}</div>;
    const key = blockMessageKey(st);
    if (key) return <Note role="status">{t(key)}{st?.phase === 'error' ? <> {reason(reasonOf(st.error))} <Btn size="sm" onClick={() => void session.loadBlock(b.key)}>{t('common.retry')}</Btn></> : null}</Note>;
    const r = st!.result;
    return <><Figures items={r.figures} /><Sources items={r.sources} state={r.sourceState} />{r.masked.length > 0 && <Note>{t('ws.masked')}</Note>}</>;
  };
  return <section className="bz-wd" aria-busy={s.phase === 'loading'}>
    <header className="bz-wd-head"><h2>{s.desk?.titleKey ? t(s.desk.titleKey) : t('ws.title')}</h2><SeatSwitcher session={session} {...(machine ? { machine } : {})} /></header>
    {s.error && <ErrorBox error={s.error} />}
    {s.issue && <Note role="alert">{t('ws.seat_ended')} {reason(s.issue)}</Note>}
    {s.phase === 'loading' && <Note role="status">{t('state.loading')}</Note>}
    {s.desk && s.desk.state !== 'ok' && <Note>{t(`ws.desk.${s.desk.state}`)} {reason(s.desk.reason)}{s.desk.candidates.length ? ` (${s.desk.candidates.join(', ')})` : ''}</Note>}
    {s.desk?.blocks.map((b) => <article key={b.key} className="bz-wd-block">
      <h3>{b.collapsible ? <button type="button" aria-expanded={!shut[b.key]} onClick={() => setShut((v) => ({ ...v, [b.key]: !v[b.key] }))}>{t(b.titleKey)}</button> : t(b.titleKey)}</h3>
      {!shut[b.key] && body(b)}</article>)}
  </section>;
}

/**
 * Preview of a role's desk for the person who assigns roles: structure only, no data, no working button.
 * @bizcity-role UIX GRD
 */
export function DeskPreview({ desk }: { desk: { state: string; reason: string | null; titleKey: string | null; blocks: DeskFrameBlock[] } }): ReactElement {
  const { t } = useT(), reason = useReason();
  return <section className="bz-wd bz-wd-preview" aria-label={t('ws.preview')}><Note>{t('ws.preview_note')}</Note>
    {desk.state === 'ok' ? <h2>{t(desk.titleKey ?? 'ws.title')}</h2> : <Note>{t(`ws.desk.${desk.state}`)} {reason(desk.reason)}</Note>}
    {desk.blocks.map((b) => <article key={b.key} className="bz-wd-block"><h3>{t(b.titleKey)}</h3><Note>{b.state === 'ok' ? t('ws.preview_ok') : `${t(`ws.state.${b.state}`)} ${reason(b.reason)}`}{b.masked.length ? ` ${t('ws.masked')}` : ''}</Note></article>)}</section>;
}

type Item = { key: string; taskId: string; title: string; titleKey: string | null; dutyId: string | null; dutyType?: string | null; ref: string; seats: string[]; due: string | null; dueAt: string | null; overdue: boolean; claim: string; handoverToMe: boolean; version: number; carry?: { dutyId: string; codes: string[]; reason: string } | null };
type Queue = { state: string; reason: string | null; truncated: boolean; items: Item[] };
/**
 * Work of the chosen seat: claim, answer a handover, open the closing card. An unreadable unit tree is said out loud, not shown as "no work". `duty` keeps one duty type.
 * @bizcity-role UIX DOC
 */
export function WorkQueue({ session, duty, onOpenDuty, initial }: { session: WorkspaceSession; duty?: string | null; onOpenDuty?: (dutyId: string) => void; initial?: Queue }): ReactElement {
  const s = useWorkspace(session), { t } = useT(), reason = useReason(), fmt = useFormat();
  const [q, setQ] = useState<Queue | null>(initial ?? null), [error, setError] = useState<unknown>(null), [busy, setBusy] = useState(false);
  const show = (e: unknown) => { if (reasonOf(e) !== 'WS-SEAT-CHANGED') setError(e); };
  const load = () => (s.current ? session.read('core.workspace.queue', { seat: s.current }).then((r) => { setQ(r); setError(null); }, show) : Promise.resolve());
  useEffect(() => { if (!initial) { setQ(null); void load(); } }, [session, s.epoch, s.current]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (action: string, x: Item, more: Record<string, unknown> = {}) => {
    const h = session.handle(); setBusy(true);
    void h.run(action, { id: x.taskId, seat: h.seat, version: x.version, ...more }).then(load, show).finally(() => setBusy(false));
  };
  if (!q) return error ? <ErrorBox error={error} /> : <Note role="status">{t('state.loading')}</Note>;
  const items = duty ? q.items.filter((x) => x.dutyType === duty) : q.items;
  return <div>{error ? <ErrorBox error={error} /> : null}
    {q.state !== 'ok' && <Note role="alert">{t('ws.queue_blind')} {reason(q.reason)}</Note>}
    {q.truncated && <Note>{t('ws.queue_truncated')}</Note>}
    {!items.length && q.state === 'ok' && !q.truncated ? <Note>{t(duty ? 'ws.closing_none' : 'ws.queue_empty')}</Note> : null}
    <ul className="bz-wd-queue">{items.map((x) => <li key={x.key} className={x.overdue ? 'bz-wd-late' : undefined}>
      <span>{x.titleKey ? t(x.titleKey) : x.title}{x.dueAt || x.due ? <small> {dateTime(x.dueAt ?? x.due, fmt)}</small> : null}{x.carry ? <small> · {x.carry.reason}</small> : null}</span>
      <Badge tone={x.claim === 'stale' ? 'warning' : x.claim === 'mine' ? 'success' : 'info'}>{t(`ws.claim.${x.claim}`)}</Badge>
      <span className="bz-wd-row">
        {(x.claim === 'none' || x.claim === 'stale') && x.seats.length > 0 && <Btn size="sm" busy={busy} onClick={() => act('core.duty.claim', x)}>{t('ws.do.claim')}</Btn>}
        {x.handoverToMe && <><Btn size="sm" tone="primary" busy={busy} onClick={() => act('core.duty.answer', x, { accept: true })}>{t('ws.do.accept')}</Btn><Btn size="sm" busy={busy} onClick={() => act('core.duty.answer', x, { accept: false })}>{t('ws.do.decline')}</Btn></>}
        {x.carry && x.claim === 'mine' && <Btn size="sm" busy={busy} onClick={() => act('core.duty.settle', x)}>{t('ws.do.settle')}</Btn>}
        {(x.dutyId ?? x.carry?.dutyId) && onOpenDuty && <Btn size="sm" onClick={() => onOpenDuty((x.dutyId ?? x.carry?.dutyId)!)}>{t('ws.do.open')}</Btn>}
      </span></li>)}</ul></div>;
}

type Duty = {
  id: string; titleKey: string; source: string; check: string; state: string; signable: boolean; reasons: string[]; can: { check: boolean; sign: boolean; reopen: boolean; carry?: boolean };
  carry?: { taskId: string; revision: number; codes: string[]; reason: string; dueAt: string; state: 'waiting' | 'accepted' | 'stale' } | null;
  run: { revision: number; asOf: string; check: { figures: Figure[]; findings: { code: string; severity: string; messageKey?: string }[]; sources: Source[] } } | null;
  decisions: { id: string; kind: string; by: string; at: string; reason: string | null; revision: number; carriedForward: string[]; receipt?: { evidenceId: string; hash: string; at: string } | null }[];
};
// [2026-12-22 08:40 PM Johnny Chu - Chu Hoàng Anh] BA-C7 (ADR-0024 amendment 5) — a decision a person made shows its confirmation code: the evidence receipt. It is a hash in the evidence chain; the screen never calls it a digital signature.
/** Writes whose receipt is a confirmation code: the code exists once the write is committed, so the card reads the duty again. */
const CONFIRMS = new Set(['core.duty.sign', 'core.duty.reopen']);
/** Short form of a confirmation code: evidence number and the first 12 characters of its hash. The full hash is in the title. */
export const codeOf = (r: { evidenceId: string; hash: string }): string => `#${r.evidenceId}·${r.hash.replace(/^sha256:/, '').slice(0, 12)}`;
/**
 * Closing card of one duty: sources, check, findings, signatures. Each write keeps the seat the card was opened with, and one idempotency key per intent, so sending twice signs once.
 * @bizcity-role UIX EVT
 */
export function ClosingCard({ session, dutyId, initial }: { session: WorkspaceSession; dutyId: string; initial?: Duty }): ReactElement {
  const s = useWorkspace(session), { t } = useT(), reason = useReason(), fmt = useFormat();
  const [bound] = useState<SeatHandle | null>(() => (s.current ? session.handle() : null)), [keys] = useState(() => new Map<string, string>());
  const [d, setD] = useState<Duty | null>(initial ?? null), [error, setError] = useState<unknown>(null), [busy, setBusy] = useState(false), [note, setNote] = useState(''), [due, setDue] = useState('');
  const show = (e: unknown) => { if (reasonOf(e) !== 'WS-SEAT-CHANGED') setError(e); };
  useEffect(() => { if (!initial && bound?.live) session.read('core.duty.get', { id: dutyId, seat: bound.seat }).then(setD, show); }, [session, dutyId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bound?.live) return <Note role="alert">{t('ws.card_closed')}</Note>; // the seat changed: nothing of the old one stays on screen
  const go = (action: string, input: Record<string, unknown> = {}) => {
    const intent = `${action}|${JSON.stringify(input)}`, key = keys.get(intent) ?? globalThis.crypto.randomUUID();
    keys.set(intent, key); setBusy(true);
    // No HTTP status = nobody knows whether it arrived: the same key is used for the next try. An answer, good or bad, ends the intent.
    void bound.run(action, { id: dutyId, seat: bound.seat, ...input }, { idempotencyKey: key }).then((r) => { keys.delete(intent); setD(r); setError(null); if (CONFIRMS.has(action)) void session.read('core.duty.get', { id: dutyId, seat: bound.seat }).then((x) => { if (bound.live) setD(x); }, () => undefined); }, (e) => { if ((e as { status?: number }).status) keys.delete(intent); show(e); }).finally(() => setBusy(false));
  };
  if (!d) return error ? <ErrorBox error={error} /> : <Note role="status">{t('state.loading')}</Note>;
  // [2026-12-21 10:12 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024) — what is left goes to somebody first; the card then signs with exactly what was accepted
  const left = d.carry ?? null, taken = !!left && left.state === 'accepted' && left.revision === d.run?.revision && new Date(left.dueAt).getTime() > Date.now();
  return <section className="bz-wd-close"><h3>{t(d.titleKey)} <Badge tone={d.state === 'signed' ? 'success' : d.state === 'ready' ? 'info' : 'warning'}>{t(`ws.close.${d.state}`)}</Badge></h3>
    {error ? <ErrorBox error={error} /> : null}
    {d.reasons.map((r) => <Note key={r}>{reason(r)}</Note>)}
    {d.run && <><Figures items={d.run.check.figures} /><Sources items={d.run.check.sources} state={d.source} />
      <ul className="bz-wd-queue">{d.run.check.findings.map((f, i) => <li key={`${f.code}${i}`}><Badge tone={f.severity === 'block' ? 'danger' : 'warning'}>{f.code}</Badge> {f.messageKey ? t(f.messageKey) : ''}</li>)}</ul></>}
    {left && <Note>{t(`ws.carry.${left.state}`)} {left.codes.join(', ')} · {left.reason} · {dateTime(left.dueAt, fmt)}</Note>}
    {d.can.carry && d.run && !taken && <div className="bz-wd-row"><input aria-label={t('ws.reason_label')} placeholder={t('ws.reason_label')} value={note} onChange={(e) => setNote(e.target.value)} />
      <input type="datetime-local" aria-label={t('ws.carry_due')} value={due} onChange={(e) => setDue(e.target.value)} />
      <Btn size="sm" busy={busy} disabled={note.trim().length < 3 || !due} onClick={() => go('core.duty.carry', { revision: d.run!.revision, reason: note.trim(), dueAt: new Date(due).toISOString() })}>{t('ws.do.carry')}</Btn></div>}
    <div className="bz-wd-row">
      <Btn size="sm" busy={busy} disabled={!d.can.check} onClick={() => go('core.duty.check')}>{t('ws.do.check')}</Btn>
      <Btn size="sm" tone="primary" busy={busy} disabled={!d.can.sign || !d.signable || !d.run} onClick={() => go('core.duty.sign', { revision: d.run!.revision })}>{t('ws.do.sign')}</Btn>
      {d.can.carry && taken && <Btn size="sm" tone="primary" busy={busy} onClick={() => go('core.duty.sign', { revision: d.run!.revision, carryForward: left!.codes, reason: left!.reason })}>{t('ws.do.sign_carry')}</Btn>}
      {d.can.reopen && ['signed', 'needs_recheck'].includes(d.state) && <><input aria-label={t('ws.reason_label')} placeholder={t('ws.reason_label')} value={note} onChange={(e) => setNote(e.target.value)} />
        <Btn size="sm" busy={busy} disabled={note.trim().length < 3} onClick={() => go('core.duty.reopen', { reason: note.trim() })}>{t('ws.do.reopen')}</Btn></>}
    </div>
    <ol className="bz-wd-queue">{d.decisions.map((x) => <li key={x.id}><Badge>{t(`ws.decision.${x.kind}`)}</Badge> {x.by} · {dateTime(x.at, fmt)}{x.reason ? ` · ${x.reason}` : ''}{x.carriedForward.length ? ` · ${x.carriedForward.join(', ')}` : ''}{x.receipt ? <> · {t('ws.confirm_code')} <code title={x.receipt.hash}>{codeOf(x.receipt)}</code></> : null}</li>)}</ol></section>;
}

/**
 * Token-only CSS of the workspace components (`.bz-wd*`).
 * @bizcity-role UIX
 */
export const WORKSPACE_CSS = `
.bz-wd{display:grid;gap:var(--space-3)}
.bz-wd-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-2)}
.bz-wd-seat{display:inline-flex;align-items:center;gap:var(--space-2);font-size:var(--fs-sm)}
.bz-wd-seat select{min-height:36px;max-width:100%;border:1px solid var(--border);border-radius:var(--radius);background:var(--card);color:var(--foreground)}
.bz-wd-block,.bz-wd-close{min-width:0;padding:var(--space-3);border:1px solid var(--border);border-radius:var(--radius);background:var(--card)}
.bz-wd-block h3 button{padding:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer}
.bz-wd-note{margin:0;font-size:var(--fs-sm);color:var(--muted-foreground)}
.bz-wd-figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:var(--space-2);margin:0}
.bz-wd-fig dt{font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-wd-fig dd{margin:0;font-size:var(--fs-lg);font-weight:700;font-variant-numeric:tabular-nums}
.bz-wd-fig.bz-wd-bad dd{color:var(--destructive)}
.bz-wd-src,.bz-wd-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);font-size:var(--fs-xs)}
.bz-wd-queue{display:grid;gap:var(--space-2);margin:0;padding:0;list-style:none}
.bz-wd-queue li{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-2);padding:var(--space-2) 0;border-top:1px solid var(--border)}
.bz-wd-late{color:var(--destructive)}
.bz-wd-preview{border:1px dashed var(--border);border-radius:var(--radius);padding:var(--space-3)}
`;
/**
 * Insert `WORKSPACE_CSS` once.
 * @bizcity-role UIX
 */
export function WorkspaceStyles(): ReactElement { return styleEl('workspace', WORKSPACE_CSS); }
