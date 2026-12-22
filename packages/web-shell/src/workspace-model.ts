// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 08:22 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — the browser side of a seat: one live session, old answers never come back
import { createHttpCall, type ActionRoutes, type CallError, type HttpCallOptions } from './action-client.js';

/**
 * Reasons this file raises itself, next to the server's `WS-*` codes.
 * @bizcity-role CTR UIX
 */
export const WORKSPACE_CLIENT_REASONS = { SEAT_CHANGED: 'WS-SEAT-CHANGED' } as const;
const SEAT_GONE = new Set(['WS-SEAT-UNKNOWN', 'WS-SEAT-EXPIRED', 'WS-SEAT-REVOKED', 'WS-SEAT-ROLE-INACTIVE', 'WS-SEAT-SCOPE-MISSING']);

/**
 * Routes of the workspace actions, as `createServer({ workspace: true })` mounts them.
 * @bizcity-role CTR INT
 */
export const WORKSPACE_ROUTES: ActionRoutes = {
  'core.workspace.open': { method: 'GET', path: '/api/v1/workspace' }, 'core.workspace.switch': { method: 'POST', path: '/api/v1/workspace/switch' },
  'core.workspace.block': { method: 'GET', path: '/api/v1/workspace/blocks/:block' }, 'core.workspace.preview': { method: 'GET', path: '/api/v1/workspace/preview' },
  'core.workspace.queue': { method: 'GET', path: '/api/v1/workspace/queue' }, 'core.workspace.coverage': { method: 'GET', path: '/api/v1/workspace/coverage' }, 'core.workspace.labels': { method: 'GET', path: '/api/v1/workspace/labels' },
  'core.duty.get': { method: 'GET', path: '/api/v1/workspace/duties/:id' }, 'core.duty.check': { method: 'POST', path: '/api/v1/workspace/duties/:id/check' },
  'core.duty.sign': { method: 'POST', path: '/api/v1/workspace/duties/:id/sign' }, 'core.duty.reopen': { method: 'POST', path: '/api/v1/workspace/duties/:id/reopen' },
  'core.duty.claim': { method: 'POST', path: '/api/v1/workspace/tasks/:id/claim' }, 'core.duty.handover': { method: 'POST', path: '/api/v1/workspace/tasks/:id/handover' },
  'core.duty.answer': { method: 'POST', path: '/api/v1/workspace/tasks/:id/answer' }, 'core.duty.carry': { method: 'POST', path: '/api/v1/workspace/duties/:id/carry' }, 'core.duty.settle': { method: 'POST', path: '/api/v1/workspace/tasks/:id/settle' },
};

/**
 * One request of the session: the action, its input, the seat it is made with, a signal that ends it, and one idempotency key per intended operation.
 * @bizcity-role CTR INT
 */
export type WorkspaceTransport = (action: string, input: Record<string, unknown>, opts: { seat: string | null; signal: AbortSignal; idempotencyKey?: string }) => Promise<any>;

/**
 * Transport over HTTP: the seat goes in the `x-bizcity-seat` header and the signal reaches `fetch`. Add the app's own action routes to use them through the session.
 * @bizcity-role INT
 */
export function workspaceTransport(routes: ActionRoutes = {}, opts: HttpCallOptions = {}): WorkspaceTransport {
  const all = { ...WORKSPACE_ROUTES, ...routes }, f = opts.fetch ?? globalThis.fetch.bind(globalThis);
  return (action, input, { seat, signal, idempotencyKey }) => createHttpCall(all, {
    ...opts, ...(idempotencyKey ? { idempotencyKey: () => idempotencyKey } : {}),
    headers: () => ({ ...opts.headers?.(), ...(seat ? { 'x-bizcity-seat': seat } : {}) }),
    fetch: ((u: string, init: RequestInit) => f(u, { ...init, signal })) as typeof fetch,
  })(action, input);
}

// [2026-12-21 08:31 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024)
/**
 * `call` for `I18nProvider` / `loadShellCatalog` on a workspace page: labels come from `core.workspace.labels`, which a person holding only seats may read.
 * @bizcity-role UIX INT
 */
export const workspaceLabels = (transport: WorkspaceTransport) => (action: string, input: Record<string, unknown>): Promise<any> => transport(action === 'core.i18n.catalog' ? 'core.workspace.labels' : action, input, { seat: null, signal: new AbortController().signal });

/**
 * Seat as the server lists it (`WorkspaceSeat` of `@bizcity/contracts`).
 * @bizcity-role CTR UIX
 */
export interface SeatInfo { id: string; roleLabel: string; placeCode: string | null; place: { type: string; id?: string }; selectable: boolean; reason: string | null; validTo: string | null; purposes: string[] }
/**
 * One block of a desk frame.
 * @bizcity-role CTR UIX
 */
export interface DeskFrameBlock { key: string; kind: string; titleKey: string; collapsible: boolean; duty: string | null; screens: string[]; masked: string[]; state: string; reason: string | null }
/**
 * Desk frame as the server returns it: structure and rights, no data.
 * @bizcity-role CTR UIX
 */
export interface DeskFrame { state: 'ok' | 'no_seat' | 'missing' | 'ambiguous'; reason: string | null; candidates: string[]; key: string | null; titleKey: string | null; blocks: DeskFrameBlock[] }
/**
 * State of one block on screen. `result` is what the server answered; `error` a request that failed. Neither is ever turned into 0 or an empty list.
 * @bizcity-role CTR UIX
 */
export interface BlockState { phase: 'loading' | 'ready' | 'error'; result: any | null; error: CallError | null }
/**
 * What the screens draw. `epoch` grows on every change of seat, person or validity.
 * @bizcity-role CTR UIX
 */
export interface WorkspaceState {
  epoch: number; phase: 'idle' | 'loading' | 'ready' | 'error'; userId: string | null; seats: SeatInfo[]; current: string | null; issue: string | null; desk: DeskFrame | null;
  context: { contextId: string; seatEndsAt: string | null; asOf: string } | null; blocks: Record<string, BlockState>; error: CallError | null;
}

/**
 * A write started from a card: it keeps the seat the card was opened with. After a change of seat or person it is refused here, so a form filled in for one seat is never sent with another.
 * @bizcity-role CTR GRD
 */
export interface SeatHandle { readonly seat: string; readonly live: boolean; run(action: string, input: Record<string, unknown>, opts?: { idempotencyKey?: string }): Promise<any> }

/**
 * Session of one signed-in person at one desk.
 * @bizcity-role RNT UIX
 */
export interface WorkspaceSession {
  getState(): WorkspaceState;
  subscribe(fn: () => void): () => void;
  /** Start for this person, or `null` when signed out. Another person on the same machine: everything of the previous one is gone before the first request. */
  setUser(userId: string | null): Promise<void>;
  open(): Promise<void>;
  switchSeat(seat: string, machine?: string): Promise<void>;
  loadBlock(block: string): Promise<void>;
  /** Read something else for this seat (queue, duty, the app's own list). Rejects with `WS-SEAT-CHANGED` when the seat changed meanwhile; draw nothing then. */
  read(action: string, input?: Record<string, unknown>): Promise<any>;
  handle(): SeatHandle;
  /** The app's own caches of business data; called on every wipe. Drafts kept on the server are not touched. */
  onWipe(fn: () => void): () => void;
  close(): void;
}

const fail = (reason: string, message: string): CallError => Object.assign(new Error(message), { code: 'CONFLICT', status: 0, details: { reason } });
/**
 * The reason code of a failed call, or null.
 * @bizcity-role UIX FND
 */
export const reasonOf = (e: unknown): string | null => ((e as CallError | null)?.details?.reason as string | undefined) ?? null;
const EMPTY = { seats: [], current: null, issue: null, desk: null, context: null, blocks: {}, error: null };
const DAY_MS = 86_400_000;

/**
 * Create the session. Rules it keeps: a change of seat, person or validity first clears what is on screen and ends open requests, then asks the server;
 * an answer that belongs to an earlier epoch or to another context is dropped; nothing is stored in the browser.
 * @bizcity-role RNT GRD UIX
 */
export function createWorkspaceSession(transport: WorkspaceTransport, opts: { businessDate?: string; timers?: { set(fn: () => void, ms: number): unknown; clear(t: unknown): void }; newKey?: () => string } = {}): WorkspaceSession {
  const timers = opts.timers ?? { set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>) };
  const newKey = opts.newKey ?? (() => globalThis.crypto.randomUUID());
  const subs = new Set<() => void>(), wipes = new Set<() => void>(), day = opts.businessDate ? { businessDate: opts.businessDate } : {};
  let state: WorkspaceState = { epoch: 0, phase: 'idle', userId: null, ...EMPTY }, ctl = new AbortController(), timer: unknown = null;
  const set = (p: Partial<WorkspaceState>) => { state = { ...state, ...p }; for (const fn of [...subs]) fn(); };
  /** Everything of the previous seat goes away in one step, before any request. */
  const wipe = (p: Partial<WorkspaceState> = {}): number => {
    ctl.abort(); ctl = new AbortController();
    if (timer !== null) { timers.clear(timer); timer = null; }
    for (const fn of wipes) fn();
    set({ ...EMPTY, epoch: state.epoch + 1, ...p });
    return state.epoch;
  };
  const old = (epoch: number) => epoch !== state.epoch;
  /** Both times come from the server, so a wrong clock on this machine does not matter. Long waits go day by day: a browser timer cannot hold months. */
  const watchEnd = (epoch: number, left: number) => {
    timer = timers.set(() => { if (!old(epoch)) { if (left > DAY_MS) watchEnd(epoch, left - DAY_MS); else void reopen(); } }, left > DAY_MS ? DAY_MS : Math.max(left, 0) + 250);
  };
  async function load(epoch: number, seat: string | null): Promise<void> {
    set({ phase: 'loading' });
    try {
      const r = await transport('core.workspace.open', { ...(seat ? { seat } : {}), ...day }, { seat: null, signal: ctl.signal });
      if (old(epoch)) return;
      set({ phase: 'ready', seats: r.seats, current: r.current, issue: r.issue, desk: r.desk, context: r.context, error: null });
      if (r.context.seatEndsAt) watchEnd(epoch, Date.parse(r.context.seatEndsAt) - Date.parse(r.context.asOf));
    } catch (e) { if (!old(epoch)) set({ phase: 'error', error: e as CallError }); }
  }
  const reopen = () => load(wipe({ phase: 'loading' }), null);
  const changed = () => fail(WORKSPACE_CLIENT_REASONS.SEAT_CHANGED, 'The seat changed while this was open');
  const call = async (epoch: number, seat: string | null, action: string, input: Record<string, unknown>, key?: string) => {
    if (old(epoch)) throw changed();
    let out: any;
    try { out = await transport(action, input, { seat, signal: ctl.signal, ...(key ? { idempotencyKey: key } : {}) }); } catch (e) {
      if (old(epoch)) throw changed();
      // The seat is gone: what is on screen was read with a right that no longer exists.
      if (SEAT_GONE.has(reasonOf(e) ?? '')) void reopen();
      throw e;
    }
    if (old(epoch)) throw changed();
    return out;
  };
  return {
    getState: () => state,
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
    onWipe(fn) { wipes.add(fn); return () => { wipes.delete(fn); }; },
    async setUser(userId) {
      if (userId === state.userId && state.phase !== 'idle') return;
      const epoch = wipe({ userId, phase: 'idle' });
      if (userId) await load(epoch, null);
    },
    open: () => (state.userId ? reopen() : Promise.resolve()),
    async switchSeat(seat, machine) {
      const epoch = wipe({ phase: 'loading' });
      let error: CallError | null = null;
      try { await transport('core.workspace.switch', { seat, ...(machine ? { machine } : {}) }, { seat: null, signal: ctl.signal, idempotencyKey: newKey() }); } catch (e) { error = e as CallError; }
      if (old(epoch)) return;
      await load(epoch, error ? null : seat);
      if (error && !old(epoch)) set({ error });
    },
    async loadBlock(block) {
      const epoch = state.epoch, seat = state.current, ctx = state.context?.contextId;
      if (!seat) return;
      const put = (b: BlockState) => set({ blocks: { ...state.blocks, [block]: b } });
      put({ phase: 'loading', result: null, error: null });
      try {
        const r = await call(epoch, seat, 'core.workspace.block', { block, seat, ...day });
        // Same seat, but other rights, unit tree or day: what the frame promised no longer holds. Drop the answer and open again.
        if (r.context.seatId !== seat || r.context.contextId !== ctx) { await reopen(); return; }
        put({ phase: 'ready', result: r, error: null });
      } catch (e) { if (!old(epoch)) put({ phase: 'error', result: null, error: e as CallError }); }
    },
    read: (action, input = {}) => call(state.epoch, state.current, action, input),
    handle() {
      const epoch = state.epoch, seat = state.current;
      if (!seat) throw fail('WS-SEAT-REQUIRED', 'Choose a seat first');
      return { seat, get live() { return !old(epoch); }, run: (action, input, o) => call(epoch, seat, action, input, o?.idempotencyKey ?? newKey()) };
    },
    close() { wipe({ userId: null, phase: 'idle' }); subs.clear(); wipes.clear(); },
  };
}

const BLOCK_STATES = new Set(['forbidden', 'scope_empty', 'scope_unknown', 'source_missing', 'source_failed']);
/**
 * The text key explaining a block that carries no data, or null when it does.
 * @bizcity-role UIX FND
 */
export function blockMessageKey(b: BlockState | undefined): string | null {
  if (!b || b.phase === 'loading') return 'state.loading';
  const s = b.phase === 'error' ? 'failed' : String(b.result?.state);
  return s === 'ok' ? null : `ws.state.${BLOCK_STATES.has(s) ? s : 'failed'}`;
}
