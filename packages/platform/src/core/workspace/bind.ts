// @bizcity-layer P actions
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — W1: binds an existing action to one seat (YC-L1-BL23-1)
import { WORKSPACE_REASONS as R } from '@bizcity/contracts';
import type { Db } from '../../db/client.js';
import type { AuthContext, Permission } from '../auth.js';
import { AUTHZ_PURPOSES, type AuthzPurpose, type AuthzResourceContext } from '../authz/types.js';
import { openWorkspace, requireSeatAccess, requireSeatOf, seatScope, workspaceError, type Workspace } from './seats.js';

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

/**
 * Look the named seat up among the caller's own live seats and check that THIS seat carries the action's permission. The caller's usual permission check has already run, so a seat can only take away.
 * @bizcity-role GRD
 */
export async function bindSeat(trx: Db, auth: AuthContext, seatId: string, permission: string): Promise<BoundSeat> {
  const ws = await openWorkspace(trx, auth, { seat: seatId });
  const seat = requireSeatOf(ws);
  const known = new Map<string, boolean>();
  const has = async (p: string) => {
    for (const purpose of AUTHZ_PURPOSES) { const s = await seatScope(ws, seat, p, purpose); if (s.kind === 'all' || s.kind === 'some') return true; }
    return false;
  };
  for (const p of auth.permissions) known.set(p, await has(p));
  if (permission !== 'public' && permission !== 'core:signed-in' && !known.get(permission)) throw workspaceError('forbidden', R.NOT_ALLOWED, `Ghế ${seat.roleLabel} không có quyền ${permission} — chọn ghế khác`, { seat: seat.id, permission });
  return { id: seat.id, role: seat.role, place: seat.place, branchCodes: seat.branchCodes, workspace: ws, can: (p) => known.get(p) ?? false,
    require: async (p, resource, purpose) => { await requireSeatAccess(ws, p, resource, purpose); } };
}
