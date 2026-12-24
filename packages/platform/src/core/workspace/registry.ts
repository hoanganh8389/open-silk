// @bizcity-layer P view
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:38 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — what a module registers: desk templates, data sources, duties, list of people
import { DeskTemplateSchema, WORKSPACE_REASONS as R, type DeskTemplate, type DeskTemplateInput, type DutyCheckInput, type DutyIdentity, type WorkspaceFigureSchema, type WorkspacePlace, type WorkspaceReason, type WorkspaceScope, type WorkspaceSourceSchema } from '@bizcity/contracts';
import type { RawBuilder } from 'kysely';
import type { z } from 'zod';
import type { Db } from '../../db/client.js';
import { definePort } from '../ports.js';
import type { PlaceColumns } from './seats.js';

/**
 * What a source or duty provider gets. `tx` is the caller's transaction (tenant isolation on); `module` runs with the module's own database role.
 * @bizcity-role CTR
 */
export interface WorkspaceProviderContext {
  tx: Db; tenantId: string; businessDate: string; now: Date;
  module<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}
/**
 * Context of a data source: also the one seat and scope the data must be limited to. Use `where` in every query, before totals and limits.
 * @bizcity-role CTR GRD
 */
export interface WorkspaceSourceContext extends WorkspaceProviderContext {
  seat: { id: string; role: string; place: WorkspacePlace }; scope: WorkspaceScope;
  where(columns: PlaceColumns | readonly PlaceColumns[]): RawBuilder<boolean>;
}
/**
 * Data of one block. Declare every source it was computed from; with none declared the block says the source state is unknown.
 * @bizcity-role CTR
 */
export interface WorkspaceSourceResult { figures?: z.input<typeof WorkspaceFigureSchema>[]; rows?: Record<string, unknown>[]; sources: z.input<typeof WorkspaceSourceSchema>[]; refs?: string[] }
/**
 * A registered data source.
 * @bizcity-role CTR
 */
export interface WorkspaceSourceDef { key: string; load(ctx: WorkspaceSourceContext): Promise<WorkspaceSourceResult> }

/**
 * A registered duty type.
 * @bizcity-role CTR EVT
 */
export interface DutyDef {
  /** `<module>.<name>`; never changes after release. */
  type: string;
  /** Raise when the rules of the check change; stored with every run. */
  ruleVersion: number;
  titleKey: string;
  /** Who does it: system role key, or the code of a tenant role. It names the seat; it grants nothing. */
  seatRole: string;
  // [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024)
  /**
   * Who hears about it when it is overdue: a role key, or the code of a tenant role, looked for from the place upwards by `core.task.escalate`. The remainder of a carried signature
   * uses it too. Without it an overdue duty stays where it is, and coverage reports `NO_ESCALATION`.
   */
  escalateRole?: string;
  /** Right to see and check. */
  permission: string;
  /** Right to sign, decided with purpose `approve`, amount limit and separation of duty. */
  signPermission: string;
  /** Right to reopen after signing. Without it nobody can. */
  reopenPermission?: string;
  /** Duties due that day, from the organisation (stores, warehouses), not from documents. `null` = cannot be told now: reported as not measured. */
  expected(ctx: WorkspaceProviderContext): Promise<readonly { place: WorkspacePlace; window?: string; object?: string; step?: string; dueAt?: string; off?: string }[] | null>;
  // [2026-12-22 08:04 PM Johnny Chu - Chu Hoàng Anh] BA-C6 (ADR-0024)
  /* `off`: this place does not have to close that day, and why (closed for a holiday, not open yet). No duty is created; the day count lists it apart, with the reason. */
  /** Compare the real records. Runs on the server for every check, and again inside the signing transaction. */
  check(ctx: WorkspaceProviderContext, duty: DutyIdentity & { id: string }): Promise<DutyCheckInput>;
  /** Codes of differences that may be carried forward when signing, each named by the signer with a reason, after someone has taken the remainder (`core.duty.carry`). `check` must stop reporting the code once it is resolved: that is what closes the remainder. Default: none. */
  carryForward?: readonly string[];
}

/**
 * People who should have a desk, from the app's own staff list.
 * @bizcity-role CTR INT
 */
export interface WorkspaceRoster { people(): Promise<readonly { ref: string; name: string; userId: string | null }[] | null> }
/**
 * Port `workspace-roster`: the app's list of people for the coverage report. Not provided, or `null` = the report says "not measured".
 * @bizcity-role CTR INT
 */
export const WORKSPACE_ROSTER = definePort<WorkspaceRoster>('workspace-roster');

const desks = new Map<string, DeskTemplate>();
const sources = new Map<string, WorkspaceSourceDef>();
const duties = new Map<string, DutyDef>();
const KEY = /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/;
const text = (x: unknown): string => JSON.stringify(x, (_k, v) => (typeof v === 'function' ? String(v) : v));
function put<T>(map: Map<string, T>, what: string, key: string, def: T): void {
  if (!KEY.test(key)) throw new Error(`${what} "${key}": key is <module>.<name>, lower case`);
  const cur = map.get(key);
  if (cur && text(cur) !== text(def)) throw new Error(`${what} "${key}" is already registered with other content`);
  map.set(key, def);
}

/**
 * Register a desk template. A declaration only: it never grants a permission. The same content again is harmless; other content under the same key is an error.
 * @bizcity-role RNT UIX
 */
export function defineDesk(def: DeskTemplateInput): DeskTemplate {
  const got = DeskTemplateSchema.safeParse(def);
  if (!got.success) throw new Error(`defineDesk ${def?.key}: ${got.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  put(desks, 'desk', got.data.key, got.data);
  return got.data;
}
/**
 * Register a data source for desk blocks.
 * @bizcity-role RNT
 */
export function defineWorkspaceSource(def: WorkspaceSourceDef): WorkspaceSourceDef { put(sources, 'workspace source', def.key, def); return def; }
/**
 * Register a duty type: who does it, which duties exist on a day, how it is checked and who may sign.
 * @bizcity-role RNT EVT
 */
export function defineDuty(def: DutyDef): DutyDef {
  if (!Number.isInteger(def.ruleVersion) || def.ruleVersion < 1) throw new Error(`duty "${def.type}": ruleVersion is an integer from 1`);
  // [2026-12-24 10:40 PM Johnny Chu - Chu Hoàng Anh] L1-C23 — khuôn tên và khoá chữ kiểm NGAY lúc khai: trước đây sai khuôn chỉ lộ lúc core.duty.check trả output (500 "Lỗi hệ thống")
  if (!DeskTemplateSchema.shape.key.safeParse(def.type).success) throw new Error(`duty "${def.type}": type is <module>.<name> (lowercase, digits, hyphen)`);
  if (!DeskTemplateSchema.shape.titleKey.safeParse(def.titleKey).success) throw new Error(`duty "${def.type}": titleKey "${def.titleKey}" is <module>:<key> (defineMessages; after the colon lowercase, digits, underscore)`);
  put(duties, 'duty', def.type, def);
  return def;
}
/**
 * Everything registered, for the contract test kit and diagnostics.
 * @bizcity-role RNT
 */
export const workspaceRegistry = (): { desks: DeskTemplate[]; sources: WorkspaceSourceDef[]; duties: DutyDef[] } => ({ desks: [...desks.values()], sources: [...sources.values()], duties: [...duties.values()] });
/**
 * Find a registered data source.
 * @bizcity-role RNT
 */
export const findWorkspaceSource = (key: string): WorkspaceSourceDef | undefined => sources.get(key);
/**
 * Find a registered duty type.
 * @bizcity-role RNT
 */
export const findDuty = (type: string): DutyDef | undefined => duties.get(type);
/**
 * Clear the registry; for tests.
 * @bizcity-role FND
 */
export function resetWorkspaceRegistry(): void { desks.clear(); sources.clear(); duties.clear(); }

/**
 * The desk for a role at a kind of place, or the reason there is none. Modules switched off for the tenant do not count.
 * @bizcity-role RNT UIX
 */
export function resolveDesk(seat: { role: string; roleCode: string; placeType: WorkspacePlace['type'] }, off: ReadonlySet<string> = new Set()): { desk: DeskTemplate; reason: null; candidates: string[] } | { desk: null; reason: WorkspaceReason; candidates: string[] } {
  const fit = [...desks.values()].filter((d) => !off.has(d.key.split('.')[0]!) && d.places.includes(seat.placeType) && (d.roles.includes(seat.role) || d.roles.includes(seat.roleCode))).sort((a, b) => b.priority - a.priority);
  if (!fit.length) return { desk: null, reason: R.DESK_MISSING, candidates: [] };
  const top = fit.filter((d) => d.priority === fit[0]!.priority);
  return top.length > 1 ? { desk: null, reason: R.DESK_AMBIGUOUS, candidates: top.map((d) => d.key).sort() } : { desk: top[0]!, reason: null, candidates: [top[0]!.key] };
}

// [2026-12-21 09:15 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — the contract test kit reads the contract through the platform, so @bizcity/testing gains no dependency
export { closingState, DeskTemplateSchema, DutyCheckSchema, dutyKey, overallSourceState, WORKSPACE_FIXTURES, WorkspaceBlockResultSchema, WorkspaceScopeSchema, WorkspaceSeatSchema } from '@bizcity/contracts';
