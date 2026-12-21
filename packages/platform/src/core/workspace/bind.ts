// @bizcity-layer P actions
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — W1: binds an existing action to one seat (YC-L1-BL23-1)
import { WORKSPACE_REASONS as R } from '@bizcity/contracts';
import { sql, type RawBuilder } from 'kysely';
import type { Db } from '../../db/client.js';
import type { ActionContext } from '../actions.js';
import { listModulePermissions, type AuthContext, type Permission } from '../auth.js';
import { AUTHZ_PURPOSES, type AuthzPurpose, type AuthzResourceContext } from '../authz/types.js';
import { openWorkspace, requireSeatAccess, requireSeatOf, seatScope, seatWhere, workspaceError, type PlaceColumns, type ServerSeat, type Workspace } from './seats.js';

/**
 * The seat an action runs with, as seen by its handler.
 * @bizcity-role CTR GRD
 */
export interface BoundSeat {
  readonly id: string; readonly role: string; readonly place: { type: string; id?: string | undefined };
  /** Branch codes the seat covers; null = every branch. */
  readonly branchCodes: readonly string[] | null;
  can(p: Permission): boolean;
  require(p: Permission, resource: AuthzResourceContext, purpose?: AuthzPurpose): Promise<void>;
  readonly workspace: Workspace;
}

const checked = new WeakSet<object>();
/**
 * Whether the handler running in this transaction has limited itself to a place.
 * @bizcity-role GRD
 */
export const placeChecked = (trx: object): boolean => checked.has(trx);

/**
 * Look the named seat up among the caller's own live seats and check that THIS seat carries the action's permission. `more` are further permissions the handler may ask about with `can`.
 * @bizcity-role GRD
 */
export async function bindSeat(trx: Db, auth: AuthContext, seatId: string, permission: string, more: readonly string[] = []): Promise<BoundSeat> {
  const ws = await openWorkspace(trx, auth, { seat: seatId });
  const seat = requireSeatOf(ws);
  const known = new Map<string, boolean>();
  for (const p of new Set([...auth.permissions, permission, ...more])) known.set(p, await seatHas(ws, seat, p));
  if (permission !== 'public' && permission !== 'core:signed-in' && !known.get(permission)) throw workspaceError('forbidden', R.NOT_ALLOWED, `Ghế ${seat.roleLabel} không có quyền ${permission} — chọn ghế khác`, { seat: seat.id, permission });
  return { id: seat.id, role: seat.role, place: seat.place, branchCodes: seat.branchCodes, workspace: ws, can: (p) => known.get(p) ?? false,
    require: async (p, resource, purpose) => { await requireSeatAccess(ws, p, resource, purpose); checked.add(trx); } };
}
/** An unknown scope counts as held: the handler's own check then reports that the scope cannot be computed, instead of a plain "not allowed". */
async function seatHas(ws: Workspace, seat: ServerSeat, p: string): Promise<boolean> {
  for (const purpose of AUTHZ_PURPOSES) if ((await seatScope(ws, seat, p, purpose)).kind !== 'empty') return true;
  return false;
}
/**
 * The seat gate of one action call. For an action that does not declare `seat`, a named seat only narrows what the person's usual rights already opened.
 * For one that does, the right may come from the seat itself, at the seat's places. `branchCodes` null = no limit from seats.
 * @bizcity-role GRD
 */
export async function seatGate(trx: Db, auth: AuthContext, def: { id: string; permission: string; seat?: 'required' | 'optional' }, seatId?: string): Promise<{ seat: BoundSeat | null; branchCodes: readonly string[] | null }> {
  if (seatId) {
    const module = def.id.split('.')[0]!;
    const seat = await bindSeat(trx, auth, seatId, def.permission, def.seat ? listModulePermissions().filter((p) => p.module === module).map((p) => p.key) : []);
    return { seat, branchCodes: seat.branchCodes };
  }
  if (def.seat === 'required') throw workspaceError(auth.kind === 'user' ? 'validation' : 'forbidden', R.SEAT_REQUIRED, 'Chọn ghế thực hiện việc này rồi gửi lại');
  if (!def.seat || auth.kind !== 'user' || auth.permissions.has(def.permission as Permission)) return { seat: null, branchCodes: null };
  const ws = await openWorkspace(trx, auth), holding: ServerSeat[] = [];
  for (const s of ws.seats) if (await seatHas(ws, s, def.permission)) holding.push(s);
  if (!holding.length) throw workspaceError('forbidden', ws.seats.some((s) => s.selectable) ? R.NOT_ALLOWED : R.NO_SEAT, 'Bạn không có ghế nào làm được việc này');
  return { seat: null, branchCodes: holding.some((s) => s.selectable && !s.branchCodes) ? null : [...new Set(holding.flatMap((s) => s.branchCodes ?? []))] };
}

/**
 * The filter for a module's own list, search, file export or assistant answer: put it in the query before totals, sorting and limits.
 * With a seat on the call it covers that seat; without one, every live seat of the person (a row reached twice still counts once).
 * `empty` means the person may see nothing here. When the scope cannot be computed it throws `NOT_READY` instead of answering with an empty list.
 * @bizcity-role GRD DAT
 */
export async function workspaceWhere(ctx: Pick<ActionContext, 'seat' | 'data' | 'legacyAuth'>, permission: Permission, columns: PlaceColumns | readonly PlaceColumns[], purpose: AuthzPurpose = 'operate'): Promise<{ empty: boolean; where: RawBuilder<boolean> }> {
  // An API key has no seats: its right covers the whole tenant or nothing, as everywhere else in the core.
  if (ctx.legacyAuth.kind !== 'user') { if (!ctx.legacyAuth.permissions.has(permission)) throw workspaceError('forbidden', R.NOT_ALLOWED, `Khoá này không có quyền ${permission}`); return { empty: false, where: sql<boolean>`true` }; }
  const ws = ctx.seat?.workspace ?? await openWorkspace(ctx.data.tx, ctx.legacyAuth);
  const seats = ctx.seat ? [requireSeatOf(ws)] : ws.seats, parts: RawBuilder<boolean>[] = [];
  for (const s of seats) { const scope = await seatScope(ws, s, permission, purpose); if (scope.kind !== 'empty') parts.push(seatWhere(scope, columns)); }
  checked.add(ctx.data.tx);
  return { empty: !parts.length, where: parts.length ? sql<boolean>`(${sql.join(parts, sql` OR `)})` : sql<boolean>`false` };
}
