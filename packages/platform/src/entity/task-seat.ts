// @bizcity-layer P view
// [2026-12-20 11:20 PM Johnny Chu - Chu Hoàng Anh] L1-07 (ADR-0022) — "ghế" = vai trò @ phạm vi: ai đang giữ ghế tính từ lần gán còn hiệu lực, không có bảng vị trí
import { sql, type Kysely, type RawBuilder } from 'kysely';
import { ORG_PATH_SEP, scopeContains } from '../core/authz/engine.js';
import { loadAuthzSnapshot, loadAuthzSnapshots, TENANT_ROLE_PREFIX, type AuthzSnapshot } from '../core/authz/store.js';
import { SYSTEM_ROLE_PREFIX } from '../core/authz/legacy.js';
import type { AuthzResourceContext } from '../core/authz/types.js';
import type { Db } from '../db/client.js';
import { Errors } from '../core/errors.js';
import { masterdataFor } from '../core/masterdata-port.js';
import { isKnownRole } from '../core/roles.js';

/** A seat: a role key (system role, or `tenant:<id>`) at a scope. Whoever holds that role there now holds the seat. */
export interface TaskSeat { role: string; scope: { type: 'tenant' | 'branch' | 'warehouse' | 'org_unit'; id?: string | undefined } }
/** Seat columns of `entity_tasks`. */
export interface SeatColumns { seat_role: string | null; seat_tenant_role_id: string | null; seat_scope_type: TaskSeat['scope']['type']; seat_scope_id: string | null }

const any = (tx: unknown) => tx as Kysely<any>;
const roleId = (c: SeatColumns) => (c.seat_role ? `${SYSTEM_ROLE_PREFIX}${c.seat_role}` : `${TENANT_ROLE_PREFIX}${c.seat_tenant_role_id}`);
/** Columns of a stored row, back to the seat shape. */
export const seatOfRow = (r: Record<string, unknown>): TaskSeat | null => (r.seat_scope_type
  ? { role: r.seat_role ? String(r.seat_role) : `${TENANT_ROLE_PREFIX}${r.seat_tenant_role_id}`, scope: { type: r.seat_scope_type as TaskSeat['scope']['type'], ...(r.seat_scope_id != null ? { id: String(r.seat_scope_id) } : {}) } }
  : null);

/** Where each seat is, asked from the app's master data. A seat that cannot be located is held by nobody (closed). */
async function locate(tx: unknown, tenantId: string, seats: readonly SeatColumns[]): Promise<(c: SeatColumns) => AuthzResourceContext | null> {
  const ids = (t: SeatColumns['seat_scope_type']) => [...new Set(seats.filter((s) => s.seat_scope_type === t).map((s) => String(s.seat_scope_id)))];
  const want = { branch: ids('branch'), warehouse: ids('warehouse'), orgUnit: ids('org_unit') };
  const info = want.branch.length + want.warehouse.length + want.orgUnit.length
    ? await masterdataFor(tx as Db, tenantId, 'core.task.seat')?.orgScopes(want) : undefined;
  return (c) => {
    const id = String(c.seat_scope_id);
    if (c.seat_scope_type === 'tenant') return {};
    if (c.seat_scope_type === 'branch') return info?.branch[id] ? { branchId: id } : null;
    if (c.seat_scope_type === 'warehouse') { const w = info?.warehouse[id]; return w ? { warehouseId: id, branchId: w.branchId } : null; }
    const n = info?.orgUnit[id];
    return n?.path && !n.path.endsWith(ORG_PATH_SEP) ? { orgPath: n.path } : null;
  };
}

// [2026-12-21 07:38 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — the workspace queue locates seats by the same rule
/**
 * Where each seat is, for a list of tasks; a seat that cannot be located maps to null.
 * @bizcity-role GRD
 */
export const locateSeats = (tx: unknown, tenantId: string, seats: readonly SeatColumns[]): Promise<(c: SeatColumns) => AuthzResourceContext | null> => locate(tx, tenantId, seats);

/** Holds the seat now: an active role, an assignment inside its window with purpose `operate` or `approve`, whose scope contains the seat. */
function holds(snap: AuthzSnapshot, seat: SeatColumns, where: AuthzResourceContext | null, now: Date): boolean {
  const id = roleId(seat);
  if (!where || !snap.roles.get(id)?.isActive) return false;
  return snap.assignments.some((a) => a.roleId === id && !a.revokedAt
    && (!a.validFrom || new Date(a.validFrom) <= now) && (!a.validTo || new Date(a.validTo) > now)
    && a.purposes.some((p) => p === 'operate' || p === 'approve')
    // Ghế toàn đơn vị: chỉ lần gán toàn đơn vị (scopeContains coi "không vị trí" là phạm vi nào cũng chứa).
    && a.scopes.some((s) => (seat.seat_scope_type === 'tenant' ? s.kind === 'all' : scopeContains(s, where))));
}

/** Of these seats, the ones `userId` holds now. */
export async function seatsHeld<T extends SeatColumns>(tx: unknown, tenantId: string, userId: string, seats: readonly T[]): Promise<T[]> {
  if (!seats.length) return [];
  const [snap, where] = [await loadAuthzSnapshot(tx as Db, tenantId, userId), await locate(tx, tenantId, seats)];
  const now = new Date();
  return seats.filter((s) => holds(snap, s, where(s), now));
}

/** Active users holding the seat now (at most `limit`), to notify them. */
export async function seatHolders(tx: unknown, tenantId: string, seat: SeatColumns, limit = 50): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`
    SELECT u.id::text AS id FROM users u WHERE u.tenant_id = ${tenantId} AND u.is_active AND (
      u.role = ${seat.seat_role} OR EXISTS (SELECT 1 FROM user_role_assignments a WHERE a.tenant_id = u.tenant_id AND a.user_id = u.id AND a.revoked_at IS NULL
        AND (a.role = ${seat.seat_role} OR a.tenant_role_id = ${seat.seat_tenant_role_id}::bigint)))
    ORDER BY u.id LIMIT 500`.execute(tx as Db);
  const where = await locate(tx, tenantId, [seat]);
  const out: string[] = [];
  for (const { id } of rows) {
    if (holds(await loadAuthzSnapshot(tx as Db, tenantId, id), seat, where(seat), new Date())) out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

/** A role key (system role or `tenant:<id>`) checked against this tenant's roles; returns the column values and a label. */
export async function resolveRole(tx: unknown, tenantId: string, key: string, field: string): Promise<{ role: string | null; tenantRole: string | null; label: string }> {
  if (isKnownRole(key)) return { role: key, tenantRole: null, label: key };
  const m = /^tenant:(\d{1,18})$/.exec(key);
  const r = m ? await any(tx).selectFrom('tenant_roles').select(['id', 'label']).where('tenant_id', '=', tenantId).where('id', '=', m[1]).where('is_active', '=', true).executeTakeFirst() : undefined;
  if (!r) throw Errors.validation(`Không có vai trò "${key}" đang dùng trong đơn vị`, { field });
  return { role: null, tenantRole: String(r.id), label: String(r.label) };
}

/** Check a requested seat against this tenant's roles and the app's master data; returns the columns and a readable label. */
export async function resolveSeat(tx: unknown, tenantId: string, seat: TaskSeat): Promise<{ columns: SeatColumns; label: string }> {
  const { type, id } = seat.scope;
  if ((type === 'tenant') !== (id === undefined)) throw Errors.validation('Phạm vi toàn đơn vị không có id; phạm vi khác phải có id', { field: 'seat.scope.id' });
  const { role: seatRole, tenantRole, label } = await resolveRole(tx, tenantId, seat.role, 'seat.role');
  const columns: SeatColumns = { seat_role: seatRole, seat_tenant_role_id: tenantRole, seat_scope_type: type, seat_scope_id: id ?? null };
  if (!(await locate(tx, tenantId, [columns]))(columns)) throw Errors.validation(`Không có phạm vi ${type} ${id} trong đơn vị`, { field: 'seat.scope.id' });
  return { columns, label: type === 'tenant' ? `${label} @ toàn đơn vị` : `${label} @ ${type}:${id}` };
}

// [2026-12-21 09:05 AM Johnny Chu - Chu Hoàng Anh] L1-08 (ADR-0022) — leo thang: từ ghế đi lên theo cây đơn vị, cấp gần nhất có người giữ vai leo thang thì nhận
/** Escalation columns of `entity_tasks`. */
export interface EscalationColumns { escalate_role: string | null; escalate_tenant_role_id: string | null; escalated_at?: unknown; escalated_level?: string | null }
const escRoleId = (c: EscalationColumns) => (c.escalate_role ? `${SYSTEM_ROLE_PREFIX}${c.escalate_role}` : `${TENANT_ROLE_PREFIX}${c.escalate_tenant_role_id}`);

/**
 * Levels from the seat up, nearest first: `warehouse:<id>`, `branch:<id>`, `org:<unit path>` for the branch's unit and each parent, then `all`.
 * The org levels need the app's master data to give the branch a unit `path`; without it only the own levels and `all` remain. `null`: the seat cannot be located.
 */
export async function levelsOf(tx: unknown, tenantId: string, c: SeatColumns): Promise<string[] | null> {
  if (c.seat_scope_type === 'tenant') return ['all'];
  const md = masterdataFor(tx as Db, tenantId, 'core.task.escalate');
  if (!md) return null;
  const id = String(c.seat_scope_id);
  const none = { branch: [], warehouse: [], orgUnit: [] };
  const levels: string[] = [];
  let path: string | undefined;
  if (c.seat_scope_type === 'org_unit') {
    path = (await md.orgScopes({ ...none, orgUnit: [id] })).orgUnit[id]?.path;
    if (!path) return null;
  } else {
    let branchId = id;
    if (c.seat_scope_type === 'warehouse') {
      const w = (await md.orgScopes({ ...none, warehouse: [id] })).warehouse[id];
      if (!w) return null;
      levels.push(`warehouse:${id}`); branchId = w.branchId;
    }
    const b = (await md.orgScopes({ ...none, branch: [branchId] })).branch[branchId];
    if (!b) return null;
    levels.push(`branch:${branchId}`); path = b.path;
  }
  for (let p = path ?? ''; p; p = p.includes(ORG_PATH_SEP) ? p.slice(0, p.lastIndexOf(ORG_PATH_SEP)) : '') levels.push(`org:${p}`);
  return [...levels, 'all'];
}

/**
 * Holds the role AT a level. Judged by the assignment's OWN scope (the first in its list: the unit, branch or warehouse it was given for),
 * so a regional manager does not count as the branch's manager just because the region contains the branch.
 */
const holdsAtLevel = (snap: AuthzSnapshot, roleId: string, level: string, now: Date): boolean => levelsHeld(snap, now).some((x) => x.roleId === roleId && x.level === level);
/** An assignment that lets the person do or approve work now. */
const working = (snap: AuthzSnapshot, a: AuthzSnapshot['assignments'][number], now: Date): boolean => !!snap.roles.get(a.roleId)?.isActive && !a.revokedAt
  && (!a.validFrom || new Date(a.validFrom) <= now) && (!a.validTo || new Date(a.validTo) > now) && a.purposes.some((p) => p === 'operate' || p === 'approve');
/** Every (role, level) pair the person holds now; the level is spelled as in `escalated_level`. */
function levelsHeld(snap: AuthzSnapshot, now: Date): { roleId: string; level: string }[] {
  return snap.assignments.flatMap((a) => {
    const own = a.scopes[0];
    if (!own || !working(snap, a, now)) return [];
    const level = own.kind === 'all' ? 'all' : own.kind === 'org_unit' ? `org:${own.path}` : own.kind === 'branch' || own.kind === 'warehouse' ? `${own.kind}:${own.id}` : null;
    return level ? [{ roleId: a.roleId, level }] : [];
  });
}

// [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024), L-230 — the person's own conditions go into the query. Reading the first N rows of everybody and filtering afterwards lost work without a word.
/**
 * SQL conditions on `entity_tasks` for one person: `role` = tasks of a role they hold somewhere (check the place with `seatsHeld`), `escalated` = exactly the escalated tasks they receive.
 * @bizcity-role GRD
 */
export async function heldFilters(tx: unknown, tenantId: string, userId: string): Promise<{ role: RawBuilder<boolean>; escalated: RawBuilder<boolean> }> {
  const snap = await loadAuthzSnapshot(tx as Db, tenantId, userId), now = new Date(), up = levelsHeld(snap, now);
  const keys = (prefix: string) => [...new Set(snap.assignments.filter((a) => a.roleId.startsWith(prefix) && working(snap, a, now)).map((a) => a.roleId.slice(prefix.length)))];
  return {
    role: sql<boolean>`(seat_role = ANY(${keys(SYSTEM_ROLE_PREFIX)}::text[]) OR seat_tenant_role_id = ANY(${keys(TENANT_ROLE_PREFIX)}::bigint[]))`,
    escalated: sql<boolean>`EXISTS (SELECT 1 FROM unnest(${up.map((x) => x.roleId)}::text[], ${up.map((x) => x.level)}::text[]) AS h(role, level)
      WHERE h.level = escalated_level AND h.role = COALESCE(${SYSTEM_ROLE_PREFIX}::text || escalate_role, ${TENANT_ROLE_PREFIX}::text || escalate_tenant_role_id))`,
  };
}
/**
 * Is there anybody among `userIds` who would receive an escalation of this role from this seat? Answers for many seats with one read of the people.
 * @bizcity-role GRD
 */
export async function escalationReach(tx: unknown, tenantId: string, userIds: readonly string[]): Promise<(role: EscalationColumns, seat: SeatColumns) => Promise<boolean>> {
  const now = new Date(), held = new Set([...(await loadAuthzSnapshots(tx as Db, tenantId, userIds)).values()].flatMap((s) => levelsHeld(s, now).map((x) => `${x.roleId}|${x.level}`)));
  const levels = new Map<string, string[] | null>();
  return async (role, seat) => {
    const k = `${seat.seat_scope_type}:${seat.seat_scope_id}`;
    if (!levels.has(k)) levels.set(k, await levelsOf(tx, tenantId, seat));
    return (levels.get(k) ?? []).some((l) => held.has(`${escRoleId(role)}|${l}`));
  };
}

/** Active users holding the escalation role at `level` now (at most `limit`). */
export async function levelHolders(tx: unknown, tenantId: string, c: EscalationColumns, level: string, limit = 50): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`
    SELECT u.id::text AS id FROM users u WHERE u.tenant_id = ${tenantId} AND u.is_active AND (
      u.role = ${c.escalate_role} OR EXISTS (SELECT 1 FROM user_role_assignments a WHERE a.tenant_id = u.tenant_id AND a.user_id = u.id AND a.revoked_at IS NULL
        AND (a.role = ${c.escalate_role} OR a.tenant_role_id = ${c.escalate_tenant_role_id}::bigint)))
    ORDER BY u.id LIMIT 500`.execute(tx as Db);
  const out: string[] = [];
  for (const { id } of rows) {
    if (holdsAtLevel(await loadAuthzSnapshot(tx as Db, tenantId, id), escRoleId(c), level, new Date())) out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

/** Of these escalated tasks, the ones `userId` receives now (holds the escalation role at the level the task was moved to). */
export async function escalationsHeld<T extends EscalationColumns>(tx: unknown, tenantId: string, userId: string, rows: readonly T[]): Promise<T[]> {
  const todo = rows.filter((r) => r.escalated_level);
  if (!todo.length) return [];
  const snap = await loadAuthzSnapshot(tx as Db, tenantId, userId);
  const now = new Date();
  return todo.filter((r) => holdsAtLevel(snap, escRoleId(r), r.escalated_level!, now));
}
