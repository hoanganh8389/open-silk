// @bizcity-layer P view
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:38 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — W3 / W4 / W6: the actions of the workspace: open, switch seat, load a block, queue, preview, duties, coverage
/**
 * Mounted by `createServer({ workspace: true })`. Personal actions need only a signed-in user (`SIGNED_IN`): entering one's own desk opens no business data by itself.
 * Every read answers with its context; every write names one seat in the input, and the right is decided again on the stored record.
 */
import { sql, type Kysely } from 'kysely';
import { z } from 'zod';
import { CoverageSchema, DayCountSchema, dutyKey, DutyViewSchema, overallSourceState, QueueItemSchema, WORKSPACE_REASONS as R, WorkspaceBlockResultSchema, WorkspaceContextSchema, WorkspaceFigureSchema, WorkspaceSeatSchema, WorkspaceSourceSchema,
  type Coverage, type DeskTemplate, type QueueItem, type WorkspaceBlockResult, type WorkspacePlace, type WorkspaceReason } from '@bizcity/contracts';
import { defineAction, SIGNED_IN, type ActionContext, type AnyActionDef } from '../core/actions.js';
import type { Permission } from '../core/auth.js';
import { explain, scopeContains } from '../core/authz/engine.js';
import { permissionCatalog } from '../core/authz/scope.js';
import type { AuthzResourceContext, AuthzRole } from '../core/authz/types.js';
import { maskFields } from '../core/field-mask.js';
import { disabledGatedModules } from '../core/module-registry.js';
import { callerLocale, LOCALES, messagesOf } from '../core/i18n.js';
import { sendNotification } from '../core/notify.js';
import { findPort } from '../core/ports.js';
import { registerUserMetaKeys } from '../core/user-meta.js';
import { calendarUnavailable } from '../core/workspace/calendar.js';
import { authorizeSeat, businessDay, contextOf, guarded, locatePlace, onItsDay, openWorkspace, openWorkspaces, publicSeat, requireSeatOf, seatIdOf, seatScope, seatViewer, seatWhere, workspaceError, type ServerSeat, type Workspace } from '../core/workspace/seats.js';
import { findWorkspaceSource, resolveDesk, WORKSPACE_ROSTER, workspaceRegistry } from '../core/workspace/registry.js';
import { type Confirmed, countDay, answerHandover, checkDuty, claimTask, dutyDefs, dutySeatRole, escalateOf, expectedDuties, findDutyRow, offerCarry, offerHandover, providerContext, reevaluateDuties, reopenDuty, seatHolds, settleCarry, signDuty, syncDuties, viewDuty } from './workspace-duty.js';
import { taskEscalateAction } from './collab.js';
import { escalationReach, heldFilters, locateSeats, resolveRole, seatHolders, type SeatColumns } from './task-seat.js';

type Row = Record<string, any>;
const any = (tx: unknown) => tx as Kysely<any>;
/**
 * User-meta key remembering the last chosen seat.
 * @bizcity-role CTR
 */
export const WORKSPACE_SEAT_KEY = 'bizcity.workspace.seat';
registerUserMetaKeys('bizcity', [{ key: WORKSPACE_SEAT_KEY, label: 'Ghế làm việc đang chọn', type: 'string' }]);

const SeatInput = z.string().min(1).max(120).optional().describe('Seat id; empty = the remembered one');
const Day = z.string().date().optional();
const Reason = WorkspaceBlockResultSchema.shape.reason;
const Version = z.number().int().min(1);

/** Open for the caller. `remember` falls back to the saved seat, or to the only usable one; an unusable saved seat is reported, never replaced. */
async function opened(ctx: ActionContext, seat: string | undefined, o: { remember?: boolean; businessDate?: string | undefined } = {}): Promise<Workspace> {
  const saved = !seat && o.remember ? await ctx.userMeta.get(WORKSPACE_SEAT_KEY) as string | undefined : undefined;
  const ws = await openWorkspace(ctx.data.tx, ctx.legacyAuth, { seat: seat ?? saved, businessDate: o.businessDate });
  const usable = ws.seats.filter((s) => s.selectable);
  return !seat && !saved && o.remember && usable.length === 1 ? onItsDay({ ...ws, current: usable[0]! }, o.businessDate) : ws;
}

// ── desk frame ───────────────────────────────────────────────────────────────────────────
const FrameBlock = z.object({ key: z.string(), kind: z.string(), titleKey: z.string(), collapsible: z.boolean(), duty: z.string().nullable(), screens: z.array(z.string()), masked: z.array(z.string()), state: WorkspaceBlockResultSchema.shape.state, reason: Reason });
const Frame = z.object({ state: z.enum(['ok', 'no_seat', 'missing', 'ambiguous']), reason: Reason, candidates: z.array(z.string()), key: z.string().nullable(), version: z.number().int().nullable(), titleKey: z.string().nullable(), blocks: z.array(FrameBlock) });
type FrameOut = z.infer<typeof Frame>;
type BlockGate = { state: WorkspaceBlockResult['state']; reason: WorkspaceReason | null; masked: string[] };
const noFrame = (state: 'no_seat' | 'missing' | 'ambiguous', reason: WorkspaceReason, candidates: string[] = []): FrameOut => ({ state, reason, candidates, key: null, version: null, titleKey: null, blocks: [] });
async function frameOf(desk: DeskTemplate, gate: (b: DeskTemplate['blocks'][number]) => Promise<BlockGate>): Promise<FrameOut> {
  const blocks: FrameOut['blocks'] = [];
  for (const b of desk.blocks) blocks.push({ key: b.key, kind: b.kind, titleKey: b.titleKey, collapsible: b.collapsible, duty: b.duty ?? null, screens: b.screens ?? [], ...await gate(b) });
  return { state: 'ok', reason: null, candidates: [desk.key], key: desk.key, version: desk.version, titleKey: desk.titleKey, blocks };
}
const sourceGate = (b: DeskTemplate['blocks'][number], off: ReadonlySet<string>): BlockGate | null =>
  (b.source && (!findWorkspaceSource(b.source) || off.has(b.source.split('.')[0]!)) ? { state: 'source_missing', reason: R.SOURCE_NOT_REGISTERED, masked: [] } : null);
async function gateFor(ws: Workspace, seat: ServerSeat, b: DeskTemplate['blocks'][number], off: ReadonlySet<string>): Promise<BlockGate> {
  const scope = await seatScope(ws, seat, b.permission, b.purpose);
  if (scope.kind === 'unknown') return { state: 'scope_unknown', reason: scope.reason, masked: [] };
  if (scope.kind === 'empty') return { state: scope.reason === R.NOT_ALLOWED ? 'forbidden' : 'scope_empty', reason: scope.reason, masked: [] };
  const viewer = await seatViewer(ws, seat, Object.values(b.mask ?? {}), b.purpose);
  return sourceGate(b, off) ?? { state: 'ok', reason: null, masked: Object.entries(b.mask ?? {}).filter(([, p]) => !viewer.can(p as Permission)).map(([f]) => f) };
}

/**
 * `core.workspace.open` — seats of the signed-in person, the chosen one, and the frame of its desk without any data.
 * @bizcity-role UIX RNT
 */
export const workspaceOpenAction = defineAction({
  id: 'core.workspace.open', title: 'Mở bàn làm việc', permission: SIGNED_IN, effect: 'read', idempotency: 'natural',
  input: z.object({ seat: SeatInput, businessDate: Day }),
  output: z.object({ context: WorkspaceContextSchema, seats: z.array(WorkspaceSeatSchema), current: z.string().nullable(), issue: Reason, desk: Frame }), expose: { http: { method: 'GET', path: '/api/v1/workspace' } },
  async handler(ctx, { seat, businessDate }) {
    const ws = await opened(ctx, seat, { remember: true, businessDate }), off = await disabledGatedModules(ws.tenantId, ctx.data.tx), cur = ws.current;
    const found = cur ? resolveDesk({ role: cur.role, roleCode: cur.roleCode, placeType: cur.place.type }, off) : null;
    const desk = !cur ? noFrame('no_seat', ws.issue ?? (ws.seats.some((s) => s.selectable) ? R.SEAT_REQUIRED : ws.seats.some((s) => s.reason === R.SCOPE_SOURCE_UNAVAILABLE) ? R.SCOPE_SOURCE_UNAVAILABLE : R.NO_SEAT))
      : found!.desk ? await frameOf(found!.desk, (b) => gateFor(ws, cur, b, off)) : noFrame(found!.reason === R.DESK_AMBIGUOUS ? 'ambiguous' : 'missing', found!.reason!, found!.candidates);
    return { context: contextOf(ws), seats: ws.seats.map(publicSeat), current: cur?.id ?? null, issue: ws.issue, desk };
  },
});
/**
 * `core.workspace.switch` — choose the seat to work from. Remembered for the person; each switch leaves one evidence row (person, seat, machine, time) that nobody can edit.
 * @bizcity-role UIX TRS
 */
export const workspaceSwitchAction = defineAction({
  id: 'core.workspace.switch', title: 'Đổi ghế làm việc', permission: SIGNED_IN, effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ seat: z.string().min(1).max(120), machine: z.string().max(80).optional() }), output: z.object({ context: WorkspaceContextSchema, seat: WorkspaceSeatSchema }),
  expose: { http: { method: 'POST', path: '/api/v1/workspace/switch' } }, evidence: { objectType: 'seat', objectId: (i) => i.seat },
  async handler(ctx, { seat }) {
    const ws = await opened(ctx, seat), chosen = requireSeatOf(ws);
    ctx.evidence.note('previousSeat', await ctx.userMeta.get(WORKSPACE_SEAT_KEY) ?? null);
    await ctx.userMeta.set(WORKSPACE_SEAT_KEY, chosen.id);
    return { context: contextOf(ws), seat: publicSeat(chosen) };
  },
});
/**
 * `core.workspace.block` — data of one block for one seat. Permission, scope and masks are checked again here; a failing source answers with its state, never with 0 or an empty list.
 * @bizcity-role UIX GRD
 */
export const workspaceBlockAction = defineAction({
  id: 'core.workspace.block', title: 'Đọc một khối của bàn', permission: SIGNED_IN, effect: 'read', idempotency: 'natural',
  input: z.object({ block: z.string(), seat: z.string().min(1).max(120), businessDate: Day }), output: WorkspaceBlockResultSchema, expose: { http: { method: 'GET', path: '/api/v1/workspace/blocks/:block' } },
  async handler(ctx, { block, seat, businessDate }) {
    const ws = await opened(ctx, seat, { businessDate }), base = { context: contextOf(ws), block, figures: [], rows: [], sources: [], sourceState: 'unknown' as const, masked: [], refs: [] };
    const cur = requireSeatOf(ws), off = await disabledGatedModules(ws.tenantId, ctx.data.tx);
    const b = resolveDesk({ role: cur.role, roleCode: cur.roleCode, placeType: cur.place.type }, off).desk?.blocks.find((x) => x.key === block);
    if (!b) throw workspaceError('validation', R.BLOCK_UNKNOWN, `Bàn của ghế này không có khối "${block}"`, { field: 'block' });
    const gate = await gateFor(ws, cur, b, off);
    if (gate.state !== 'ok') return { ...base, state: gate.state, reason: gate.reason };
    if (!b.source) return { ...base, state: 'ok' as const, reason: null };
    if (ws.calendar?.state === 'unknown') return { ...base, state: 'source_failed' as const, reason: R.CALENDAR_UNAVAILABLE }; // [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) — no figures for a guessed day
    const scope = await seatScope(ws, cur, b.permission, b.purpose);
    const got = await guarded(ctx.data.tx, async () => {
      const out = await findWorkspaceSource(b.source!)!.load({ ...providerContext(ctx.data.tx, ws.tenantId, ws.businessDate, b.source!.split('.')[0]!), seat: { id: cur.id, role: cur.role, place: cur.place }, scope, where: (c) => seatWhere(scope, c) });
      return { figures: z.array(WorkspaceFigureSchema).parse(out.figures ?? []), rows: z.array(z.record(z.string(), z.unknown())).parse(out.rows ?? []), sources: z.array(WorkspaceSourceSchema).parse(out.sources), refs: out.refs ?? [] };
    });
    if (!got.ok) return { ...base, state: 'source_failed' as const, reason: R.SOURCE_FAILED };
    const { value, masked } = maskFields(got.value, (b.mask ?? {}) as Record<string, Permission>, await seatViewer(ws, cur, Object.values(b.mask ?? {}), b.purpose));
    return { ...base, ...value, state: 'ok' as const, reason: null, sourceState: overallSourceState(value.sources), masked };
  },
});
/**
 * `core.workspace.preview` — the desk a role would get, for the person who assigns roles: structure, rights and masks only. It holds no data, and its seat id is refused by every write.
 * @bizcity-role UIX GRD
 */
export const workspacePreviewAction = defineAction({
  id: 'core.workspace.preview', title: 'Xem trước bàn của một vai', permission: 'users:write', effect: 'read', idempotency: 'natural',
  input: z.object({ role: z.string().min(1).max(60), placeType: z.enum(['tenant', 'branch', 'warehouse', 'org_unit']) }), output: z.object({ seat: z.string(), desk: Frame }), expose: { http: { method: 'GET', path: '/api/v1/workspace/preview' } },
  async handler(ctx, { role, placeType }) {
    const tx = ctx.data.tx, tenantId = ctx.tenant.id, col = await resolveRole(tx, tenantId, role, 'role'), off = await disabledGatedModules(tenantId, tx);
    const { loadRoles } = await import('../core/authz/store.js');
    const def: AuthzRole | undefined = (await loadRoles(tx, tenantId, col.tenantRole ? [col.tenantRole] : [])).get(col.role ? `system:${col.role}` : `tenant:${col.tenantRole}`);
    const found = resolveDesk({ role, roleCode: def?.code ?? role, placeType }, off), seat = `preview:${role}@${placeType}`;
    if (!found.desk) return { seat, desk: noFrame(found.reason === R.DESK_AMBIGUOUS ? 'ambiguous' : 'missing', found.reason, found.candidates) };
    const catalog = await permissionCatalog();
    const can = (permission: string) => !!def && explain({ principal: { kind: 'user', id: '0' }, permission, purpose: 'operate', now: new Date(), authzVersion: 0, catalog, roles: new Map([[def.id, def]]),
      assignments: [{ id: 'preview', principalKind: 'user', principalId: '0', roleId: def.id, scopes: [{ kind: 'all' }], purposes: ['operate'] }] }).allowed;
    return { seat, desk: await frameOf(found.desk, async (b) => (can(b.permission) ? sourceGate(b, off) ?? { state: 'ok', reason: null, masked: Object.entries(b.mask ?? {}).filter(([, p]) => !can(p)).map(([f]) => f) } : { state: 'forbidden', reason: R.NOT_ALLOWED, masked: [] })) };
  },
});

// ── work queue ───────────────────────────────────────────────────────────────────────────
const PAGE = 500, MOST = 5000;
/**
 * `core.workspace.queue` — open work reached through every usable seat of the person (or one, when `seat` is given), each piece once with all the seats that reach it.
 * When the unit tree cannot be read the state says so: work may be missing from the list.
 * @bizcity-role DOC UIX
 */
export const workspaceQueueAction = defineAction({
  id: 'core.workspace.queue', title: 'Việc của tôi theo ghế', permission: SIGNED_IN, effect: 'read', idempotency: 'natural',
  input: z.object({ seat: SeatInput }), output: z.object({ context: WorkspaceContextSchema, state: z.enum(['ok', 'scope_unknown']), reason: Reason, truncated: z.boolean(), items: z.array(QueueItemSchema) }), expose: { http: { method: 'GET', path: '/api/v1/workspace/queue' } },
  async handler(ctx, { seat }) {
    const ws = await opened(ctx, seat), tx = ctx.data.tx, me = ws.userId;
    if (seat) requireSeatOf(ws);
    const seats = seat ? [ws.current!] : ws.seats.filter((s) => s.selectable);
    const base = () => any(tx).selectFrom('entity_tasks').selectAll().where('tenant_id', '=', ws.tenantId).where('status', '=', 'open').orderBy('id');
    const rows = new Map<string, { row: Row; seats: string[] }>(); let truncated = false;
    const system = seats.filter((s) => s.roleId.startsWith('system:')).map((s) => s.role), tenant = seats.filter((s) => s.role.startsWith('tenant:')).map((s) => s.role.slice(7));
    if (seats.length) {
      let after = '0', scanned = 0;
      for (;;) {
        const page = await base().where('id', '>', after).where('seat_scope_type', 'is not', null).where(sql<boolean>`(seat_role = ANY(${system}::text[]) OR seat_tenant_role_id = ANY(${tenant}::bigint[]))`).limit(PAGE).execute() as Row[];
        const where = await locateSeats(tx, ws.tenantId, page as SeatColumns[]);
        for (const row of page) { const hit = seats.filter((s) => seatHolds(s, row as SeatColumns, where(row as SeatColumns))).map((s) => s.id); if (hit.length) rows.set(String(row.id), { row, seats: hit }); }
        scanned += page.length;
        if (page.length < PAGE) break;
        if (scanned >= MOST) { truncated = true; break; }
        after = String(page.at(-1)!.id);
      }
    }
    if (!seat) {
      const own = await base().where(sql<boolean>`(assignee_user_id = ${me} OR handover_to_user_id = ${me})`).limit(PAGE).execute() as Row[];
      const esc = await base().where('escalated_at', 'is not', null).where((await heldFilters(tx, ws.tenantId, me)).escalated).limit(PAGE).execute() as Row[]; // [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024), L-230
      truncated ||= own.length === PAGE || esc.length === PAGE;
      for (const row of [...own, ...esc]) if (!rows.has(String(row.id))) rows.set(String(row.id), { row, seats: [] });
    }
    // Who else is on it: by the same rules as their own desk.
    const others = await openWorkspaces(tx, ws.tenantId, [...new Set([...rows.values()].map((x) => x.row.claimed_by_user_id && String(x.row.claimed_by_user_id)).filter((u) => u && u !== me))]);
    const seated = [...rows.values()].filter((x) => x.row.seat_scope_type).map((x) => x.row as SeatColumns), at = await locateSeats(tx, ws.tenantId, seated);
    const duties = [...rows.values()].map((x) => x.row.duty_id).filter((x) => x != null).map(String);
    const steps = new Map((duties.length ? await any(tx).selectFrom('workspace_duties').select(['id', 'step', 'duty_type']).where('id', 'in', duties).execute() as Row[] : []).map((d) => [String(d.id), d]));
    const defs = new Map((await dutyDefs(tx, ws.tenantId)).map((d) => [d.type, d])), today = businessDay(ws.now); // a task somebody dated by hand has no store calendar; a duty carries its hour
    const items = [...rows.values()].map(({ row, seats: ids }): QueueItem => {
      const claimer = row.claimed_by_user_id && String(row.claimed_by_user_id), duty = row.duty_id != null ? steps.get(String(row.duty_id)) : undefined;
      const due = row.due_date ? (row.due_date instanceof Date ? row.due_date.toISOString() : String(row.due_date)).slice(0, 10) : null, dueAt = row.due_at ? new Date(row.due_at).toISOString() : null;
      const c = row as SeatColumns;
      return { key: `${row.ref}|${duty?.step ?? row.id}`, taskId: String(row.id), ref: row.ref, title: row.title, titleKey: duty ? defs.get(duty.duty_type)?.titleKey ?? null : null, dutyId: row.duty_id != null ? String(row.duty_id) : null, dutyType: duty?.duty_type ?? null, step: duty?.step ?? '',
        seats: ids, due, dueAt, overdue: dueAt ? new Date(dueAt) < ws.now : !!due && due < today, version: row.version, handoverToMe: String(row.handover_to_user_id ?? '') === me,
        carry: row.carry_duty_id != null ? { dutyId: String(row.carry_duty_id), codes: row.carry_codes, reason: row.carry_reason } : null,
        claim: !claimer ? 'none' : claimer === me ? (ids.length || seat ? 'mine' : 'stale') : others.get(claimer)?.seats.some((s) => seatHolds(s, c, at(c))) ? 'other' : 'stale' };
    }).sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.dueAt ?? a.due ?? '9999').localeCompare(b.dueAt ?? b.due ?? '9999') || Number(a.taskId) - Number(b.taskId));
    const blind = ws.seats.some((s) => s.reason === R.SCOPE_SOURCE_UNAVAILABLE);
    return { context: contextOf(ws), state: blind ? 'scope_unknown' as const : 'ok' as const, reason: blind ? R.SCOPE_SOURCE_UNAVAILABLE : null, truncated, items };
  },
});

const TaskOut = z.object({ taskId: z.string(), version: z.number().int(), claimedBy: z.string().nullable(), handoverTo: z.string().nullable() });
const taskOut = (r: Row) => ({ taskId: String(r.id), version: r.version as number, claimedBy: r.claimed_by_user_id ? String(r.claimed_by_user_id) : null, handoverTo: r.handover_to_user_id ? String(r.handover_to_user_id) : null });
const TaskIn = z.object({ id: z.string().regex(/^\d{1,18}$/), seat: z.string().min(1).max(120), version: Version });
const taskEvidence = { objectType: 'task', objectId: (i: { id: string }) => i.id };
/**
 * `core.duty.claim` — take one piece of work of a seat, with that seat.
 * @bizcity-role DOC
 */
export const dutyClaimAction = defineAction({
  id: 'core.duty.claim', title: 'Nhận việc của ghế', permission: SIGNED_IN, effect: 'write', idempotency: 'required', sideEffects: ['documents'], input: TaskIn, output: TaskOut, expose: { http: { method: 'POST', path: '/api/v1/workspace/tasks/:id/claim' } }, evidence: taskEvidence,
  async handler(ctx, { id, seat, version }) { ctx.evidence.note('seat', seat); return taskOut(await claimTask(await opened(ctx, seat), id, version)); },
});
/**
 * `core.duty.handover` — offer claimed work to another holder of the seat; it stays with the giver until accepted.
 * @bizcity-role DOC
 */
export const dutyHandoverAction = defineAction({
  id: 'core.duty.handover', title: 'Bàn giao việc', permission: SIGNED_IN, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: TaskIn.extend({ to: z.string().regex(/^\d{1,18}$/), reason: z.string().trim().min(3).max(500) }), output: TaskOut, expose: { http: { method: 'POST', path: '/api/v1/workspace/tasks/:id/handover' } }, evidence: taskEvidence,
  async handler(ctx, { id, seat, version, to, reason }) {
    ctx.evidence.note('seat', seat);
    const row = await offerHandover(await opened(ctx, seat), id, to, reason, version);
    await sendNotification(ctx.data.tx, ctx.tenant.id, 'core.task', { to: { userId: to }, title: `Bàn giao: ${row.title}`, body: 'Mở bàn làm việc để nhận hoặc từ chối', dedupeKey: `task:${id}:handover:${row.version}` });
    return taskOut(row);
  },
});
/**
 * `core.duty.answer` — the receiver accepts or declines a handover; the giver may withdraw it with `accept: false`.
 * @bizcity-role DOC
 */
export const dutyAnswerAction = defineAction({
  id: 'core.duty.answer', title: 'Nhận / từ chối bàn giao', permission: SIGNED_IN, effect: 'write', idempotency: 'required', sideEffects: ['documents'], input: TaskIn.extend({ accept: z.boolean() }), output: TaskOut, expose: { http: { method: 'POST', path: '/api/v1/workspace/tasks/:id/answer' } }, evidence: taskEvidence,
  async handler(ctx, { id, seat, version, accept }) { ctx.evidence.note('seat', seat); return taskOut(await answerHandover(await opened(ctx, seat), id, accept, version)); },
});

// ── duties ───────────────────────────────────────────────────────────────────────────────
const DutyOut = DutyViewSchema.extend({ context: WorkspaceContextSchema });
const DutyIn = z.object({ id: z.string().regex(/^\d{1,18}$/), seat: z.string().min(1).max(120) });
const dutyEvidence = { objectType: 'duty', objectId: (i: { id: string }) => i.id };
// [2026-12-22 08:40 PM Johnny Chu - Chu Hoàng Anh] BA-C7 (ADR-0024 amendment 5) — the receipt of this write is the confirmation code; its notes say what was confirmed
const noteConfirmed = (ctx: { evidence: { note(k: string, v: unknown): void } }, c: Confirmed) => { ctx.evidence.note('seat', c.seat); ctx.evidence.note('decision', c.decision); ctx.evidence.note('revision', c.revision); ctx.evidence.note('inputHash', c.inputHash); };
/**
 * `core.duty.get` — one duty: state, latest check, history, and what the chosen seat may do.
 * @bizcity-role DOC UIX
 */
export const dutyGetAction = defineAction({
  id: 'core.duty.get', title: 'Xem một nghĩa vụ', permission: SIGNED_IN, effect: 'read', idempotency: 'natural', input: DutyIn.extend({ seat: SeatInput }), output: DutyOut, expose: { http: { method: 'GET', path: '/api/v1/workspace/duties/:id' } },
  async handler(ctx, { id, seat }) { const ws = await opened(ctx, seat); return { ...await viewDuty(ws, id), context: contextOf(ws) }; },
});
/**
 * `core.duty.check` — run the registered check now and keep the result as a new revision when something changed.
 * @bizcity-role EVT
 */
export const dutyCheckAction = defineAction({
  id: 'core.duty.check', title: 'Kiểm nghĩa vụ', permission: SIGNED_IN, effect: 'write', idempotency: 'natural', sideEffects: ['analysis'], input: DutyIn, output: DutyOut, expose: { http: { method: 'POST', path: '/api/v1/workspace/duties/:id/check' } }, evidence: dutyEvidence,
  async handler(ctx, { id, seat }) { const ws = await opened(ctx, seat); ctx.evidence.note('seat', seat); await checkDuty(ws, id); return { ...await viewDuty(ws, id), context: contextOf(ws) }; },
});
/**
 * `core.duty.sign` — sign one duty on the exact revision the person saw.
 * @bizcity-role EVT GRD
 */
export const dutySignAction = defineAction({
  id: 'core.duty.sign', title: 'Ký chốt nghĩa vụ', permission: SIGNED_IN, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: DutyIn.extend({ revision: Version, reason: z.string().max(500).optional(), carryForward: z.array(z.string().max(60)).max(50).optional() }), output: DutyOut, expose: { http: { method: 'POST', path: '/api/v1/workspace/duties/:id/sign' } }, evidence: dutyEvidence,
  async handler(ctx, { id, seat, revision, reason, carryForward }) {
    await identify(ctx, 'core.duty.sign');
    const ws = await opened(ctx, seat), done = await signDuty(ws, id, { revision, reason, carryForward });
    noteConfirmed(ctx, done);
    return { ...await viewDuty(ws, id), context: contextOf(ws) };
  },
});
// [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024), L-228
/**
 * `core.duty.carry` — offer what is left of a duty to a seat, with a reason and a new due time. The receiver takes it with `core.duty.claim`; only then can the duty be signed with `carryForward`.
 * Without `to` it goes to the seat of the duty itself.
 * @bizcity-role EVT GRD
 */
export const dutyCarryAction = defineAction({
  id: 'core.duty.carry', title: 'Chuyển tiếp phần còn lại', permission: SIGNED_IN, effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: DutyIn.extend({ revision: Version, reason: z.string().trim().min(3).max(500), dueAt: z.string().datetime({ offset: true }),
    to: z.object({ role: z.string().min(1).max(60), scope: z.object({ type: z.enum(['tenant', 'branch', 'warehouse', 'org_unit']), id: z.string().regex(/^\d{1,18}$/).optional() }) }).optional() }),
  output: DutyOut, expose: { http: { method: 'POST', path: '/api/v1/workspace/duties/:id/carry' } }, evidence: dutyEvidence,
  async handler(ctx, { id, seat, ...o }) {
    await identify(ctx, 'core.duty.carry');
    const ws = await opened(ctx, seat), task = await offerCarry(ws, id, o);
    ctx.evidence.note('seat', seat); ctx.evidence.note('task', String(task.id)); ctx.evidence.note('codes', task.carry_codes);
    for (const userId of await seatHolders(ctx.data.tx, ctx.tenant.id, task as SeatColumns)) await sendNotification(ctx.data.tx, ctx.tenant.id, 'core.task', { to: { userId }, title: `Cần người nhận: ${task.title}`, body: 'Mở bàn làm việc để nhận phần còn lại', dedupeKey: `task:${task.id}:carry:${userId}` });
    return { ...await viewDuty(ws, id), context: contextOf(ws) };
  },
});
/**
 * `core.duty.settle` — end a remainder: the check runs again, and only when it no longer reports the differences is the task closed.
 * @bizcity-role EVT
 */
export const dutySettleAction = defineAction({
  id: 'core.duty.settle', title: 'Kết thúc phần còn lại', permission: SIGNED_IN, effect: 'write', idempotency: 'required', sideEffects: ['documents'], input: TaskIn, output: TaskOut, expose: { http: { method: 'POST', path: '/api/v1/workspace/tasks/:id/settle' } }, evidence: taskEvidence,
  async handler(ctx, { id, seat, version }) { await identify(ctx, 'core.duty.settle'); ctx.evidence.note('seat', seat); return taskOut(await settleCarry(await opened(ctx, seat), id, version)); },
});
/**
 * `core.duty.reopen` — reopen a signed duty with a reason; the signature stays in the history.
 * @bizcity-role EVT GRD
 */
export const dutyReopenAction = defineAction({
  id: 'core.duty.reopen', title: 'Mở lại nghĩa vụ đã ký', permission: SIGNED_IN, effect: 'write', idempotency: 'required', sideEffects: ['documents'], input: DutyIn.extend({ reason: z.string().trim().min(3).max(500) }), output: DutyOut, expose: { http: { method: 'POST', path: '/api/v1/workspace/duties/:id/reopen' } }, evidence: dutyEvidence,
  async handler(ctx, { id, seat, reason }) { await identify(ctx, 'core.duty.reopen'); const ws = await opened(ctx, seat); noteConfirmed(ctx, await reopenDuty(ws, id, reason)); return { ...await viewDuty(ws, id), context: contextOf(ws) }; },
});
/**
 * `core.duty.sync` — create the duties of a day; run it on a schedule.
 * @bizcity-role EVT
 */
export const dutySyncAction = defineAction({
  id: 'core.duty.sync', title: 'Lập nghĩa vụ trong ngày', permission: 'documents:write', effect: 'write', idempotency: 'natural', sideEffects: ['documents'], input: z.object({ businessDate: z.string().date() }),
  output: z.object({ created: z.number().int(), existing: z.number().int(), withoutSeat: z.number().int(), withoutCalendar: z.number().int(), unknownTypes: z.array(z.string()) }), expose: { http: { method: 'POST', path: '/api/v1/workspace/duties/sync' } },
  handler: (ctx, { businessDate }) => syncDuties(ctx.data.tx, ctx.tenant.id, businessDate, ctx.actor.id),
});
/**
 * `core.duty.reevaluate` — evaluate the checked duties of a day again; run it on a schedule as a net under the event subscribers.
 * @bizcity-role EVT
 */
export const dutyReevaluateAction = defineAction({
  id: 'core.duty.reevaluate', title: 'Kiểm lại nghĩa vụ khi dữ liệu tới muộn', permission: 'documents:write', effect: 'write', idempotency: 'natural', sideEffects: ['documents'], input: z.object({ businessDate: z.string().date(), type: z.string().max(80).optional() }),
  output: z.object({ changed: z.array(z.string()), unchanged: z.number().int(), failed: z.array(z.string()) }), expose: { http: { method: 'POST', path: '/api/v1/workspace/duties/reevaluate' } },
  handler: (ctx, { businessDate, type }) => reevaluateDuties(ctx.data.tx, ctx.tenant.id, { businessDate, ...(type ? { type } : {}) }, ctx.actor.id),
});

// [2026-12-22 01:21 PM Johnny Chu - Chu Hoàng Anh] BA-C5 (ADR-0024), L-235 — the HR app owns the link between an account and a person (Q-BA-2); the core reads it and refuses to guess
type Person = { ref: string; name: string; userId: string | null };
/** The app's staff list: `undefined` = not connected, `null` = cannot tell now. */
async function rosterOf(ctx: ActionContext, actionId: string): Promise<readonly Person[] | null | undefined> {
  const tx = ctx.data.tx, got = await guarded(tx, async () => {
    const port = findPort<{ people(): Promise<readonly Person[] | null> }>(WORKSPACE_ROSTER.name, { tx, auth: ctx.legacyAuth, tenantId: ctx.tenant.id, actionId, effect: 'read', dryRun: false });
    return port ? { list: await port.people() } : undefined;
  });
  return !got.ok ? null : got.value && got.value.list;
}
/**
 * Name the person behind the caller for a step that must say who did it (sign, reopen, hand on a remainder, close it). Two people on one account refuses the step;
 * not on the list, or a list that cannot answer, lets it go on and is written into the evidence as such.
 */
async function identify(ctx: ActionContext, actionId: string): Promise<void> {
  const list = await rosterOf(ctx, actionId), me = /^user:(\d+)$/.exec(ctx.actor.id)?.[1];
  const refs = list ? list.filter((p) => p.userId != null && String(p.userId) === me).map((p) => p.ref) : [];
  if (refs.length > 1) throw workspaceError('conflict', R.PERSON_AMBIGUOUS, `Tài khoản này đang gắn với ${refs.length} nhân sự (${refs.join(', ')}) — sửa liên kết ở danh sách nhân sự trước khi làm bước cần nêu người`, { people: refs });
  ctx.evidence.note('person', list === undefined ? { state: 'not_connected', ref: null } : list === null ? { state: 'unknown', ref: null } : { state: refs.length ? 'one' : 'none', ref: refs[0] ?? null });
}

// [2026-12-22 08:04 PM Johnny Chu - Chu Hoàng Anh] BA-C6 (ADR-0024)
/**
 * `core.workspace.day` — one business day of a duty type, counted over the places that should close it and that the chosen seat can see: how many closed clean, with a remainder, are blocked,
 * wait for a signature, need a new check, or were never created. Read only. Without a named day: the day of the seat's place.
 * @bizcity-role TRS UIX
 */
export const workspaceDayAction = defineAction({
  id: 'core.workspace.day', title: 'Đếm chốt một ngày', permission: SIGNED_IN, effect: 'read', idempotency: 'natural',
  input: z.object({ type: z.string().min(3).max(80), seat: z.string().min(1).max(120), businessDate: Day }), output: DayCountSchema, expose: { http: { method: 'GET', path: '/api/v1/workspace/day' } },
  async handler(ctx, { type, seat, businessDate }) {
    const ws = await opened(ctx, seat, { businessDate });
    if (ws.calendar?.state === 'unknown') throw calendarUnavailable();
    return { ...await countDay(ws, type, ws.businessDate), context: contextOf(ws) };
  },
});

// ── coverage ─────────────────────────────────────────────────────────────────────────────
type PersonGap = Coverage['people']['gaps'][number]['reasons'][number];
/**
 * `core.workspace.coverage` — who has no usable desk, and which expected duty nobody can do or sign. Built from the staff list and the organisation, so it works on a day without a single document.
 * It reports; it never grants a right.
 * @bizcity-role TRS UIX
 */
export const workspaceCoverageAction = defineAction({
  id: 'core.workspace.coverage', title: 'Độ phủ người và việc', permission: 'users:write', effect: 'read', idempotency: 'natural', input: z.object({ businessDate: Day }), output: CoverageSchema, expose: { http: { method: 'GET', path: '/api/v1/workspace/coverage' } },
  async handler(ctx, { businessDate }) {
    const tx = ctx.data.tx, me = await opened(ctx, undefined, { businessDate }), tenantId = ctx.tenant.id, off = await disabledGatedModules(tenantId, tx);
    if (me.calendar?.state === 'unknown') throw calendarUnavailable(); // [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024)
    const people = (await rosterOf(ctx, 'core.workspace.coverage')) ?? null;
    const accounts = new Map<string, number>(); for (const p of people ?? []) if (p.userId != null) accounts.set(String(p.userId), (accounts.get(String(p.userId)) ?? 0) + 1);
    const users = await any(tx).selectFrom('users').select('id').where('tenant_id', '=', tenantId).where('is_active', '=', true).orderBy('id').execute() as Row[];
    const all = await openWorkspaces(tx, tenantId, users.map((u) => String(u.id)));

    const gapOf = async (userId: string | null): Promise<PersonGap[]> => {
      if (!userId) return ['NO_ACCOUNT'];
      const w = all.get(userId);
      if (!w) return ['ACCOUNT_INACTIVE'];
      const usable = w.seats.filter((s) => s.selectable);
      if (!usable.length) return [w.seats.some((s) => s.status !== 'scope_unset') ? 'SEAT_INACTIVE' : 'NO_SEAT'];
      const why = new Set<PersonGap>();
      for (const s of usable) {
        const d = resolveDesk({ role: s.role, roleCode: s.roleCode, placeType: s.place.type }, off);
        if (!d.desk) { why.add(d.reason === R.DESK_AMBIGUOUS ? 'DESK_AMBIGUOUS' : 'DESK_MISSING'); continue; }
        const lacks: boolean[] = [];
        for (const b of d.desk.blocks) lacks.push((await seatScope(w, s, b.permission, b.purpose)).kind === 'empty');
        if (!lacks.includes(true)) return [];
        why.add('MISSING_PERMISSION');
      }
      return [...why];
    };
    const gaps: Coverage['people']['gaps'] = [];
    for (const p of people ?? []) { const reasons = await gapOf(p.userId); if (p.userId != null && accounts.get(String(p.userId))! > 1) reasons.push('PERSON_AMBIGUOUS'); if (reasons.length) gaps.push({ ref: p.ref, name: p.name, userId: p.userId, reasons }); }

    const unknownTypes: string[] = [], dutyGaps: Coverage['duties']['gaps'] = []; let total = 0;
    const places = new Map<string, AuthzResourceContext | null>();
    const locate = async (p: WorkspacePlace) => { const k = seatIdOf('', p); if (!places.has(k)) places.set(k, await locatePlace(tx, tenantId, p)); return places.get(k)!; };
    const reach = await escalationReach(tx, tenantId, users.map((u) => String(u.id)));
    for (const def of await dutyDefs(tx, tenantId)) {
      const list = await expectedDuties(tx, tenantId, def, me.businessDate);
      if (!list) { unknownTypes.push(def.type); continue; }
      const role = await dutySeatRole(tx, tenantId, def.seatRole), up = await escalateOf(tx, tenantId, def), hasUp = !!(up.escalate_role || up.escalate_tenant_role_id);
      for (const { dueAt: _d, ...identity } of list) {
        total++;
        const where = await locate(identity.place), reasons: Coverage['duties']['gaps'][number]['reasons'] = [];
        const cols = role && { ...role, seat_scope_type: identity.place.type, seat_scope_id: identity.place.id ?? null } as SeatColumns;
        if (!cols || ![...all.values()].some((w) => w.seats.some((s) => seatHolds(s, cols, where)))) reasons.push('NO_HOLDER');
        let signer = false;
        for (const w of all.values()) { for (const s of w.seats) if (where && s.selectable && s.assignments.some((a) => a.purposes.includes('approve') && a.scopes.some((x) => scopeContains(x, where))) && (await authorizeSeat(w, s, def.signPermission, { ...where, amount: 0, createdBy: 'system:none' }, 'approve')).allowed) { signer = true; break; } if (signer) break; }
        if (!signer) reasons.push('NO_SIGNER');
        // [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024), L-229 — a way up that nobody stands on is no way up. A place that cannot be located is already reported as NO_HOLDER.
        if (!hasUp || (where && !await reach(up, { seat_role: null, seat_tenant_role_id: null, seat_scope_type: identity.place.type, seat_scope_id: identity.place.id ?? null }))) reasons.push('NO_ESCALATION');
        const row = await findDutyRow(tx, tenantId, identity);
        if (!row) reasons.push('NOT_CREATED');
        else {
          const task = await any(tx).selectFrom('entity_tasks').selectAll().where('duty_id', '=', row.id).where('status', '=', 'open').executeTakeFirst() as Row | undefined;
          if (task?.claimed_by_user_id && !all.get(String(task.claimed_by_user_id))?.seats.some((s) => seatHolds(s, task as SeatColumns, where))) reasons.push('CLAIM_STALE');
        }
        if (reasons.length) dutyGaps.push({ key: dutyKey(identity), identity, reasons });
      }
    }
    const dutiesKnown = !unknownTypes.length;
    return { context: contextOf(me), people: { measured: !!people, total: people?.length ?? null, covered: people ? people.length - gaps.length : null, gaps },
      duties: { measured: dutiesKnown, unknownTypes, total: dutiesKnown ? total : null, covered: dutiesKnown ? total - dutyGaps.length : null, gaps: dutyGaps } };
  },
});

// [2026-12-21 08:31 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — someone who holds only seats has no `documents:read`, so `core.i18n.catalog` refuses them and every title would show as a raw key
/**
 * Labels (never data) of the modules that registered a desk, a source or a duty, for any signed-in person. Same answer shape as `core.i18n.catalog`.
 * @bizcity-role UIX
 */
export const workspaceLabelsAction = defineAction({
  id: 'core.workspace.labels', title: 'Nhãn của bàn làm việc', permission: SIGNED_IN, effect: 'read', idempotency: 'natural', input: z.object({ locale: z.enum(LOCALES).optional() }),
  output: z.object({ locale: z.enum(LOCALES), source: z.enum(['requested', 'user', 'tenant', 'default']), messages: z.record(z.string(), z.record(z.string(), z.string())) }), expose: { http: { method: 'GET', path: '/api/v1/workspace/labels' } },
  async handler(ctx, { locale }) {
    const r = workspaceRegistry(), { locale: chosen, source } = await callerLocale(ctx, locale), ns = new Set([...r.sources.map((x) => x.key.split('.')[0]!), ...[...r.desks, ...r.duties].map((x) => x.titleKey.split(':')[0]!), ...r.desks.flatMap((x) => x.blocks.map((b) => b.titleKey.split(':')[0]!))]);
    return { locale: chosen, source, messages: messagesOf(chosen, ns) };
  },
});
/**
 * Every workspace action, mounted by `createServer({ workspace: true })`. `core.task.escalate` is among them: without it a declared `escalateRole` would never be used.
 * @bizcity-role RNT
 */
export const WORKSPACE_ACTIONS = [workspaceOpenAction, workspaceSwitchAction, workspaceBlockAction, workspacePreviewAction, workspaceQueueAction, dutyClaimAction, dutyHandoverAction, dutyAnswerAction, dutyGetAction, dutyCheckAction, dutySignAction, dutyCarryAction, dutySettleAction, dutyReopenAction,
  dutySyncAction, dutyReevaluateAction, taskEscalateAction, workspaceCoverageAction, workspaceDayAction, workspaceLabelsAction] as unknown as readonly AnyActionDef[];
