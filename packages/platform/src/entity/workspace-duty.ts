// @bizcity-layer P view
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:38 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — W4 / W5: duties on entity_tasks: create, claim, hand over, check, sign, late data, reopen
/**
 * Three independent axes, never merged: source (complete / missing / unknown), check (not run / pending / match / mismatch), decision (none / signed / reopened / recheck).
 * The state shown is `closingState()` of the contract. Check runs and decisions are append-only; the decision, its evidence and its event are written in the caller's transaction.
 */
import { createHash } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import { closingState, DutyCheckSchema, dutyKey, type DayCount, overallSourceState, WORKSPACE_REASONS as R, type DutyCheck, type DutyIdentity, type DutyView, type WorkspacePlace } from '@bizcity/contracts';
import { asModuleRole } from '../db/module-db.js';
import type { Db } from '../db/client.js';
import { Errors } from '../core/errors.js';
import { emitEvent } from '../core/events.js';
import { disabledGatedModules } from '../core/module-registry.js';
import { isKnownRole } from '../core/roles.js';
import { t } from '../core/i18n.js';
import { scopeContains } from '../core/authz/engine.js';
import type { AuthzResourceContext } from '../core/authz/types.js';
import { authorizeSeat, businessDay, guarded, locatePlace, locatePlaces, openWorkspaces, seatScope, seatSees, requireSeatAccess, requireSeatOf, workspaceError, type ServerSeat, type Workspace } from '../core/workspace/seats.js';
import { findDuty, workspaceRegistry, type DutyDef, type WorkspaceProviderContext } from '../core/workspace/registry.js';
import { dayEnds } from '../core/workspace/calendar.js';
import { resolveSeat, type SeatColumns, type TaskSeat } from './task-seat.js';

type Row = Record<string, any>;
const any = (tx: unknown) => tx as Kysely<any>;
const sha = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const iso = (x: unknown): string => new Date(x as string).toISOString();
const day = (x: unknown): string => (x instanceof Date ? businessDay(x) : String(x).slice(0, 10));

/**
 * Reference of a duty, usable as a source `ref` of another duty and as a task `ref`.
 * @bizcity-role EVT
 */
export const dutyRef = (id: string): string => `core.duty:${id}`;
/**
 * Context handed to a module's provider.
 * @bizcity-role RNT
 */
export const providerContext = (tx: Db, tenantId: string, businessDate: string, module: string): WorkspaceProviderContext => ({ tx, tenantId, businessDate, now: new Date(), module: (fn) => asModuleRole(tx, module, () => fn(tx)) });
const identityOf = (d: Row): DutyIdentity => ({ type: d.duty_type, place: { type: d.place_type, ...(d.place_id != null ? { id: String(d.place_id) } : {}) }, businessDate: day(d.business_date), window: d.time_window, object: d.object_key, step: d.step });

/**
 * Does this seat hold work given to `role @ place`? Same role, purpose operate or approve, and a grant whose own scope contains the place.
 * @bizcity-role GRD
 */
export function seatHolds(seat: ServerSeat, c: SeatColumns, where: AuthzResourceContext | null): boolean {
  if (!seat.selectable || !where || seat.role !== (c.seat_role ?? `tenant:${c.seat_tenant_role_id}`)) return false;
  return seat.assignments.some((a) => a.purposes.some((p) => p === 'operate' || p === 'approve')
    && a.scopes.some((s) => (c.seat_scope_type === 'tenant' ? s.kind === 'all' : scopeContains(s, where))));
}
/**
 * Place of a task's seat.
 * @bizcity-role FND
 */
export const placeOfTask = (c: SeatColumns): WorkspacePlace => (c.seat_scope_type === 'tenant' ? { type: 'tenant' } : { type: c.seat_scope_type, id: String(c.seat_scope_id) });
/**
 * Seats of another person, by the same rules as their own desk; an inactive account holds nothing.
 * @bizcity-role GRD
 */
export async function workspaceOfUser(tx: Db, tenantId: string, userId: string): Promise<Workspace | null> {
  return (await openWorkspaces(tx, tenantId, [userId])).get(userId) ?? null;
}
const userHolds = async (tx: Db, tenantId: string, userId: string, c: SeatColumns, where: AuthzResourceContext | null): Promise<boolean> =>
  (await workspaceOfUser(tx, tenantId, userId))?.seats.some((s) => seatHolds(s, c, where)) ?? false;

/**
 * Duty types usable by this tenant (module switched on).
 * @bizcity-role RNT
 */
export async function dutyDefs(tx: Db, tenantId: string): Promise<DutyDef[]> {
  const off = await disabledGatedModules(tenantId, tx);
  return workspaceRegistry().duties.filter((d) => !off.has(d.type.split('.')[0]!));
}
async function defOf(tx: Db, tenantId: string, type: string): Promise<DutyDef> {
  const d = findDuty(type);
  if (!d || (await disabledGatedModules(tenantId, tx)).has(type.split('.')[0]!)) throw workspaceError('not_ready', R.SOURCE_NOT_REGISTERED, `Loại nghĩa vụ ${type} chưa được module nào đăng ký hoặc module đang tắt`);
  return d;
}
/**
 * The seat role of a duty as task columns; null when the tenant has no such active role.
 * @bizcity-role GRD
 */
export async function dutySeatRole(tx: Db, tenantId: string, key: string): Promise<Pick<SeatColumns, 'seat_role' | 'seat_tenant_role_id'> | null> {
  if (isKnownRole(key)) return { seat_role: key, seat_tenant_role_id: null };
  const r = await any(tx).selectFrom('tenant_roles').select('id').where('tenant_id', '=', tenantId).where('code', '=', key).where('is_active', '=', true).executeTakeFirst();
  return r ? { seat_role: null, seat_tenant_role_id: String(r.id) } : null;
}
// [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024), L-229 — a duty carries its way up, like any other task of a seat
/**
 * Escalation columns of a duty type; both null when it declares none or the tenant has no such active role.
 * @bizcity-role EVT
 */
export async function escalateOf(tx: Db, tenantId: string, def: DutyDef): Promise<{ escalate_role: string | null; escalate_tenant_role_id: string | null }> {
  const r = def.escalateRole ? await dutySeatRole(tx, tenantId, def.escalateRole) : null;
  return { escalate_role: r?.seat_role ?? null, escalate_tenant_role_id: r?.seat_tenant_role_id ?? null };
}
/**
 * Expected duties of one type, or null when the provider cannot tell.
 * @bizcity-role EVT
 */
export async function expectedDuties(tx: Db, tenantId: string, def: DutyDef, businessDate: string): Promise<(DutyIdentity & { dueAt: string | null })[] | null> {
  const got = await guarded(tx, () => def.expected(providerContext(tx, tenantId, businessDate, def.type.split('.')[0]!)));
  if (!got.ok || !got.value) return null;
  const list = got.value.filter((x) => !x.off).map((x) => ({ type: def.type, place: x.place, businessDate, window: x.window ?? '', object: x.object ?? '', step: x.step ?? '', dueAt: x.dueAt ?? null }));
  return [...new Map(list.map((x) => [dutyKey(x), x])).values()];
}

/** Số nơi mỗi lô khi lập nghĩa vụ (SCALE-10K lát 2). */
const SYNC_CHUNK = 500;

/**
 * Create the duties of a day and one task for each. Safe to run any number of times: the identity decides, not the caller or the holder. Types that cannot tell are returned, not skipped silently.
 * A duty without its own hour is due when the business day of its place ends. A due time once given is never moved by a later calendar change.
 * @bizcity-role EVT
 */
export async function syncDuties(tx: Db, tenantId: string, businessDate: string, actor: string): Promise<{ created: number; existing: number; withoutSeat: number; withoutCalendar: number; unknownTypes: string[] }> {
  const out = { created: 0, existing: 0, withoutSeat: 0, withoutCalendar: 0, unknownTypes: [] as string[] };
  for (const def of await dutyDefs(tx, tenantId)) {
    const list = await expectedDuties(tx, tenantId, def, businessDate);
    if (!list) { out.unknownTypes.push(def.type); continue; }
    const seat = await dutySeatRole(tx, tenantId, def.seatRole), up = await escalateOf(tx, tenantId, def);
    // [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024), L-232
    const open = list.filter((d) => !d.dueAt), ends = open.length ? await dayEnds(tx, tenantId, open.map((d) => d.place), businessDate) : undefined;
    if (ends) open.forEach((d, i) => { d.dueAt = ends[i]!; if (!ends[i]) out.withoutCalendar++; });
    // [2026-12-22 11:01 PM Johnny Chu - Chu Hoàng Anh] SCALE-10K lát 2 — ghi theo lô (SYNC_CHUNK nơi / lô, unnest) thay cho 2–3 câu SQL mỗi nơi; cùng ON CONFLICT, cùng quy tắc giờ hạn.
    //   Đo lát 1 (10.000 nơi, từ Windows): 27,7 s; lần hai 41,8 s vì mỗi nơi đã có còn đọc lại dòng.
    for (let k = 0; k < list.length; k += SYNC_CHUNK) {
      const part = list.slice(k, k + SYNC_CHUNK);
      const pt = part.map((d) => d.place.type), pid = part.map((d) => d.place.id ?? null), w = part.map((d) => d.window), o = part.map((d) => d.object), st = part.map((d) => d.step);
      const ins = await sql<{ id: string }>`INSERT INTO workspace_duties (tenant_id, duty_type, place_type, place_id, business_date, time_window, object_key, step, created_by)
        SELECT ${tenantId}, ${def.type}, u.pt, u.pid, ${businessDate}, u.w, u.o, u.s, ${actor}
        FROM unnest(${pt}::text[], ${pid}::bigint[], ${w}::text[], ${o}::text[], ${st}::text[]) WITH ORDINALITY AS u(pt, pid, w, o, s, n) ORDER BY u.n
        ON CONFLICT DO NOTHING RETURNING id::text`.execute(tx);
      out.created += ins.rows.length; out.existing += part.length - ins.rows.length;
      const found = await sql<{ id: string; k: string }>`SELECT d.id::text AS id, d.place_type || ':' || coalesce(d.place_id, 0)::text || '|' || d.time_window || '|' || d.object_key || '|' || d.step AS k
        FROM workspace_duties d JOIN unnest(${pt}::text[], ${pid}::bigint[], ${w}::text[], ${o}::text[], ${st}::text[]) AS u(pt, pid, w, o, s)
          ON d.place_type = u.pt AND coalesce(d.place_id, 0) = coalesce(u.pid, 0) AND d.time_window = u.w AND d.object_key = u.o AND d.step = u.s
        WHERE d.tenant_id = ${tenantId} AND d.business_date = ${businessDate} AND d.duty_type = ${def.type}`.execute(tx);
      const idOf = new Map(found.rows.map((r) => [r.k, r.id]));
      const ids = part.map((d) => idOf.get(`${d.place.type}:${d.place.id ?? 0}|${d.window}|${d.object}|${d.step}`)!);
      if (!seat) { out.withoutSeat += part.length; continue; }
      const title = part.map((d) => [t('vi', def.titleKey), d.object, d.window, businessDate].filter(Boolean).join(' · ').slice(0, 200));
      await sql`INSERT INTO entity_tasks (tenant_id, ref, title, duty_id, seat_role, seat_tenant_role_id, seat_scope_type, seat_scope_id, escalate_role, escalate_tenant_role_id, due_date, due_at, created_by)
        SELECT ${tenantId}, u.ref, u.title, u.duty_id, ${seat.seat_role}, ${seat.seat_tenant_role_id}, u.pt, u.pid, ${up.escalate_role}, ${up.escalate_tenant_role_id}, ${businessDate}, u.due_at, ${actor}
        FROM unnest(${ids.map(dutyRef)}::text[], ${title}::text[], ${ids}::bigint[], ${pt}::text[], ${pid}::bigint[], ${part.map((d) => d.dueAt)}::timestamptz[]) WITH ORDINALITY AS u(ref, title, duty_id, pt, pid, due_at, n) ORDER BY u.n
        ON CONFLICT (duty_id) WHERE duty_id IS NOT NULL DO UPDATE SET due_at = coalesce(entity_tasks.due_at, EXCLUDED.due_at),
          escalate_role = CASE WHEN entity_tasks.escalate_tenant_role_id IS NULL THEN coalesce(entity_tasks.escalate_role, EXCLUDED.escalate_role) END,
          escalate_tenant_role_id = CASE WHEN entity_tasks.escalate_role IS NULL THEN coalesce(entity_tasks.escalate_tenant_role_id, EXCLUDED.escalate_tenant_role_id) END
          WHERE entity_tasks.status = 'open' AND ((entity_tasks.due_at IS NULL AND EXCLUDED.due_at IS NOT NULL)
            OR (entity_tasks.escalate_role IS NULL AND entity_tasks.escalate_tenant_role_id IS NULL AND (EXCLUDED.escalate_role IS NOT NULL OR EXCLUDED.escalate_tenant_role_id IS NOT NULL)))`.execute(tx);
    }
  }
  return out;
}
/**
 * Stored duty of an identity, with its latest decision.
 * @bizcity-role EVT
 */
export async function findDutyRow(tx: Db, tenantId: string, d: { type: string; place: WorkspacePlace; businessDate: string; window?: string; object?: string; step?: string }): Promise<{ id: string; kind: string | null; decision: string | null; decidedAt: string | null } | undefined> {
  const r = (await sql<Row>`SELECT d.id::text, x.kind, x.id::text AS decision, x.decided_at FROM workspace_duties d
    LEFT JOIN LATERAL (SELECT id, kind, decided_at FROM workspace_decisions WHERE duty_id = d.id ORDER BY id DESC LIMIT 1) x ON true
    WHERE d.tenant_id = ${tenantId} AND d.business_date = ${d.businessDate} AND d.duty_type = ${d.type} AND d.place_type = ${d.place.type} AND coalesce(d.place_id, 0) = ${d.place.id ?? 0}
      AND d.time_window = ${d.window ?? ''} AND d.object_key = ${d.object ?? ''} AND d.step = ${d.step ?? ''}`.execute(tx)).rows[0];
  return r && { id: r.id, kind: r.kind, decision: r.decision, decidedAt: r.decided_at ? iso(r.decided_at) : null };
}

// ── claim and hand over ──────────────────────────────────────────────────────────────────
async function lockTask(ws: Workspace, id: string, version: number): Promise<Row> {
  const task = await any(ws.conn).selectFrom('entity_tasks').selectAll().where('tenant_id', '=', ws.tenantId).where('id', '=', id).forUpdate().executeTakeFirst() as Row | undefined;
  if (!task) throw Errors.notFound(`việc ${id}`);
  if (task.status !== 'open' || !task.seat_scope_type) throw Errors.conflict('Việc đã đóng hoặc không phải việc giao cho ghế');
  if (task.version !== version) throw workspaceError('conflict', R.VERSION_CHANGED, 'Việc vừa được người khác cập nhật — tải lại', { version: task.version });
  return task;
}
const saveTask = (ws: Workspace, id: string, set: Row): Promise<Row> => any(ws.conn).updateTable('entity_tasks').set({ ...set, version: sql`version + 1` }).where('tenant_id', '=', ws.tenantId).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
const NO_HANDOVER = { handover_to_user_id: null, handover_reason: null, handover_at: null };
const whereOfTask = (ws: Workspace, task: Row) => locatePlace(ws.conn, ws.tenantId, placeOfTask(task as SeatColumns));
async function mustHold(ws: Workspace, task: Row): Promise<ServerSeat> {
  const seat = requireSeatOf(ws);
  if (!seatHolds(seat, task as SeatColumns, await whereOfTask(ws, task))) throw workspaceError('forbidden', R.NOT_HOLDER, 'Ghế đang dùng không giữ việc này', { seat: seat.id });
  return seat;
}
/**
 * Take a seat's task. A claim by someone who no longer holds the seat does not block.
 * @bizcity-role DOC
 */
export async function claimTask(ws: Workspace, id: string, version: number): Promise<Row> {
  const task = await lockTask(ws, id, version), seat = await mustHold(ws, task), by = task.claimed_by_user_id && String(task.claimed_by_user_id);
  if (by && by !== ws.userId && await userHolds(ws.conn, ws.tenantId, by, task as SeatColumns, await whereOfTask(ws, task))) throw workspaceError('conflict', R.ALREADY_CLAIMED, 'Người khác đang làm việc này');
  return saveTask(ws, id, { claimed_by_user_id: ws.userId, claimed_seat: seat.id, claimed_at: sql`now()`, ...NO_HANDOVER });
}
/**
 * Offer a claimed task to another holder of the seat. The giver keeps it until the receiver accepts.
 * @bizcity-role DOC
 */
export async function offerHandover(ws: Workspace, id: string, to: string, reason: string, version: number): Promise<Row> {
  const task = await lockTask(ws, id, version); await mustHold(ws, task);
  if (String(task.claimed_by_user_id) !== ws.userId) throw workspaceError('forbidden', R.NOT_HOLDER, 'Chỉ người đang nhận việc mới bàn giao được');
  if (to === ws.userId || !await userHolds(ws.conn, ws.tenantId, to, task as SeatColumns, await whereOfTask(ws, task))) throw workspaceError('conflict', R.RECEIVER_NOT_HOLDER, 'Người nhận không giữ ghế của việc này — việc vẫn ở bạn');
  return saveTask(ws, id, { handover_to_user_id: to, handover_reason: reason, handover_at: sql`now()` });
}
/**
 * The receiver answers, or the giver withdraws. Accepting needs the seat at that moment; otherwise nothing changes.
 * @bizcity-role DOC
 */
export async function answerHandover(ws: Workspace, id: string, accept: boolean, version: number): Promise<Row> {
  const task = await lockTask(ws, id, version), to = task.handover_to_user_id && String(task.handover_to_user_id);
  if (!to || (to !== ws.userId && (accept || String(task.claimed_by_user_id) !== ws.userId))) throw workspaceError('conflict', R.HANDOVER_NOT_OPEN, 'Không có bàn giao nào đang chờ bạn ở việc này');
  if (!accept) return saveTask(ws, id, NO_HANDOVER);
  const seat = await mustHold(ws, task);
  return saveTask(ws, id, { claimed_by_user_id: ws.userId, claimed_seat: seat.id, claimed_at: sql`now()`, ...NO_HANDOVER });
}

// ── what is left after a signature ────────────────────────────────────────────────────────
// [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024), L-228 — signing with a difference used to close the task and leave the difference with nobody. The remainder is now a task of a seat: due, claimable, handed over and escalated like any other.
/** Differences that may be carried from this result, or null when it cannot be signed that way at all. */
function carryable(def: DutyDef, st: ReturnType<typeof stateOf>, check: DutyCheck | null): string[] | null {
  const codes = blocking(check);
  return !st.signable && st.reasons.length === 1 && st.reasons[0] === R.CHECK_MISMATCH && codes.length > 0 && codes.every((c) => def.carryForward?.includes(c)) ? codes : null;
}
const blocking = (check: DutyCheck | null): string[] => [...new Set((check?.findings ?? []).filter((f) => f.severity === 'block').map((f) => f.code))];
async function openCarry(tx: Db, dutyId: string, lock = false): Promise<Row | undefined> {
  let q = any(tx).selectFrom('entity_tasks').selectAll().where('carry_duty_id', '=', dutyId).where('status', '=', 'open');
  if (lock) q = q.forUpdate();
  return q.executeTakeFirst();
}
const closeCarry = (ws: Workspace, dutyId: string, status: 'done' | 'cancelled') => any(ws.conn).updateTable('entity_tasks')
  .set({ status, done_by: ws.auth.actor, done_at: sql`now()`, ...NO_HANDOVER, version: sql`version + 1` }).where('carry_duty_id', '=', dutyId).where('status', '=', 'open').execute();
const carryState = async (ws: Workspace, task: Row): Promise<'waiting' | 'accepted' | 'stale'> => (!task.claimed_by_user_id ? 'waiting'
  : await userHolds(ws.conn, ws.tenantId, String(task.claimed_by_user_id), task as SeatColumns, await whereOfTask(ws, task)) ? 'accepted' : 'stale');
// [2026-12-24 03:35 PM Johnny Chu - Chu Hoàng Anh] LEAN-L1 — tách điều kiện chuyển tiếp và chọn ghế nhận khỏi offerCarry (độ phức tạp 14 → dưới ngưỡng); mã lỗi, chữ và thứ tự kiểm giữ nguyên
/** The finding codes the remainder may carry, or why it may not (already signed, not checked, stale revision, nothing carryable). */
function carryCodes(def: DutyDef, { run, dec, check }: { run: Row; dec: Row | undefined; check: DutyCheck | null }, revision: number): string[] {
  if (kindOf(dec) === 'signed') throw workspaceError('conflict', R.ALREADY_SIGNED, 'Nghĩa vụ này đã được ký', { decision: String(dec!.id) });
  if (run.revision !== revision) throw workspaceError('conflict', R.VERSION_CHANGED, 'Kết quả kiểm đã có bản mới hơn bản bạn xem', { revision: run.revision });
  const st = stateOf(run, dec), codes = carryable(def, st, check);
  if (codes) return codes;
  throw st.reasons[0] ? workspaceError('conflict', st.reasons[0], 'Kết quả này không có phần nào được phép chuyển tiếp', { reasons: st.reasons, allowed: def.carryForward ?? [] }) : Errors.conflict('Kết quả đã khớp — ký luôn, không có gì để chuyển tiếp');
}
/** The seat that receives the remainder: the one asked for, or the duty's seat role at the duty's place. */
async function carrySeat(ws: Workspace, def: DutyDef, duty: Row, to: TaskSeat | undefined): Promise<SeatColumns> {
  const role = to ? null : await dutySeatRole(ws.conn, ws.tenantId, def.seatRole), at = identityOf(duty).place;
  const seat = to ? (await resolveSeat(ws.conn, ws.tenantId, to)).columns : role && { ...role, seat_scope_type: at.type, seat_scope_id: at.id ?? null };
  if (!seat) throw Errors.validation('Chưa có ghế nhận phần còn lại — chọn ghế nhận', { field: 'to' });
  return seat;
}
/**
 * Offer the remainder of a duty to a seat, with a reason and a new due time, before signing. A new offer replaces the open one: the duty is unsigned, so the work is still its own.
 * The receiver accepts by claiming the task.
 * @bizcity-role EVT GRD
 */
export async function offerCarry(ws: Workspace, id: string, o: { revision: number; reason: string; dueAt: string; to?: TaskSeat | undefined }): Promise<Row> {
  requireSeatOf(ws);
  const duty = await dutyRow(ws.conn, ws.tenantId, id, true), def = await defOf(ws.conn, ws.tenantId, duty.duty_type), where = await whereOf(ws.conn, ws.tenantId, duty);
  const run = await latest(ws.conn, 'workspace_check_runs', id), dec = await latest(ws.conn, 'workspace_decisions', id), check = run ? DutyCheckSchema.parse(run.output) : null;
  await requireSeatAccess(ws, def.signPermission, signRecord(where, check), 'approve');
  if (!run) throw workspaceError('conflict', R.CHECK_NOT_RUN, 'Chưa kiểm — chạy kiểm trước khi chuyển tiếp');
  const codes = carryCodes(def, { run, dec, check }, o.revision);
  if (new Date(o.dueAt) <= new Date()) throw Errors.validation('Hạn mới phải ở phía trước', { field: 'dueAt' });
  const seat = await carrySeat(ws, def, duty, o.to);
  await closeCarry(ws, id, 'cancelled');
  const title = [t('vi', def.titleKey), duty.object_key, day(duty.business_date), 'còn lại', codes.join(', ')].filter(Boolean).join(' · ').slice(0, 200);
  return any(ws.conn).insertInto('entity_tasks').values({ tenant_id: ws.tenantId, ref: dutyRef(id), title, ...seat, ...await escalateOf(ws.conn, ws.tenantId, def), due_date: businessDay(new Date(o.dueAt)), due_at: o.dueAt,
    carry_duty_id: id, carry_run_id: run.id, carry_codes: sql`${codes}::text[]`, carry_reason: o.reason.trim(), created_by: ws.auth.actor }).returningAll().executeTakeFirstOrThrow();
}
/**
 * Close the remainder: only by whoever took it, and only when the check, run again now, no longer reports its differences. A signed duty whose data changed is marked for a recheck by the same run.
 * @bizcity-role EVT GRD
 */
export async function settleCarry(ws: Workspace, id: string, version: number): Promise<Row> {
  const found = await any(ws.conn).selectFrom('entity_tasks').select('carry_duty_id').where('tenant_id', '=', ws.tenantId).where('id', '=', id).executeTakeFirst() as Row | undefined;
  if (!found?.carry_duty_id) throw Errors.notFound(`việc còn lại ${id}`);
  const duty = String(found.carry_duty_id); await dutyRow(ws.conn, ws.tenantId, duty, true); // the duty before the task: the order in which signing locks them
  const task = await lockTask(ws, id, version); await mustHold(ws, task);
  if (String(task.claimed_by_user_id) !== ws.userId) throw workspaceError('forbidden', R.NOT_HOLDER, 'Chỉ người đang nhận việc mới kết thúc được');
  if ((await reevaluateDuties(ws.conn, ws.tenantId, { ids: [duty] }, ws.auth.actor)).failed.includes(duty)) throw workspaceError('not_ready', R.SOURCE_FAILED, 'Chưa kiểm lại được: nguồn dữ liệu của phép kiểm đang lỗi', { duty });
  const run = (await latest(ws.conn, 'workspace_check_runs', duty))!, left = blocking(DutyCheckSchema.parse(run.output)).filter((c) => task.carry_codes.includes(c));
  if (left.length || run.source_state !== 'complete' || run.check_state === 'pending') throw workspaceError('conflict', R.CARRY_NOT_SETTLED, 'Phép kiểm vẫn thấy phần này, hoặc chưa đủ nguồn để biết', { findings: left, source: run.source_state, revision: run.revision });
  return saveTask(ws, id, { status: 'done', done_by: ws.auth.actor, done_at: sql`now()`, ...NO_HANDOVER });
}

// ── check, sign, late data, reopen ───────────────────────────────────────────────────────
const latest = (tx: Db, table: 'workspace_check_runs' | 'workspace_decisions', dutyId: string): Promise<Row | undefined> => any(tx).selectFrom(table).selectAll().where('duty_id', '=', dutyId).orderBy('id', 'desc').limit(1).executeTakeFirst();
async function dutyRow(tx: Db, tenantId: string, id: string, lock = false): Promise<Row> {
  let q = any(tx).selectFrom('workspace_duties').selectAll().where('tenant_id', '=', tenantId).where('id', '=', id);
  if (lock) q = q.forUpdate();
  const d = await q.executeTakeFirst();
  if (!d) throw Errors.notFound(`nghĩa vụ ${id}`);
  return d;
}
interface Fresh { output: DutyCheck; hash: string; source: ReturnType<typeof overallSourceState>; asOf: string; dependsOn: string[] }
/** Run the module's check. The time a source was read is not part of the hash: the same data twice is the same result. */
async function freshCheck(tx: Db, tenantId: string, def: DutyDef, duty: Row): Promise<Fresh> {
  const got = await guarded(tx, async () => DutyCheckSchema.parse(await def.check(providerContext(tx, tenantId, day(duty.business_date), def.type.split('.')[0]!), { ...identityOf(duty), id: String(duty.id) })));
  if (!got.ok) throw workspaceError('not_ready', R.SOURCE_FAILED, 'Chưa kiểm được: nguồn dữ liệu của phép kiểm đang lỗi', { duty: String(duty.id) });
  const output = got.value, times = output.sources.map((s) => s.asOf).filter((x): x is string => !!x).map((x) => new Date(x).getTime());
  return { output, source: overallSourceState(output.sources), asOf: new Date(times.length ? Math.min(...times) : Date.now()).toISOString(),
    hash: sha([def.ruleVersion, { ...output, sources: output.sources.map(({ asOf: _a, ...s }) => s) }]),
    dependsOn: [...new Set(output.sources.map((s) => /^core\.duty:(\d+)$/.exec(s.ref ?? '')?.[1]).filter((x): x is string => !!x && x !== String(duty.id)))] };
}
async function storeRun(tx: Db, tenantId: string, def: DutyDef, duty: Row, f: Fresh, prev: Row | undefined, actor: string): Promise<Row> {
  if (prev?.input_hash === f.hash) return prev;
  await any(tx).updateTable('workspace_duties').set({ version: sql`version + 1` }).where('id', '=', duty.id).execute();
  return any(tx).insertInto('workspace_check_runs').values({ tenant_id: tenantId, duty_id: duty.id, revision: (prev?.revision ?? 0) + 1, supersedes_id: prev?.id ?? null, rule_version: def.ruleVersion, source_state: f.source, check_state: f.output.result,
    output: JSON.stringify(f.output), depends_on: sql`${f.dependsOn}::bigint[]`, input_hash: f.hash, as_of: f.asOf, created_by: actor }).returningAll().executeTakeFirstOrThrow();
}
type Kind = 'signed' | 'reopened' | 'recheck';
const kindOf = (d: Row | undefined): 'none' | Kind => d?.kind ?? 'none';
const stateOf = (run: Row | undefined, dec: Row | undefined) => closingState({ source: run?.source_state ?? 'unknown', check: run?.check_state ?? 'not_run', decision: kindOf(dec) });
async function decide(tx: Db, tenantId: string, duty: Row, run: Row, kind: Kind, by: { actor: string; seat: string | null; reason: string | null; carried?: string[] }): Promise<Row> {
  const row = await any(tx).insertInto('workspace_decisions').values({ tenant_id: tenantId, duty_id: duty.id, run_id: run.id, kind, seat_id: by.seat, reason: by.reason, carried_forward: sql`${by.carried ?? []}::text[]`, decided_by: by.actor }).returningAll().executeTakeFirstOrThrow() as Row;
  await any(tx).updateTable('workspace_duties').set({ version: sql`version + 1` }).where('id', '=', duty.id).execute();
  await any(tx).updateTable('entity_tasks').set(kind === 'signed' ? { status: 'done', done_by: by.actor, done_at: sql`now()`, ...NO_HANDOVER, version: sql`version + 1` } : { status: 'open', done_by: null, done_at: null, version: sql`version + 1` }).where('duty_id', '=', duty.id).execute();
  await emitEvent(tx, { tenantId, type: `core.duty.${kind}`, source: 'core', subject: dutyRef(String(duty.id)), dedupeKey: `duty-decision:${row.id}`, actor: { kind: 'user', id: by.actor },
    data: { duty: String(duty.id), ...identityOf(duty), decision: String(row.id), revision: run.revision, inputHash: run.input_hash } });
  return row;
}
async function whereOf(tx: Db, tenantId: string, duty: Row): Promise<AuthzResourceContext> {
  const w = await locatePlace(tx, tenantId, identityOf(duty).place);
  if (!w) throw workspaceError('forbidden', R.SEAT_SCOPE_MISSING, 'Nơi của nghĩa vụ này không còn trong cây đơn vị');
  return w;
}
/** The record a sign / reopen decision is judged on. Without a check run there is no maker yet: `system:none` lets the right itself be judged first. */
const signRecord = (where: AuthzResourceContext, c: DutyCheck | null): AuthzResourceContext => ({ ...where, amount: c?.amount ?? 0, createdBy: c ? c.madeBy[0] ?? null : 'system:none', alsoMadeBy: c?.madeBy ?? [] });

/** Can one of the person's seats see it? The chosen seat, or any usable seat when none is chosen (reads may add up seats). */
async function sees(ws: Workspace, def: DutyDef, where: AuthzResourceContext): Promise<boolean> {
  for (const s of ws.current ? [ws.current] : ws.seats.filter((x) => x.selectable)) for (const p of ['operate', 'approve', 'report'] as const) if ((await authorizeSeat(ws, s, def.permission, where, p)).allowed) return true;
  return false;
}
// [2026-12-22 08:04 PM Johnny Chu - Chu Hoàng Anh] BA-C6 (ADR-0024)
const NOT_COUNTED = { expected: null, counts: null, followUp: null, notEffective: null, green: false, excluded: [], points: [], missing: [], unexpected: [] };
/** Place of the day count: the five states of the standard, from the Workspace state. */
function dayState(st: ReturnType<typeof closingState>['state'], carried: readonly string[] | null): DayCount['points'][number]['state'] {
  return st === 'signed' ? (carried?.length ? 'carried' : 'clean') : st === 'ready' ? 'waiting' : st === 'needs_recheck' ? 'recheck' : 'blocked';
}
/**
 * Count one business day of a duty type over the places the chosen seat can see (purpose `report`). The denominator is the app's schedule (`expected`), never what arrived:
 * a schedule that cannot tell, names a place twice, or both opens and closes one, gives no count. Each place counts once. Duties that are no longer in the schedule are named, not counted.
 * @bizcity-role EVT TRS
 */
export async function countDay(ws: Workspace, type: string, businessDate: string): Promise<Omit<DayCount, 'context'>> {
  const seat = requireSeatOf(ws), def = await defOf(ws.conn, ws.tenantId, type), base = { type, businessDate };
  const scope = await seatScope(ws, seat, def.permission, 'report');
  if (scope.kind === 'empty') throw workspaceError('forbidden', scope.reason, 'Ghế này không xem được loại nghĩa vụ này');
  const no = (why: string) => ({ ...base, ...NOT_COUNTED, measured: false, why });
  if (scope.kind === 'unknown') return no('Chưa xác định được phạm vi của ghế');
  const got = await guarded(ws.conn, () => def.expected(providerContext(ws.conn, ws.tenantId, businessDate, def.type.split('.')[0]!)));
  if (!got.ok || !got.value) return no('Lịch của app chưa trả lời được những nơi phải chốt ngày này');
  const items = got.value.map((x) => ({ x, key: dutyKey({ type, place: x.place, businessDate, window: x.window ?? '', object: x.object ?? '', step: x.step ?? '' }) }));
  const open = items.filter((i) => !i.x.off), off = items.filter((i) => i.x.off);
  const twice = open.filter((i, n) => open.findIndex((j) => j.key === i.key) !== n).map((i) => i.key);
  if (twice.length) return no(`Lịch nêu một nơi hai lần: ${[...new Set(twice)].join(', ')}`);
  const both = off.filter((i) => open.some((j) => j.key === i.key)).map((i) => i.key);
  if (both.length) return no(`Lịch vừa mở vừa nghỉ một nơi: ${both.join(', ')}`);
  const rows = await sql<Row>`SELECT d.*, r.source_state, r.check_state, x.kind, x.carried_forward FROM workspace_duties d
    LEFT JOIN LATERAL (SELECT source_state, check_state FROM workspace_check_runs WHERE duty_id = d.id ORDER BY id DESC LIMIT 1) r ON true
    LEFT JOIN LATERAL (SELECT kind, carried_forward FROM workspace_decisions WHERE duty_id = d.id ORDER BY id DESC LIMIT 1) x ON true
    WHERE d.tenant_id = ${ws.tenantId} AND d.duty_type = ${type} AND d.business_date = ${businessDate} ORDER BY d.id`.execute(ws.conn).then((r) => r.rows.map((d) => ({ d, key: dutyKey(identityOf(d)) })));
  const placeKey = (p: WorkspacePlace) => `${p.type}:${p.id ?? ''}`;
  let where: Map<string, AuthzResourceContext | null>;
  try { where = await locatePlaces(ws.conn, ws.tenantId, [...items.map((i) => i.x.place), ...rows.map((r) => identityOf(r.d).place)]); } catch { return no('Chưa đọc được cây đơn vị / kho'); }
  // A place the tree does not know is seen only by a seat over the whole tenant: it must not vanish from the head office's count.
  const visible = (p: WorkspacePlace) => { const w = where.get(placeKey(p)); return w ? seatSees(scope, w) : scope.kind === 'all'; };
  const byKey = new Map(rows.map((r) => [r.key, r.d]));
  const points = open.filter((i) => visible(i.x.place)).map((i) => {
    const d = byKey.get(i.key), st = d && closingState({ source: d.source_state ?? 'unknown', check: d.check_state ?? 'not_run', decision: d.kind ?? 'none' }).state;
    return { key: i.key, place: i.x.place, state: d ? dayState(st!, d.carried_forward) : 'unknown' as const, dutyId: d ? String(d.id) : null };
  });
  const counts = Object.fromEntries(['clean', 'carried', 'blocked', 'waiting', 'recheck', 'unknown'].map((s) => [s, points.filter((p) => p.state === s).length])) as DayCount['counts'] & {};
  const listed = new Set(items.map((i) => i.key)), n = points.length;
  const unexpected = rows.filter((r) => !listed.has(r.key) && visible(identityOf(r.d).place)).map((r) => r.key);
  return { ...base, measured: true, why: null, green: n > 0 && counts.clean === n && !unexpected.length, expected: n, counts, followUp: n - counts.clean, notEffective: n - counts.clean - counts.carried,
    excluded: off.filter((i) => visible(i.x.place)).map((i) => ({ key: i.key, place: i.x.place, reason: i.x.off! })), points, missing: points.filter((p) => p.state === 'unknown').map((p) => p.key), unexpected };
}

/**
 * Read one duty with its history, for someone allowed to see it.
 * @bizcity-role DOC
 */
export async function viewDuty(ws: Workspace, id: string): Promise<DutyView> {
  const duty = await dutyRow(ws.conn, ws.tenantId, id), def = await defOf(ws.conn, ws.tenantId, duty.duty_type), where = await whereOf(ws.conn, ws.tenantId, duty);
  if (!await sees(ws, def, where)) throw workspaceError('forbidden', ws.issue ?? (ws.seats.some((s) => s.selectable) ? R.OUT_OF_SCOPE : R.NO_SEAT), 'Bạn không xem được nghĩa vụ này');
  const run = await latest(ws.conn, 'workspace_check_runs', id), task = await any(ws.conn).selectFrom('entity_tasks').selectAll().where('duty_id', '=', id).executeTakeFirst() as Row | undefined;
  const history = await any(ws.conn).selectFrom('workspace_decisions as d').innerJoin('workspace_check_runs as r', 'r.id', 'd.run_id').selectAll('d').select('r.revision').where('d.duty_id', '=', id).orderBy('d.id', 'desc').limit(100).execute() as Row[];
  const codes = await receiptsOf(ws.conn, ws.tenantId, id, history);
  const st = stateOf(run, history[0]), check = run ? DutyCheckSchema.parse(run.output) : null, claimer = task?.claimed_by_user_id ? String(task.claimed_by_user_id) : null;
  const left = await openCarry(ws.conn, id), leftRun = left && await any(ws.conn).selectFrom('workspace_check_runs').select('revision').where('id', '=', left.carry_run_id).executeTakeFirstOrThrow() as Row | undefined;
  const may = async (p: string | undefined) => !!p && !!ws.current && (await authorizeSeat(ws, ws.current, p, signRecord(where, check), 'approve')).allowed;
  const sign = st.state !== 'signed' && await may(def.signPermission);
  return { id: String(duty.id), version: duty.version, identity: identityOf(duty), titleKey: def.titleKey,
    seat: task ? { role: task.seat_role ?? `tenant:${task.seat_tenant_role_id}`, place: placeOfTask(task as unknown as SeatColumns) } : null,
    claimedBy: claimer ? { userId: claimer, seatId: task!.claimed_seat, stale: !await userHolds(ws.conn, ws.tenantId, claimer, task as unknown as SeatColumns, where) } : null,
    handover: task?.handover_to_user_id ? { from: claimer!, to: String(task.handover_to_user_id), reason: task.handover_reason, at: iso(task.handover_at) } : null,
    source: run?.source_state ?? 'unknown', check: run?.check_state ?? 'not_run', ...st,
    run: run && check ? { revision: run.revision, ruleVersion: run.rule_version, asOf: iso(run.as_of), knownAt: iso(run.known_at), check } : null,
    decisions: history.map((d) => ({ id: String(d.id), kind: d.kind, revision: d.revision, seatId: d.seat_id, by: d.decided_by, reason: d.reason, carriedForward: d.carried_forward, at: iso(d.decided_at), receipt: codes.get(String(d.id)) ?? null })),
    can: { check: !!ws.current, sign, reopen: st.state === 'signed' && await may(def.reopenPermission), carry: sign && !!carryable(def, st, check) },
    carry: left ? { taskId: String(left.id), revision: leftRun!.revision, codes: left.carry_codes, reason: left.carry_reason, dueAt: iso(left.due_at), seat: { role: left.seat_role ?? `tenant:${left.seat_tenant_role_id}`, place: placeOfTask(left as SeatColumns) },
      state: await carryState(ws, left), acceptedBy: left.claimed_by_user_id ? String(left.claimed_by_user_id) : null } : null };
}
/**
 * Run the check now with the chosen seat. New data gives a new revision; the same data gives the same one. A signed duty with changed data becomes "needs recheck".
 * @bizcity-role EVT
 */
export async function checkDuty(ws: Workspace, id: string): Promise<void> {
  requireSeatOf(ws);
  const duty = await dutyRow(ws.conn, ws.tenantId, id, true), def = await defOf(ws.conn, ws.tenantId, duty.duty_type), where = await whereOf(ws.conn, ws.tenantId, duty);
  if (!await sees(ws, def, where)) throw workspaceError('forbidden', R.OUT_OF_SCOPE, 'Ghế đang dùng không kiểm được nghĩa vụ này');
  if (kindOf(await latest(ws.conn, 'workspace_decisions', id)) === 'signed') {
    if ((await reevaluateDuties(ws.conn, ws.tenantId, { ids: [id] }, ws.auth.actor)).failed.includes(id)) throw workspaceError('not_ready', R.SOURCE_FAILED, 'Chưa kiểm lại được: nguồn dữ liệu của phép kiểm đang lỗi', { duty: id });
    return;
  }
  await storeRun(ws.conn, ws.tenantId, def, duty, await freshCheck(ws.conn, ws.tenantId, def, duty), await latest(ws.conn, 'workspace_check_runs', id), ws.auth.actor);
}
/**
 * Sign one duty with one seat, on exactly the revision the person saw. The check runs again inside this transaction, so stale data cannot be signed.
 * @bizcity-role EVT GRD
 */
export async function signDuty(ws: Workspace, id: string, o: { revision: number; reason?: string | undefined; carryForward?: string[] | undefined }): Promise<Confirmed> {
  const seat = requireSeatOf(ws), duty = await dutyRow(ws.conn, ws.tenantId, id, true), def = await defOf(ws.conn, ws.tenantId, duty.duty_type), where = await whereOf(ws.conn, ws.tenantId, duty);
  const run = await latest(ws.conn, 'workspace_check_runs', id), dec = await latest(ws.conn, 'workspace_decisions', id);
  // Right first: someone without it learns nothing about the state.
  await requireSeatAccess(ws, def.signPermission, signRecord(where, run ? DutyCheckSchema.parse(run.output) : null), 'approve');
  if (kindOf(dec) === 'signed') throw workspaceError('conflict', R.ALREADY_SIGNED, 'Nghĩa vụ này đã được ký', { decision: String(dec!.id), by: dec!.decided_by });
  if (!run) throw workspaceError('conflict', R.CHECK_NOT_RUN, 'Chưa kiểm — chạy kiểm trước khi ký');
  if (run.revision !== o.revision) throw workspaceError('conflict', R.VERSION_CHANGED, 'Kết quả kiểm đã có bản mới hơn bản bạn xem', { revision: run.revision });
  const now = await freshCheck(ws.conn, ws.tenantId, def, duty);
  if (now.hash !== run.input_hash) throw workspaceError('conflict', R.DATA_CHANGED, 'Dữ liệu đã đổi sau lần kiểm — kiểm lại rồi ký', { revision: run.revision });
  const st = stateOf(run, dec); let carried: string[] = [];
  if (!st.signable) {
    const codes = blocking(now.output), asked = o.carryForward ?? [];
    if (!carryable(def, st, now.output)?.every((c) => asked.includes(c))) throw workspaceError('conflict', st.reasons[0]!, 'Chưa đủ điều kiện ký', { reasons: st.reasons, findings: codes });
    if ((o.reason?.trim().length ?? 0) < 3) throw workspaceError('validation', R.REASON_REQUIRED, 'Ký khi còn chênh phải nêu lý do', { findings: codes });
    // Someone must already have taken exactly this remainder: this result, all its codes, a due time still ahead, and a seat they still hold.
    const left = await openCarry(ws.conn, id, true), took = left ? await carryState(ws, left) : 'none', ahead = !!left && new Date(left.due_at) > new Date();
    if (took !== 'accepted' || !ahead || String(left!.carry_run_id) !== String(run.id))
      throw workspaceError('conflict', R.CARRY_NOT_ACCEPTED, 'Chưa có người nhận phần còn lại của đúng kết quả này, với hạn mới còn ở phía trước', { findings: codes, task: left ? String(left.id) : null, state: took, dueAhead: ahead });
    carried = codes;
  }
  const row = await decide(ws.conn, ws.tenantId, duty, run, 'signed', { actor: ws.auth.actor, seat: seat.id, reason: o.reason?.trim() || null, carried });
  if (!carried.length) await closeCarry(ws, id, 'done'); // a clean signature: the check found nothing left, so no remainder stays behind either
  await parentsOf(ws.conn, ws.tenantId, id, ws.auth.actor, new Set([id]), tally());
  return confirmed(row, seat.id, run);
}
// [2026-12-22 08:40 PM Johnny Chu - Chu Hoàng Anh] BA-C7 (ADR-0024 amendment 5)
/** What a person confirmed, as noted in the evidence of the sign / reopen: decision, revision, and the data hash of that check. */
export interface Confirmed { decision: string; seat: string; revision: number; inputHash: string }
const confirmed = (row: Row, seat: string, run: Row): Confirmed => ({ decision: String(row.id), seat, revision: run.revision, inputHash: run.input_hash });
/** Confirmation code of each decision a person made: the evidence row of the sign / reopen that noted that decision. */
async function receiptsOf(tx: Db, tenantId: string, id: string, history: Row[]): Promise<Map<string, { evidenceId: string; hash: string; at: string }>> {
  const ids = history.filter((d) => d.kind !== 'recheck').map((d) => String(d.id)), out = new Map<string, { evidenceId: string; hash: string; at: string }>();
  if (!ids.length) return out;
  const rows = await sql<{ id: string; hash: string | null; created_at: Date; decision: string }>`
    SELECT id, hash, created_at, after_data->'notes'->>'decision' AS decision FROM audit_logs
     WHERE tenant_id = ${tenantId} AND object_type = 'duty' AND object_id = ${id} AND action IN ('core.duty.sign', 'core.duty.reopen') AND result_ok
       AND after_data->'notes'->>'decision' = ANY(${ids}::text[])`.execute(tx);
  for (const r of rows.rows) if (r.hash) out.set(r.decision, { evidenceId: String(r.id), hash: r.hash, at: iso(r.created_at) });
  return out;
}
/**
 * Reopen a signed duty. The old signature stays in the history; duties that relied on it are evaluated again.
 * @bizcity-role EVT GRD
 */
export async function reopenDuty(ws: Workspace, id: string, reason: string): Promise<Confirmed> {
  const seat = requireSeatOf(ws), duty = await dutyRow(ws.conn, ws.tenantId, id, true), def = await defOf(ws.conn, ws.tenantId, duty.duty_type), where = await whereOf(ws.conn, ws.tenantId, duty);
  const run = await latest(ws.conn, 'workspace_check_runs', id);
  if (!def.reopenPermission) throw workspaceError('forbidden', R.NOT_ALLOWED, 'Loại nghĩa vụ này không cho mở lại');
  await requireSeatAccess(ws, def.reopenPermission, signRecord(where, run ? DutyCheckSchema.parse(run.output) : null), 'approve');
  if (reason.trim().length < 3) throw workspaceError('validation', R.REASON_REQUIRED, 'Mở lại phải nêu lý do');
  if (!run || kindOf(await latest(ws.conn, 'workspace_decisions', id)) !== 'signed') throw workspaceError('conflict', R.NOT_SIGNED, 'Nghĩa vụ chưa ký nên không có gì để mở lại');
  const row = await decide(ws.conn, ws.tenantId, duty, run, 'reopened', { actor: ws.auth.actor, seat: seat.id, reason: reason.trim() });
  await parentsOf(ws.conn, ws.tenantId, id, ws.auth.actor, new Set([id]), tally());
  return confirmed(row, seat.id, run);
}

/**
 * Result of evaluating duties again: ids whose data changed, how many did not, ids whose check could not run.
 * @bizcity-role CTR
 */
export interface ReevaluateResult { changed: string[]; unchanged: number; failed: string[] }
interface Tally { changed: Set<string>; unchanged: Set<string>; failed: Set<string> }
const tally = (): Tally => ({ changed: new Set(), unchanged: new Set(), failed: new Set() });
/** `path` = the duties this visit came through: it stops a circle, yet lets a parent already visited be judged again after its child changed. */
async function reevaluateOne(tx: Db, tenantId: string, id: string, actor: string, path: ReadonlySet<string>, out: Tally): Promise<void> {
  if (path.has(id)) return;
  const duty = await dutyRow(tx, tenantId, id, true), dec = await latest(tx, 'workspace_decisions', id), prev = await latest(tx, 'workspace_check_runs', id);
  if (!prev) return; // never checked: nothing was relied on
  const got = await guarded(tx, async () => { const def = await defOf(tx, tenantId, duty.duty_type); return { def, fresh: await freshCheck(tx, tenantId, def, duty) }; });
  if (!got.ok) { out.failed.add(id); return; }
  if (got.value.fresh.hash === prev.input_hash) { out.unchanged.add(id); return; }
  const run = await storeRun(tx, tenantId, got.value.def, duty, got.value.fresh, prev, actor);
  out.changed.add(id);
  if (kindOf(dec) !== 'signed') return;
  await decide(tx, tenantId, duty, run, 'recheck', { actor, seat: null, reason: 'data changed after signing' });
  await parentsOf(tx, tenantId, id, actor, new Set([...path, id]), out);
}
async function parentsOf(tx: Db, tenantId: string, id: string, actor: string, path: ReadonlySet<string>, out: Tally): Promise<void> {
  const { rows } = await sql<{ duty_id: string }>`SELECT r.duty_id::text FROM workspace_check_runs r WHERE r.tenant_id = ${tenantId} AND r.depends_on @> ARRAY[${id}]::bigint[]
    AND r.revision = (SELECT max(x.revision) FROM workspace_check_runs x WHERE x.duty_id = r.duty_id) ORDER BY r.duty_id`.execute(tx);
  for (const r of rows) await reevaluateOne(tx, tenantId, r.duty_id, actor, path, out);
}
/**
 * Evaluate duties again after late data: call it from the subscriber of the event that brought the data, or on a schedule for a day. A signed duty whose data changed keeps its signature
 * and becomes "needs recheck"; duties built on it follow. Nothing else is touched: no document is reversed and no period is opened.
 * @bizcity-role EVT
 */
export async function reevaluateDuties(tx: Db, tenantId: string, which: { ids?: readonly string[]; businessDate?: string; type?: string; place?: WorkspacePlace }, actor: string): Promise<ReevaluateResult> {
  if (!which.ids && !which.businessDate) throw Errors.validation('Nêu nghĩa vụ hoặc ngày cần kiểm lại');
  let ids = which.ids;
  if (!ids) {
    let q = any(tx).selectFrom('workspace_duties').select('id').where('tenant_id', '=', tenantId).where('business_date', '=', which.businessDate).orderBy('id');
    if (which.type) q = q.where('duty_type', '=', which.type);
    if (which.place) { q = q.where('place_type', '=', which.place.type); if (which.place.id) q = q.where('place_id', '=', which.place.id); }
    ids = (await q.execute() as Row[]).map((r) => String(r.id));
  }
  const out = tally();
  for (const id of ids) await reevaluateOne(tx, tenantId, id, actor, new Set(), out);
  return { changed: [...out.changed], unchanged: [...out.unchanged].filter((x) => !out.changed.has(x)).length, failed: [...out.failed] };
}
/**
 * State of another duty as a source of a check: complete only when it is signed. Its version changes with every decision, so a parent notices late data below it.
 * @bizcity-role EVT
 */
export async function dutyAsSource(tx: Db, tenantId: string, identity: { type: string; place: WorkspacePlace; businessDate: string; window?: string; object?: string; step?: string }, key: string): Promise<DutyCheck['sources'][number]> {
  const r = await findDutyRow(tx, tenantId, identity), signed = r?.kind === 'signed';
  return { key, state: signed ? 'complete' : 'missing', asOf: r?.decidedAt ?? null, version: r?.decision ?? null, expected: 1, actual: signed ? 1 : 0, ref: r ? dutyRef(r.id) : null };
}
