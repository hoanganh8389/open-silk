// @bizcity-layer P permissions
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — W1 / W2: the seats a person holds, one chosen seat per write, and the scope a seat may read
/**
 * A seat is a role at a place, computed from the grants that already exist (`users.role` + `user_role_assignments`); no new table and no new grant.
 *   reads   may add up several seats, each with its own scope
 *   writes  are decided with exactly one seat, against the stored record; deny rules of the person's other roles still win
 * Scope answers keep four cases apart: all / some / empty / unknown. Unknown (unit tree or master data unavailable) is a state to show, never an empty list.
 */
import { createHash } from 'node:crypto';
import { sql, type RawBuilder } from 'kysely';
import { WORKSPACE_CONTRACT, WORKSPACE_REASONS as R, type WorkspaceCalendarInfo, type WorkspaceContextInfo, type WorkspacePlace, type WorkspaceReason, type WorkspaceScope, type WorkspaceSeat } from '@bizcity/contracts';
import type { Db } from '../../db/client.js';
import { currentActionScope } from '../audit.js';
import { ADMIN_ROLES, type AuthContext, type Permission } from '../auth.js';
import { explain, ORG_PATH_SEP, scopeContains, scopeOf } from '../authz/engine.js';
import { permissionCatalog } from '../authz/scope.js';
import { loadAuthzSnapshots, type AuthzSnapshot } from '../authz/store.js';
import type { AuthzAssignment, AuthzPurpose, AuthzRecord, AuthzResourceContext, AuthzRole } from '../authz/types.js';
import { Errors } from '../errors.js';
import { EMPTY_ORG_SCOPES, masterdataFor, type OrgScopeInfo } from '../masterdata-port.js';
import { businessDay, calendarAt } from './calendar.js';
import { guarded, workspaceError } from './guard.js';

export { businessDay, guarded, workspaceError };

/**
 * Seat plus what the engine needs; the extra fields stay on the server.
 * @bizcity-role GRD
 */
export interface ServerSeat extends WorkspaceSeat {
  roleCode: string;
  roleId: string;
  assignments: AuthzAssignment[];
  /** Where the seat is; null when it cannot be located. */
  where: AuthzResourceContext | null;
  /** Branch codes the seat covers; null = every branch. */
  branchCodes: string[] | null;
}

/**
 * The person's seats at one moment, with one of them possibly chosen.
 * @bizcity-role GRD
 */
export interface Workspace {
  conn: Db; auth: AuthContext; tenantId: string; userId: string; now: Date; businessDate: string;
  snapshot: AuthzSnapshot; treeVersion: string; seats: ServerSeat[]; current: ServerSeat | null;
  /** Why no seat is chosen although one was asked for. Never silently replaced by another, wider seat. */
  issue: WorkspaceReason | null;
  /** Calendar `businessDate` came from; null when the caller named the day. */
  calendar: WorkspaceCalendarInfo | null;
}

type PrimaryPolicy = (role: string, facts: { scopedAssignments: number }) => 'tenant' | 'none';
const defaultPolicy: PrimaryPolicy = () => 'none';
let primaryPolicy = defaultPolicy;
/**
 * Whether the primary role (`users.role`) of a non-admin counts as a seat over the whole tenant. Default: no, because "nobody assigned a place" is not "every place".
 * An app whose small tenants work without assignments opts in here; `scopedAssignments` counts revoked and expired ones too, so losing the last one does not widen anything.
 * @bizcity-role GRD CTR
 */
export function definePrimarySeatPolicy(policy: PrimaryPolicy | null): void { primaryPolicy = policy ?? defaultPolicy; }

const sha = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 24);
/** Role key without the engine's `system:` prefix (`tenant:<id>` stays). */
const roleKeyOf = (roleId: string): string => roleId.replace(/^system:/, '');
/**
 * Seat id of a role at a place.
 * @bizcity-role FND
 */
export const seatIdOf = (role: string, place: WorkspacePlace): string => `${role}@${place.type}${place.id ? `:${place.id}` : ''}`;
const PREVIEW = 'preview:';

/** Ask the owner of the unit tree about these places; `null` = it cannot answer now. */
async function treeOf(conn: Db, tenantId: string, places: readonly WorkspacePlace[]): Promise<OrgScopeInfo | null> {
  const ids = (t: WorkspacePlace['type']) => [...new Set(places.filter((p) => p.type === t).map((p) => p.id!))].sort();
  const want = { branch: ids('branch'), warehouse: ids('warehouse'), orgUnit: ids('org_unit') };
  if (!want.branch.length && !want.warehouse.length && !want.orgUnit.length) return EMPTY_ORG_SCOPES;
  const got = await guarded(conn, async () => masterdataFor(conn, tenantId, 'core.workspace.open')?.orgScopes(want));
  if (!got.ok || !got.value) return null;
  // A warehouse knows its branch; the branch's unit path is asked once more so that a region covers its warehouses.
  const more = [...new Set(Object.values(got.value.warehouse).map((w) => w.branchId))].filter((b) => !got.value!.branch[b]);
  if (!more.length) return got.value;
  const second = await guarded(conn, async () => masterdataFor(conn, tenantId, 'core.workspace.open')!.orgScopes({ branch: more, warehouse: [], orgUnit: [] }));
  return second.ok ? { ...got.value, branch: { ...second.value.branch, ...got.value.branch } } : null;
}
function whereIs(info: OrgScopeInfo, p: WorkspacePlace): AuthzResourceContext | null {
  if (p.type === 'tenant') return {};
  if (p.type === 'org_unit') { const n = info.orgUnit[p.id!]; return n?.path && !n.path.endsWith(ORG_PATH_SEP) ? { orgPath: n.path } : null; }
  const branchId = p.type === 'branch' ? p.id! : info.warehouse[p.id!]?.branchId;
  if (!branchId || (p.type === 'branch' && !info.branch[branchId])) return null;
  const path = info.branch[branchId]?.path;
  return { branchId, ...(p.type === 'warehouse' ? { warehouseId: p.id! } : {}), ...(path ? { orgPath: path } : {}) };
}
/**
 * Locate one place through the app's master data, for a permission decision on a record that sits there. `null` = no such place; throws when the source cannot answer.
 * @bizcity-role GRD
 */
export async function locatePlace(conn: Db, tenantId: string, place: WorkspacePlace): Promise<AuthzResourceContext | null> {
  const info = await treeOf(conn, tenantId, [place]);
  if (!info) throw workspaceError('not_ready', R.SCOPE_SOURCE_UNAVAILABLE, 'Chưa đọc được cây đơn vị / kho — thử lại sau, chưa kết luận được phạm vi');
  return whereIs(info, place);
}

// [2026-12-22 08:04 PM Johnny Chu - Chu Hoàng Anh] BA-C6 (ADR-0024)
/**
 * Locate several places with one question to the owner of the tree, keyed by `<type>:<id>`. `null` = no such place; throws when the source cannot answer.
 * @bizcity-role GRD
 */
export async function locatePlaces(conn: Db, tenantId: string, places: readonly WorkspacePlace[]): Promise<Map<string, AuthzResourceContext | null>> {
  const info = await treeOf(conn, tenantId, places);
  if (!info) throw workspaceError('not_ready', R.SCOPE_SOURCE_UNAVAILABLE, 'Chưa đọc được cây đơn vị / kho — thử lại sau, chưa kết luận được phạm vi');
  return new Map(places.map((p) => [`${p.type}:${p.id ?? ''}`, whereIs(info, p)]));
}

/** Only the part of the tree the seats stand on, so another person's place does not change this person's context. */
const treePart = (info: OrgScopeInfo, seats: readonly ServerSeat[]) => seats.map((s) => [s.id, s.where, s.branchCodes, s.assignments.map((a) => a.scopes)]);
const placeOf = (a: AuthzAssignment, raw: Map<string, WorkspacePlace>): WorkspacePlace => raw.get(a.id) ?? { type: 'tenant' };

/**
 * List the seats of the signed-in person and bind the asked one. `seat` accepts a seat id or the id of one of its assignments. API keys hold no seat.
 * @bizcity-role GRD RNT
 */
export async function openWorkspace(conn: Db, auth: AuthContext, opts: { seat?: string | null | undefined; businessDate?: string | undefined; now?: Date } = {}): Promise<Workspace> {
  const userId = /^user:(\d{1,18})$/.exec(auth.actor)?.[1];
  if (auth.kind !== 'user' || !userId) throw workspaceError('forbidden', R.NO_SEAT, 'Ghế làm việc chỉ dành cho người dùng đã đăng nhập, không dùng khoá API');
  const facts = await loadFacts(conn, auth.tenantId, [userId]);
  return onItsDay(build(conn, auth, userId, facts, opts), opts.businessDate);
}
// [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024), L-232
/**
 * Put the workspace on the business day of its chosen seat (without one: of the tenant), unless the caller named a day.
 * @bizcity-role RNT
 */
export async function onItsDay(ws: Workspace, named: string | undefined): Promise<Workspace> {
  if (named) return ws;
  const got = await calendarAt(ws.conn, ws.tenantId, ws.current?.place ?? { type: 'tenant' }, ws.now);
  return { ...ws, businessDate: got.date, calendar: got.info };
}
/**
 * Seats of several people, for reports: the number of queries does not grow with the number of people. Inactive accounts are left out.
 * @bizcity-role GRD
 */
export async function openWorkspaces(conn: Db, tenantId: string, userIds: readonly string[], now?: Date): Promise<Map<string, Workspace>> {
  if (!userIds.length) return new Map();
  const { rows } = await sql<{ id: string; role: string }>`SELECT id::text, role FROM users WHERE tenant_id = ${tenantId} AND is_active AND id = ANY(${[...userIds]}::bigint[]) ORDER BY id`.execute(conn);
  const facts = await loadFacts(conn, tenantId, rows.map((r) => r.id));
  return new Map(rows.map((u) => [u.id, build(conn, { tenantId, actor: `user:${u.id}`, actorName: '', kind: 'user', role: u.role, roles: [u.role], permissions: new Set() }, u.id, facts, now ? { now } : {})]));
}

interface AssignmentFact { user_id: string; id: string; scope_type: WorkspacePlace['type']; scope_id: string | null; revoked: boolean; role: string | null; tenant_role_id: string | null }
interface Facts { snaps: Map<string, AuthzSnapshot>; rows: AssignmentFact[]; info: OrgScopeInfo | null }
const rawPlace = (r: AssignmentFact): WorkspacePlace => (r.scope_type === 'tenant' ? { type: 'tenant' } : { type: r.scope_type, id: String(r.scope_id) });
async function loadFacts(conn: Db, tenantId: string, userIds: readonly string[]): Promise<Facts> {
  const got = await guarded(conn, async () => {
    const snaps = await loadAuthzSnapshots(conn, tenantId, userIds, async (fn) => { const r = await guarded(conn, fn); return r.ok ? r.value : undefined; });
    const { rows } = await sql<AssignmentFact>`
      SELECT user_id::text, id::text, scope_type, scope_id::text, revoked_at IS NOT NULL AS revoked, role, tenant_role_id::text
        FROM user_role_assignments WHERE tenant_id = ${tenantId} AND user_id = ANY(${[...userIds]}::bigint[])`.execute(conn);
    return { snaps, rows };
  });
  if (!got.ok) throw workspaceError('not_ready', R.PERMISSION_SOURCE_UNAVAILABLE, 'Chưa đọc được quyền của bạn — thử lại sau');
  return { ...got.value, info: await treeOf(conn, tenantId, got.value.rows.filter((r) => !r.revoked).map(rawPlace)) };
}
function build(conn: Db, auth: AuthContext, userId: string, facts: Facts, opts: { seat?: string | null | undefined; businessDate?: string | undefined; now?: Date }): Workspace {
  const now = opts.now ?? new Date(), snap = facts.snaps.get(userId)!, rows = facts.rows.filter((r) => r.user_id === userId), info = facts.info;
  const raw = new Map(rows.map((r): [string, WorkspacePlace] => [`ura:${r.id}`, rawPlace(r)]));
  const scoped = rows.filter((r) => r.scope_type !== 'tenant').length;

  const groups = new Map<string, { place: WorkspacePlace; roleId: string; list: AuthzAssignment[] }>();
  for (const a of snap.assignments) {
    const role = snap.roles.get(a.roleId);
    if (role?.kind === 'restriction') continue; // takes rights away; nobody works from it
    const place = placeOf(a, raw), id = seatIdOf(roleKeyOf(a.roleId), place);
    const g = groups.get(id) ?? { place, roleId: a.roleId, list: [] };
    g.list.push(a); groups.set(id, g);
  }
  const seats: ServerSeat[] = [...groups].map(([id, g]) => {
    const role = snap.roles.get(g.roleId);
    const live = g.list.filter((a) => (!a.validFrom || new Date(a.validFrom) <= now) && (!a.validTo || new Date(a.validTo) > now));
    const upcoming = g.list.some((a) => a.validFrom && new Date(a.validFrom) > now);
    const key = roleKeyOf(g.roleId);
    const onlyPrimary = g.list.every((a) => a.id.startsWith('legacy:'));
    const where = info ? whereIs(info, g.place) : g.place.type === 'tenant' ? {} : null;
    const [status, reason]: [WorkspaceSeat['status'], WorkspaceReason | null] = !role?.isActive ? ['role_inactive', R.SEAT_ROLE_INACTIVE]
      : !live.length ? (upcoming ? ['upcoming', R.SEAT_UPCOMING] : ['expired', R.SEAT_EXPIRED])
        : onlyPrimary && !ADMIN_ROLES.has(key) && primaryPolicy(key, { scopedAssignments: scoped }) !== 'tenant' ? ['scope_unset', R.SEAT_SCOPE_UNSET]
          : !where ? ['unlocated', info ? R.SEAT_SCOPE_MISSING : R.SCOPE_SOURCE_UNAVAILABLE] : ['active', null];
    const use = live.length ? live : g.list;
    const from = use.map((a) => a.validFrom ?? null), to = use.map((a) => a.validTo ?? null);
    const node = g.place.type === 'branch' ? info?.branch[g.place.id!] : g.place.type === 'org_unit' ? info?.orgUnit[g.place.id!] : undefined;
    const wh = g.place.type === 'warehouse' ? info?.warehouse[g.place.id!] : undefined;
    return {
      id, role: key, roleCode: role?.code ?? key, roleId: g.roleId, roleLabel: role?.label ?? key, place: g.place, placeCode: node?.code ?? null,
      purposes: [...new Set(use.flatMap((a) => a.purposes))], assignmentIds: g.list.filter((a) => a.id.startsWith('ura:')).map((a) => a.id.slice(4)), assignments: live,
      status, selectable: reason === null, reason, where,
      branchCodes: g.place.type === 'tenant' ? null : g.place.type === 'org_unit' ? info?.orgUnit[g.place.id!]?.branchCodes ?? [] : [node?.code ?? wh?.branchCode].filter((x): x is string => !!x),
      validFrom: from.includes(null) ? null : from.sort()[0]!, validTo: to.includes(null) ? null : to.sort().at(-1)!,
    };
  }).sort((a, b) => a.id.localeCompare(b.id));

  const asked = opts.seat ?? null;
  const hit = asked ? seats.find((s) => s.id === asked || s.assignmentIds.includes(asked)) : undefined;
  let issue: WorkspaceReason | null = null;
  if (asked && !hit) {
    issue = asked.startsWith(PREVIEW) ? R.PREVIEW_READ_ONLY
      : rows.some((r) => r.revoked && (r.id === asked || seatIdOf(r.role ?? `tenant:${r.tenant_role_id}`, raw.get(`ura:${r.id}`)!) === asked)) ? R.SEAT_REVOKED : R.SEAT_UNKNOWN;
  } else if (hit && !hit.selectable) issue = hit.reason;
  return { conn, auth, tenantId: auth.tenantId, userId, now, businessDate: opts.businessDate ?? businessDay(now), snapshot: snap, treeVersion: info ? sha(treePart(info, seats)) : 'unavailable', seats, current: hit?.selectable ? hit : null, issue, calendar: null };
}

/**
 * Context stamped on every read result. The id changes with person, seat, permission version, unit tree, day and the set of usable seats.
 * @bizcity-role GRD
 */
export function contextOf(ws: Workspace): WorkspaceContextInfo {
  const usable = ws.seats.filter((s) => s.selectable).map((s) => [s.id, s.validTo]);
  return { contract: WORKSPACE_CONTRACT, permissionVersion: ws.snapshot.authzVersion, treeVersion: ws.treeVersion, seatId: ws.current?.id ?? null, businessDate: ws.businessDate,
    asOf: ws.now.toISOString(), seatEndsAt: ws.current?.validTo ?? null, ...(ws.calendar ? { calendar: ws.calendar } : {}),
    contextId: sha([ws.tenantId, ws.userId, ws.current?.id ?? null, ws.snapshot.authzVersion, ws.treeVersion, ws.businessDate, usable]) };
}
/**
 * Seat without the fields that stay on the server.
 * @bizcity-role FND
 */
export function publicSeat({ roleCode: _c, roleId: _r, assignments: _a, where: _w, branchCodes: _b, ...s }: ServerSeat): WorkspaceSeat { return s; }

/**
 * The chosen seat, or the error that says why there is none.
 * @bizcity-role GRD
 */
export function requireSeatOf(ws: Workspace): ServerSeat {
  if (ws.current) return ws.current;
  const reason = ws.issue ?? R.SEAT_REQUIRED;
  if (reason === R.SCOPE_SOURCE_UNAVAILABLE) throw workspaceError('not_ready', reason, 'Chưa đọc được cây đơn vị / kho nên chưa dùng được ghế này — thử lại sau');
  throw workspaceError('forbidden', reason, reason === R.SEAT_REQUIRED ? 'Chọn một ghế làm việc trước khi ghi' : 'Ghế đã chọn không dùng được để ghi — chọn ghế khác');
}

/** Deny rules of the person's other live roles: they still win when only one seat is used. */
function denies(ws: Workspace, seat: ServerSeat): { roles: Map<string, AuthzRole>; assignments: AuthzAssignment[] } {
  const roles = new Map<string, AuthzRole>(); const assignments: AuthzAssignment[] = [];
  const own = new Set(seat.assignments.map((a) => a.id));
  for (const a of ws.snapshot.assignments) {
    const role = ws.snapshot.roles.get(a.roleId);
    if (own.has(a.id) || !role?.isActive) continue;
    const rules = role.rules.filter((r) => r.effect === 'deny');
    if (!rules.length) continue;
    const id = `deny:${a.roleId}`;
    roles.set(id, { ...role, id, rules }); assignments.push({ ...a, roleId: id });
  }
  return { roles, assignments };
}
const located = (r: AuthzResourceContext): boolean => !!(r.branchId || r.warehouseId || r.orgPath);
/** A session without its role list (a ticket with its own, smaller right set) may not get more than that set through a seat. */
const sessionAllows = (ws: Workspace, p: string): boolean => !!ws.auth.roles || ws.auth.permissions.has(p as Permission);

/**
 * Decision taken with one seat.
 * @bizcity-role GRD
 */
export interface SeatDecision { allowed: boolean; reason: WorkspaceReason | null; reasonCode: string; seatId: string; failed?: { condition: string; need: unknown; have: unknown }; record: AuthzRecord | null }
/**
 * Decide one permission on one stored record with ONE seat. The person's other seats add nothing; their deny rules still apply. The resource comes from the database, never from the client.
 * @bizcity-role GRD
 */
export async function authorizeSeat(ws: Workspace, seat: ServerSeat, permission: string, resource: AuthzResourceContext, purpose: AuthzPurpose = 'operate'): Promise<SeatDecision> {
  const no = (reason: WorkspaceReason, reasonCode: string = reason): SeatDecision => ({ allowed: false, reason, reasonCode, seatId: seat.id, record: null });
  if (!seat.selectable) return no(seat.reason!);
  if (seat.place.type !== 'tenant' && !located(resource)) return no(R.OUT_OF_SCOPE);
  if (!sessionAllows(ws, permission)) return no(R.NOT_ALLOWED);
  const d = denies(ws, seat);
  const roles = new Map([...ws.snapshot.roles, ...d.roles]);
  // A deny whose own place cannot be located now would silently stop applying: refuse instead of guessing.
  const catalog = await permissionCatalog();
  for (const a of d.assignments.filter((x) => !x.scopes.length)) {
    const hit = explain({ principal: { kind: 'user', id: ws.userId }, permission, purpose, now: ws.now, authzVersion: 0, catalog, assignments: [{ ...a, scopes: [{ kind: 'all' }] }], roles: d.roles });
    if (hit.reasonCode === 'AUTHZ-DENIED-BY-RULE') return no(R.SCOPE_SOURCE_UNAVAILABLE);
  }
  // A deny tied to a place cannot be judged without the resource's place: it then counts everywhere (engine rule).
  const assignments = [...seat.assignments, ...d.assignments];
  const { trace, ...e } = explain({ principal: { kind: 'user', id: ws.userId }, permission, purpose, resource, now: ws.now, authzVersion: ws.snapshot.authzVersion, catalog, assignments, roles });
  const used = assignments.find((a) => a.id === e.matched[0]?.assignmentId);
  const record: AuthzRecord = { decisionId: e.decisionId, authzVersion: e.authzVersion, principal: `user:${ws.userId}`, permission, purpose, at: ws.now.toISOString(), allowed: e.allowed, reasonCode: e.reasonCode,
    ...(used ? { assignment: { id: used.id, role: seat.roleCode, scopes: used.scopes, validFrom: used.validFrom ?? null, validTo: used.validTo ?? null, amountMax: used.amountMax ?? null } } : {}), trace };
  const scope = currentActionScope();
  if (scope) (scope.authz ??= []).push(record);
  const inPlace = seat.assignments.some((a) => a.scopes.some((s) => scopeContains(s, resource)));
  return { allowed: e.allowed, reason: e.allowed ? null : inPlace ? R.NOT_ALLOWED : R.OUT_OF_SCOPE, reasonCode: e.reasonCode, seatId: seat.id, record, ...(e.failed ? { failed: e.failed } : {}) };
}
/**
 * `authorizeSeat` for the chosen seat, throwing `FORBIDDEN` with the workspace reason when refused.
 * @bizcity-role GRD
 */
export async function requireSeatAccess(ws: Workspace, permission: string, resource: AuthzResourceContext, purpose: AuthzPurpose = 'operate'): Promise<ServerSeat> {
  const seat = requireSeatOf(ws);
  const d = await authorizeSeat(ws, seat, permission, resource, purpose);
  if (!d.allowed) throw workspaceError('forbidden', d.reason!, `Ghế ${seat.roleLabel} không được làm việc này ở đây (${d.reasonCode})`, { seat: seat.id, permission, reasonCode: d.reasonCode, ...(d.failed ? { failed: d.failed } : {}) });
  return seat;
}

/**
 * Scope a seat may read for one permission. A deny at one place removes that place only; a deny over the whole tenant, or on the seat's own role, empties the scope.
 * @bizcity-role GRD
 */
export async function seatScope(ws: Workspace, seat: ServerSeat | null, permission: string, purpose: AuthzPurpose = 'report'): Promise<WorkspaceScope> {
  if (!seat) return ws.issue === R.SCOPE_SOURCE_UNAVAILABLE ? { kind: 'unknown', reason: ws.issue } : { kind: 'empty', reason: ws.issue ?? R.NO_SEAT };
  if (!seat.selectable) return seat.reason === R.SCOPE_SOURCE_UNAVAILABLE ? { kind: 'unknown', reason: seat.reason } : { kind: 'empty', reason: seat.reason! };
  if (!sessionAllows(ws, permission)) return { kind: 'empty', reason: R.NOT_ALLOWED };
  const base = { principal: { kind: 'user' as const, id: ws.userId }, permission, purpose, now: ws.now, authzVersion: ws.snapshot.authzVersion, catalog: await permissionCatalog() };
  const own = scopeOf({ ...base, assignments: seat.assignments, roles: ws.snapshot.roles });
  if (!own.all && !own.branchIds.length && !own.warehouseIds.length && !own.orgPaths.length) return { kind: 'empty', reason: R.NOT_ALLOWED };
  const d = denies(ws, seat);
  // Ask the engine whether each deny covers this permission: one matching rule set, no second copy of the pattern logic.
  const except = { branchIds: new Set<string>(), warehouseIds: new Set<string>(), orgPaths: new Set<string>() };
  for (const a of d.assignments) {
    const probe = explain({ ...base, assignments: [{ ...a, scopes: [{ kind: 'all' }] }], roles: d.roles });
    if (probe.reasonCode !== 'AUTHZ-DENIED-BY-RULE') continue;
    if (!a.scopes.length) return { kind: 'unknown', reason: R.SCOPE_SOURCE_UNAVAILABLE }; // a deny whose place cannot be located: do not guess
    for (const s of a.scopes) {
      if (s.kind === 'all') return { kind: 'empty', reason: R.NOT_ALLOWED };
      if (s.kind === 'branch') except.branchIds.add(s.id); else if (s.kind === 'warehouse') except.warehouseIds.add(s.id); else except.orgPaths.add(s.path);
    }
  }
  const ex = { branchIds: [...except.branchIds], warehouseIds: [...except.warehouseIds], orgPaths: [...except.orgPaths] };
  if (own.all) return { kind: 'all', except: ex };
  const branchIds = own.branchIds.filter((x) => !except.branchIds.has(x)), warehouseIds = own.warehouseIds.filter((x) => !except.warehouseIds.has(x));
  const orgPaths = own.orgPaths.filter((x) => !except.orgPaths.has(x));
  return branchIds.length || warehouseIds.length || orgPaths.length ? { kind: 'some', branchIds, warehouseIds, orgPaths, except: ex } : { kind: 'empty', reason: R.NOT_ALLOWED };
}

/**
 * Column names of the places a row belongs to. A two-sided document (transfer) gives one entry per side.
 * @bizcity-role DAT
 */
export interface PlaceColumns { branch?: string; warehouse?: string; orgPath?: string }
const under = (path: string, root: string): boolean => path === root || path.startsWith(`${root}${ORG_PATH_SEP}`);
/**
 * SQL condition for a scope, to put in the WHERE of every query BEFORE totals, paging or export. Ids travel as parameters. With two sides, seeing either side is enough,
 * and a denied place on any side hides the row. Throws on `unknown` instead of returning an empty list.
 * @bizcity-role GRD DAT
 */
export function seatWhere(scope: WorkspaceScope, columns: PlaceColumns | readonly PlaceColumns[]): RawBuilder<boolean> {
  if (scope.kind === 'unknown') throw workspaceError('not_ready', scope.reason, 'Chưa xác định được phạm vi dữ liệu — không trả danh sách rỗng thay cho lỗi');
  if (scope.kind === 'empty') return sql<boolean>`false`;
  const sides = Array.isArray(columns) ? columns as readonly PlaceColumns[] : [columns as PlaceColumns];
  const test = (s: { branchIds: readonly string[]; warehouseIds: readonly string[]; orgPaths: readonly string[] }, c: PlaceColumns) => {
    const parts: RawBuilder<boolean>[] = [];
    if (c.branch && s.branchIds.length) parts.push(sql<boolean>`coalesce(${sql.ref(c.branch)}::text = ANY(${[...s.branchIds]}::text[]), false)`);
    if (c.warehouse && s.warehouseIds.length) parts.push(sql<boolean>`coalesce(${sql.ref(c.warehouse)}::text = ANY(${[...s.warehouseIds]}::text[]), false)`);
    if (c.orgPath) for (const p of s.orgPaths) parts.push(sql<boolean>`coalesce(${sql.ref(c.orgPath)} = ${p} OR starts_with(${sql.ref(c.orgPath)}, ${`${p}${ORG_PATH_SEP}`}), false)`);
    return parts;
  };
  const any = (parts: RawBuilder<boolean>[]) => (parts.length ? sql<boolean>`(${sql.join(parts, sql` OR `)})` : sql<boolean>`false`);
  // A deny on a place the query cannot test must not be dropped silently.
  for (const c of sides) if ((scope.except.warehouseIds.length && !c.warehouse) || (scope.except.branchIds.length && !c.branch)) throw Errors.validation('seatWhere: người này bị cấm ở một nơi mà truy vấn không có cột để lọc — khai thêm cột branch / warehouse');
  const inside = scope.kind === 'all' ? sql<boolean>`true` : any(sides.flatMap((c) => test(scope, c)));
  const out = sides.flatMap((c) => test(scope.except, c));
  return out.length ? sql<boolean>`(${inside} AND NOT ${any(out)})` : inside;
}
/**
 * `seatWhere` for a row already in memory (search hits, files, tool results).
 * @bizcity-role GRD
 */
export function seatSees(scope: WorkspaceScope, places: { branchId?: string | null; warehouseId?: string | null; orgPath?: string | null } | readonly { branchId?: string | null; warehouseId?: string | null; orgPath?: string | null }[]): boolean {
  if (scope.kind === 'unknown') throw workspaceError('not_ready', scope.reason, 'Chưa xác định được phạm vi dữ liệu');
  if (scope.kind === 'empty') return false;
  const sides = (Array.isArray(places) ? places : [places]) as { branchId?: string | null; warehouseId?: string | null; orgPath?: string | null }[];
  const hit = (s: { branchIds: readonly string[]; warehouseIds: readonly string[]; orgPaths: readonly string[] }) => sides.some((p) => (!!p.branchId && s.branchIds.includes(p.branchId)) || (!!p.warehouseId && s.warehouseIds.includes(p.warehouseId)) || (!!p.orgPath && s.orgPaths.some((r) => under(p.orgPath!, r))));
  return !hit(scope.except) && (scope.kind === 'all' || hit(scope));
}
/**
 * Narrow a scope to branches or warehouses the person picked on screen. Only ever removes; a pick outside the seat leaves nothing.
 * @bizcity-role GRD
 */
export function narrowScope(scope: WorkspaceScope, pick: { branchIds?: readonly string[]; warehouseIds?: readonly string[] }): WorkspaceScope {
  if ((!pick.branchIds && !pick.warehouseIds) || scope.kind === 'empty' || scope.kind === 'unknown') return scope;
  const has = (list: readonly string[] | undefined, own: readonly string[]) => (list ? (scope.kind === 'all' ? [...list] : list.filter((x) => own.includes(x))) : []);
  const branchIds = has(pick.branchIds, scope.kind === 'some' ? scope.branchIds : []).filter((x) => !scope.except.branchIds.includes(x));
  const warehouseIds = has(pick.warehouseIds, scope.kind === 'some' ? scope.warehouseIds : []).filter((x) => !scope.except.warehouseIds.includes(x));
  return branchIds.length || warehouseIds.length ? { kind: 'some', branchIds, warehouseIds, orgPaths: [], except: scope.except } : { kind: 'empty', reason: R.OUT_OF_SCOPE };
}

/**
 * Viewer for `maskFields` that answers with the chosen seat's rights, not with the sum of all roles.
 * @bizcity-role GRD
 */
export async function seatViewer(ws: Workspace, seat: ServerSeat, permissions: readonly string[], purpose: AuthzPurpose = 'report'): Promise<{ can(p: Permission): boolean }> {
  const ok = new Set<string>();
  for (const p of new Set(permissions)) { const s = await seatScope(ws, seat, p, purpose); if (s.kind === 'all' || s.kind === 'some') ok.add(p); }
  return { can: (p) => ok.has(p) };
}

/**
 * Cache key for a computed read. Contains everything the answer depends on, so a seat switch or a permission change can never hit an old entry.
 * @bizcity-role FND
 */
export const workspaceCacheKey = (ws: Workspace, scope: WorkspaceScope, query: unknown): string => sha([contextOf(ws).contextId, scope, query]);
