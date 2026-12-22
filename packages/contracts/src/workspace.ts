// @bizcity-layer P contracts
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:24 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — opensilk_workspace@1: seats, scope, desk frame, work queue, checks and closing, coverage. One source for server, screens and apps.
import { z } from 'zod';

/**
 * Contract id of the Workspace Framework. A breaking change gets a new major (`@2`); added optional fields keep `@1`.
 * @bizcity-role CTR
 */
export const WORKSPACE_CONTRACT = 'opensilk_workspace@1';

/**
 * HTTP header carrying the one seat a write is made with. It narrows what the caller may do; it never grants anything.
 * @bizcity-role CTR INT
 */
export const WORKSPACE_SEAT_HEADER = 'x-bizcity-seat';

/**
 * Stable reason codes. The server puts them in `error.details.reason`, or in the state of a read result. Screens translate the code, never the message.
 * @bizcity-role CTR
 */
export const WORKSPACE_REASONS = {
  NO_SEAT: 'WS-NO-SEAT',
  SEAT_REQUIRED: 'WS-SEAT-REQUIRED',
  SEAT_UNKNOWN: 'WS-SEAT-UNKNOWN',
  SEAT_EXPIRED: 'WS-SEAT-EXPIRED',
  SEAT_UPCOMING: 'WS-SEAT-UPCOMING',
  SEAT_REVOKED: 'WS-SEAT-REVOKED',
  SEAT_ROLE_INACTIVE: 'WS-SEAT-ROLE-INACTIVE',
  SEAT_SCOPE_UNSET: 'WS-SEAT-SCOPE-UNSET',
  SEAT_SCOPE_MISSING: 'WS-SEAT-SCOPE-MISSING',
  SCOPE_SOURCE_UNAVAILABLE: 'WS-SCOPE-SOURCE-UNAVAILABLE',
  PERMISSION_SOURCE_UNAVAILABLE: 'WS-PERMISSION-SOURCE-UNAVAILABLE',
  OUT_OF_SCOPE: 'WS-OUT-OF-SCOPE',
  PREVIEW_READ_ONLY: 'WS-PREVIEW-READ-ONLY',
  NOT_ALLOWED: 'WS-NOT-ALLOWED',
  DESK_MISSING: 'WS-DESK-MISSING',
  DESK_AMBIGUOUS: 'WS-DESK-AMBIGUOUS',
  BLOCK_UNKNOWN: 'WS-BLOCK-UNKNOWN',
  SOURCE_NOT_REGISTERED: 'WS-SOURCE-NOT-REGISTERED',
  SOURCE_FAILED: 'WS-SOURCE-FAILED',
  SOURCE_INCOMPLETE: 'WS-SOURCE-INCOMPLETE',
  CHECK_NOT_RUN: 'WS-CHECK-NOT-RUN',
  CHECK_PENDING: 'WS-CHECK-PENDING',
  CHECK_MISMATCH: 'WS-CHECK-MISMATCH',
  DATA_CHANGED: 'WS-DATA-CHANGED',
  VERSION_CHANGED: 'WS-VERSION-CHANGED',
  ALREADY_SIGNED: 'WS-ALREADY-SIGNED',
  NOT_SIGNED: 'WS-NOT-SIGNED',
  ALREADY_CLAIMED: 'WS-ALREADY-CLAIMED',
  NOT_HOLDER: 'WS-NOT-HOLDER',
  RECEIVER_NOT_HOLDER: 'WS-RECEIVER-NOT-HOLDER',
  HANDOVER_NOT_OPEN: 'WS-HANDOVER-NOT-OPEN',
  REASON_REQUIRED: 'WS-REASON-REQUIRED',
  // [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024) — a remainder needs someone who took it, and closes when the check no longer finds it
  CARRY_NOT_ACCEPTED: 'WS-CARRY-NOT-ACCEPTED',
  CARRY_NOT_SETTLED: 'WS-CARRY-NOT-SETTLED',
  // [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) — the app's calendar did not say which business day it is there
  CALENDAR_UNAVAILABLE: 'WS-CALENDAR-UNAVAILABLE',
  // [2026-12-22 01:21 PM Johnny Chu - Chu Hoàng Anh] BA-C5 (ADR-0024) — the staff list links this account to more than one person
  PERSON_AMBIGUOUS: 'WS-PERSON-AMBIGUOUS',
} as const;
/**
 * One of the `WORKSPACE_REASONS` codes.
 * @bizcity-role CTR
 */
export type WorkspaceReason = (typeof WORKSPACE_REASONS)[keyof typeof WORKSPACE_REASONS];
const Reason = z.enum(Object.values(WORKSPACE_REASONS) as [WorkspaceReason, ...WorkspaceReason[]]);

const Id = z.string().regex(/^\d{1,18}$/);
const Instant = z.string().datetime({ offset: true });
const Day = z.string().date();

/**
 * Where a seat or duty sits: whole tenant, one branch, one warehouse, or one org unit with everything below it.
 * @bizcity-role CTR
 */
export const WorkspacePlaceSchema = z.object({ type: z.enum(['tenant', 'branch', 'warehouse', 'org_unit']), id: Id.optional() })
  .refine((p) => (p.type === 'tenant') === (p.id === undefined), 'tenant has no id; every other place needs one');
/**
 * Place of a seat or duty.
 * @bizcity-role CTR
 */
export type WorkspacePlace = z.infer<typeof WorkspacePlaceSchema>;

/**
 * One seat = one role at one place. `id` is `<role>@<type>[:<id>]` and survives renewing the assignment. `selectable` false always comes with a `reason`.
 * @bizcity-role CTR
 */
export const WorkspaceSeatSchema = z.object({
  id: z.string().min(1).max(120), role: z.string(), roleLabel: z.string(), place: WorkspacePlaceSchema, placeCode: z.string().nullable(),
  purposes: z.array(z.enum(['operate', 'approve', 'report', 'export'])), assignmentIds: z.array(z.string()),
  status: z.enum(['active', 'upcoming', 'expired', 'role_inactive', 'scope_unset', 'unlocated']),
  selectable: z.boolean(), reason: Reason.nullable(), validFrom: Instant.nullable(), validTo: Instant.nullable(),
}).refine((s) => s.selectable === (s.reason === null), 'a seat that cannot be chosen must say why');
/**
 * A seat as listed to its holder.
 * @bizcity-role CTR
 */
export type WorkspaceSeat = z.infer<typeof WorkspaceSeatSchema>;

const Except = z.object({ branchIds: z.array(z.string()), warehouseIds: z.array(z.string()), orgPaths: z.array(z.string()) });
/**
 * What a seat may read for one permission. Four different answers that must never be merged: `all` (explicitly the whole tenant), `some`, `empty` (known: nothing)
 * and `unknown` (the answer could not be computed: show the state, never an empty list or 0). `except` holds places a deny rule removes.
 * @bizcity-role CTR GRD
 */
export const WorkspaceScopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all'), except: Except }),
  z.object({ kind: z.literal('some'), branchIds: z.array(z.string()), warehouseIds: z.array(z.string()), orgPaths: z.array(z.string()), except: Except }),
  z.object({ kind: z.literal('empty'), reason: Reason }),
  z.object({ kind: z.literal('unknown'), reason: Reason }),
]);
/**
 * Readable scope of a seat.
 * @bizcity-role CTR GRD
 */
export type WorkspaceScope = z.infer<typeof WorkspaceScopeSchema>;

// [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024)
/**
 * How the business day was worked out: `place` = the app's rule for that place, `default` = no calendar connected (Vietnam, 00:00), `unknown` = the calendar could not answer, so the date is only a label.
 * @bizcity-role CTR
 */
export const WorkspaceCalendarSchema = z.object({ state: z.enum(['place', 'default', 'unknown']), timeZone: z.string().nullable(), cutoff: z.string().nullable(), version: z.string().nullable() });
/**
 * Calendar behind a business date.
 * @bizcity-role CTR
 */
export type WorkspaceCalendarInfo = z.infer<typeof WorkspaceCalendarSchema>;

/**
 * Travels with every read. `contextId` tells whether two results belong to the same person, seat, permissions, unit tree and day; it is not an access licence.
 * @bizcity-role CTR
 */
export const WorkspaceContextSchema = z.object({
  contract: z.literal(WORKSPACE_CONTRACT), contextId: z.string(), permissionVersion: z.number().int(), treeVersion: z.string(),
  seatId: z.string().nullable(), businessDate: Day, asOf: Instant, seatEndsAt: Instant.nullable(),
  /** Absent when the caller named the day. */
  calendar: WorkspaceCalendarSchema.optional(),
});
/**
 * Context of a workspace read result.
 * @bizcity-role CTR
 */
export type WorkspaceContextInfo = z.infer<typeof WorkspaceContextSchema>;

/**
 * Kinds of desk block. `view` shows a View or screen the app already has, by key.
 * @bizcity-role CTR UIX
 */
export const WORKSPACE_BLOCK_KINDS = ['figures', 'queue', 'closing', 'alerts', 'shortcuts', 'view'] as const;
const Key = z.string().regex(/^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/, 'key is <module>.<name>');
const TextKey = z.string().regex(/^[a-z][a-z0-9-]*:[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/, 'text key is <module>:<key> (defineMessages)');
const PermissionKey = z.string().regex(/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/);

/**
 * Block of a desk template: declaration only. The template never grants a permission; the server checks `permission` again for every load.
 * @bizcity-role CTR UIX
 */
export const DeskBlockSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9-]*$/), kind: z.enum(WORKSPACE_BLOCK_KINDS), titleKey: TextKey, permission: PermissionKey,
  purpose: z.enum(['operate', 'approve', 'report', 'export']).default('operate'),
  /** Key of the registered data source; required for figures and alerts. */
  source: Key.optional(),
  /** Duty type shown by a `closing` block. */
  duty: Key.optional(),
  /** Screen or View key for `view`; screen keys for `shortcuts`. */
  screens: z.array(z.string()).max(20).optional(),
  /** Field path → permission needed to see it; others get `null` plus the path in `masked`. */
  mask: z.record(z.string(), PermissionKey).optional(),
  collapsible: z.boolean().default(true),
}).superRefine((b, c) => {
  if ((b.kind === 'figures' || b.kind === 'alerts') && !b.source) c.addIssue({ code: 'custom', path: ['source'], message: `${b.kind} needs a source` });
  if (b.kind === 'closing' && !b.duty) c.addIssue({ code: 'custom', path: ['duty'], message: 'closing needs a duty type' });
  if ((b.kind === 'view' || b.kind === 'shortcuts') && !b.screens?.length) c.addIssue({ code: 'custom', path: ['screens'], message: `${b.kind} needs screens` });
});
/**
 * Desk template an app registers: which role at which kind of place gets which blocks.
 * @bizcity-role CTR UIX
 */
export const DeskTemplateSchema = z.object({
  key: Key, version: z.number().int().min(1), titleKey: TextKey,
  /** Role keys: system role key, or the code of a tenant role. */
  roles: z.array(z.string().min(1)).min(1), places: z.array(z.enum(['tenant', 'branch', 'warehouse', 'org_unit'])).min(1),
  /** Higher wins when several templates fit. Equal priority is reported as ambiguous, never chosen at random. */
  priority: z.number().int().default(0), blocks: z.array(DeskBlockSchema).min(1).max(24),
}).refine((d) => new Set(d.blocks.map((b) => b.key)).size === d.blocks.length, 'block keys must be unique');
/**
 * Desk template after defaults are applied.
 * @bizcity-role CTR UIX
 */
export type DeskTemplate = z.infer<typeof DeskTemplateSchema>;
/**
 * Desk template as written by an app (fields with defaults optional).
 * @bizcity-role CTR UIX
 */
export type DeskTemplateInput = z.input<typeof DeskTemplateSchema>;

/**
 * One figure. `value` null = not known; a real zero is the string `"0"`. Amounts are decimal strings.
 * @bizcity-role CTR
 */
export const WorkspaceFigureSchema = z.object({
  key: z.string(), labelKey: TextKey, value: z.string().regex(/^-?\d+(\.\d+)?$/).nullable(), unit: z.enum(['count', 'money', 'quantity', 'percent']),
  tone: z.enum(['ok', 'info', 'warn', 'bad']).default('ok'), refs: z.array(z.string()).max(50).default([]),
});
/**
 * Figure shown on a desk.
 * @bizcity-role CTR
 */
export type WorkspaceFigure = z.infer<typeof WorkspaceFigureSchema>;

/**
 * State of a source: everything expected has arrived, something is known to be missing, or it cannot be told.
 * @bizcity-role CTR
 */
export const SourceStateSchema = z.enum(['complete', 'missing', 'unknown']);
/**
 * Declared source of a figure or check, with its own time and counts. `expected` null = nobody can say how many are due, so the source is not complete.
 * @bizcity-role CTR EVT
 */
export const WorkspaceSourceSchema = z.object({
  key: z.string(), labelKey: TextKey.optional(), state: SourceStateSchema, asOf: Instant.nullable(), version: z.string().nullable().default(null),
  expected: z.number().int().min(0).nullable(), actual: z.number().int().min(0).nullable(),
  /** `core.duty:<id>` when the source is another duty: a change there re-evaluates this one. */
  ref: z.string().nullable().default(null),
});
/**
 * Declared source with state, time and counts.
 * @bizcity-role CTR EVT
 */
export type WorkspaceSource = z.infer<typeof WorkspaceSourceSchema>;

/**
 * Result of loading one block. Data exists only in state `ok`; every other state says why, so a screen never shows 0 or an empty list for a failure.
 * @bizcity-role CTR UIX
 */
export const WorkspaceBlockResultSchema = z.object({
  context: WorkspaceContextSchema, block: z.string(), state: z.enum(['ok', 'forbidden', 'scope_empty', 'scope_unknown', 'source_missing', 'source_failed']),
  reason: Reason.nullable(), figures: z.array(WorkspaceFigureSchema), rows: z.array(z.record(z.string(), z.unknown())), sources: z.array(WorkspaceSourceSchema),
  sourceState: SourceStateSchema, masked: z.array(z.string()), refs: z.array(z.string()),
}).refine((r) => (r.state === 'ok') === (r.reason === null) && (r.state === 'ok' || (!r.figures.length && !r.rows.length)), 'only state ok carries data; other states carry a reason');
/**
 * Block result.
 * @bizcity-role CTR UIX
 */
export type WorkspaceBlockResult = z.infer<typeof WorkspaceBlockResultSchema>;

/**
 * Identity of a duty (obligation). The holder is not part of it: replacing a person never creates a second duty.
 * @bizcity-role CTR EVT
 */
export const DutyIdentitySchema = z.object({
  type: Key, place: WorkspacePlaceSchema, businessDate: Day, window: z.string().max(40).default(''), object: z.string().max(80).default(''), step: z.string().max(40).default(''),
});
/**
 * Duty identity after defaults.
 * @bizcity-role CTR EVT
 */
export type DutyIdentity = z.infer<typeof DutyIdentitySchema>;
/**
 * One string per duty identity; equal strings are the same duty. The tenant is added by storage.
 * @bizcity-role CTR EVT
 */
export const dutyKey = (d: z.input<typeof DutyIdentitySchema>): string =>
  [d.type, d.place.type, d.place.id ?? '', d.businessDate, d.window ?? '', d.object ?? '', d.step ?? ''].map(encodeURIComponent).join('|');

/**
 * What a check found: result, sources and findings. Produced by the app's code on the server; a value sent by a browser is never accepted as one.
 * @bizcity-role CTR EVT
 */
export const DutyCheckSchema = z.object({
  result: z.enum(['match', 'mismatch', 'pending']), sources: z.array(WorkspaceSourceSchema).max(200),
  findings: z.array(z.object({ code: z.string().min(1).max(60), severity: z.enum(['info', 'warn', 'block']), messageKey: TextKey.optional(), refs: z.array(z.string()).max(50).default([]), data: z.record(z.string(), z.unknown()).default({}) })).max(500).default([]),
  figures: z.array(WorkspaceFigureSchema).max(50).default([]),
  /** Document value for the approval limit of the seat. */
  amount: z.number().nullable().default(null),
  /**
   * People who made the underlying record, as `user:<id>`; separation of duty may refuse them as signers. `system` when no person made it.
   * Left empty while the sign permission asks for separation: signing is refused, because the maker is not known.
   */
  madeBy: z.array(z.string()).default([]),
});
/**
 * Check output after defaults.
 * @bizcity-role CTR EVT
 */
export type DutyCheck = z.infer<typeof DutyCheckSchema>;
/**
 * Check output as an app returns it.
 * @bizcity-role CTR EVT
 */
export type DutyCheckInput = z.input<typeof DutyCheckSchema>;

/**
 * Overall source state. No declared source is `unknown`, and a source short of its expected count is `missing` whatever it claims.
 * @bizcity-role CTR FND
 */
export function overallSourceState(sources: readonly Pick<WorkspaceSource, 'state' | 'expected' | 'actual'>[]): z.infer<typeof SourceStateSchema> {
  const one = (s: Pick<WorkspaceSource, 'state' | 'expected' | 'actual'>) => (s.expected !== null && s.actual !== null && s.actual < s.expected ? 'missing'
    : s.state === 'complete' && (s.expected === null || s.actual === null) ? 'unknown' : s.state);
  const all = sources.map(one);
  return all.includes('missing') ? 'missing' : !all.length || all.includes('unknown') ? 'unknown' : 'complete';
}

/**
 * The last decision taken on a duty, as stored.
 * @bizcity-role CTR
 */
export const DUTY_DECISIONS = ['none', 'signed', 'reopened', 'recheck'] as const;
/**
 * Closing state from its three independent axes. Pure: the server, the screens and the contract tests use this one function.
 * @bizcity-role CTR FND
 */
export function closingState(a: { source: 'complete' | 'missing' | 'unknown'; check: 'not_run' | 'pending' | 'match' | 'mismatch'; decision: (typeof DUTY_DECISIONS)[number] }):
{ state: 'open' | 'blocked' | 'ready' | 'signed' | 'needs_recheck'; signable: boolean; reasons: WorkspaceReason[] } {
  const reasons: WorkspaceReason[] = [];
  if (a.check === 'not_run') reasons.push(WORKSPACE_REASONS.CHECK_NOT_RUN);
  else {
    if (a.source !== 'complete') reasons.push(WORKSPACE_REASONS.SOURCE_INCOMPLETE);
    if (a.check === 'pending') reasons.push(WORKSPACE_REASONS.CHECK_PENDING);
    if (a.check === 'mismatch') reasons.push(WORKSPACE_REASONS.CHECK_MISMATCH);
  }
  if (a.decision === 'signed') return { state: 'signed', signable: false, reasons: [] };
  if (a.decision === 'recheck') return { state: 'needs_recheck', signable: !reasons.length, reasons };
  return { state: a.check === 'not_run' ? 'open' : reasons.length ? 'blocked' : 'ready', signable: !reasons.length, reasons };
}

/**
 * Duty as returned to a screen: identity, assignment, the three axes, the latest check run and the decision history.
 * @bizcity-role CTR
 */
export const DutyViewSchema = z.object({
  id: Id, version: z.number().int().min(1), identity: DutyIdentitySchema, titleKey: TextKey, seat: z.object({ role: z.string(), place: WorkspacePlaceSchema }).nullable(),
  claimedBy: z.object({ userId: Id, seatId: z.string(), stale: z.boolean() }).nullable(), handover: z.object({ from: Id, to: Id, reason: z.string(), at: Instant }).nullable(),
  source: SourceStateSchema, check: z.enum(['not_run', 'pending', 'match', 'mismatch']), state: z.enum(['open', 'blocked', 'ready', 'signed', 'needs_recheck']), signable: z.boolean(), reasons: z.array(Reason),
  run: z.object({ revision: z.number().int().min(1), ruleVersion: z.number().int(), asOf: Instant, knownAt: Instant, check: DutyCheckSchema }).nullable(),
  // [2026-12-22 08:40 PM Johnny Chu - Chu Hoàng Anh] BA-C7 (ADR-0024 amendment 5)
  /** `receipt`: the confirmation code of a decision a person made (sign, reopen) = its evidence receipt; check it with `core.evidence.get`. A hash in the evidence chain, not a digital signature. `null` for what the system marked (recheck). */
  decisions: z.array(z.object({ id: Id, kind: z.enum(['signed', 'reopened', 'recheck']), revision: z.number().int(), seatId: z.string().nullable(), by: z.string(), reason: z.string().nullable(), carriedForward: z.array(z.string()), at: Instant,
    receipt: z.object({ evidenceId: Id, hash: z.string(), at: Instant }).nullable() })),
  /** What the chosen seat may do now. A hint for buttons; the server decides again on every write. */
  can: z.object({ check: z.boolean(), sign: z.boolean(), reopen: z.boolean(), carry: z.boolean() }),
  /** Open remainder of this duty: which differences of which revision, given to which seat, due when, and who took it. `stale`: whoever took it no longer holds that seat. */
  carry: z.object({ taskId: Id, revision: z.number().int().min(1), codes: z.array(z.string()), reason: z.string(), dueAt: Instant, seat: z.object({ role: z.string(), place: WorkspacePlaceSchema }), state: z.enum(['waiting', 'accepted', 'stale']), acceptedBy: Id.nullable() }).nullable(),
});
/**
 * Duty as returned to a screen.
 * @bizcity-role CTR
 */
export type DutyView = z.infer<typeof DutyViewSchema>;

/**
 * One entry of the work queue. The same work reached through two seats is one item listing both seats.
 * @bizcity-role CTR
 */
export const QueueItemSchema = z.object({
  key: z.string(), taskId: Id, ref: z.string(), title: z.string(), titleKey: TextKey.nullable(), dutyId: Id.nullable(), dutyType: z.string().nullable(), step: z.string(),
  seats: z.array(z.string()), due: Day.nullable(), dueAt: Instant.nullable(), overdue: z.boolean(),
  claim: z.enum(['none', 'mine', 'other', 'stale']), handoverToMe: z.boolean(), version: z.number().int(),
  /** Set when the work is the remainder of a duty signed with a carry-forward. */
  carry: z.object({ dutyId: Id, codes: z.array(z.string()), reason: z.string() }).nullable(),
});
/**
 * One entry of the work queue.
 * @bizcity-role CTR
 */
export type QueueItem = z.infer<typeof QueueItemSchema>;

// [2026-12-22 08:04 PM Johnny Chu - Chu Hoàng Anh] BA-C6 (ADR-0024) — one day over the places that should close it; the rules of `day` in the bizcity_accountability@1 standard
/**
 * State of one expected place in a day count. `clean` signed without a remainder, `carried` signed with one somebody took, `blocked` not checked or not matching, `waiting` ready to sign,
 * `recheck` data changed after the signature, `unknown` expected but never created.
 * @bizcity-role CTR
 */
export const DAY_POINT_STATES = ['clean', 'carried', 'blocked', 'waiting', 'recheck', 'unknown'] as const;
const DayPoint = z.enum(DAY_POINT_STATES);
/**
 * A day counted for one duty type, over the places the seat can see. `measured: false` (no trustworthy schedule, scope unknown) comes with `why` and no numbers: never shown as 0.
 * @bizcity-role CTR
 */
export const DayCountSchema = z.object({
  context: WorkspaceContextSchema, type: z.string(), businessDate: Day, measured: z.boolean(), why: z.string().nullable(), green: z.boolean(),
  expected: z.number().int().nullable(), counts: z.record(DayPoint, z.number().int()).nullable(), followUp: z.number().int().nullable(), notEffective: z.number().int().nullable(),
  excluded: z.array(z.object({ key: z.string(), place: WorkspacePlaceSchema, reason: z.string() })),
  points: z.array(z.object({ key: z.string(), place: WorkspacePlaceSchema, state: DayPoint, dutyId: Id.nullable() })),
  missing: z.array(z.string()), unexpected: z.array(z.string()),
});
/**
 * Count of one business day.
 * @bizcity-role CTR
 */
export type DayCount = z.infer<typeof DayCountSchema>;

/**
 * Coverage: who has no usable desk, and which duty has nobody. `measured: false` (list of people or duties unknown) is never shown as 0.
 * @bizcity-role CTR
 */
export const CoverageSchema = z.object({
  context: WorkspaceContextSchema,
  people: z.object({ measured: z.boolean(), total: z.number().int().nullable(), covered: z.number().int().nullable(),
    gaps: z.array(z.object({ ref: z.string(), name: z.string(), userId: Id.nullable(), reasons: z.array(z.enum(['NO_ACCOUNT', 'ACCOUNT_INACTIVE', 'NO_SEAT', 'SEAT_INACTIVE', 'DESK_MISSING', 'DESK_AMBIGUOUS', 'MISSING_PERMISSION', 'PERSON_AMBIGUOUS'])) })) }),
  duties: z.object({ measured: z.boolean(), unknownTypes: z.array(z.string()), total: z.number().int().nullable(), covered: z.number().int().nullable(),
    gaps: z.array(z.object({ key: z.string(), identity: DutyIdentitySchema, reasons: z.array(z.enum(['NO_HOLDER', 'NO_SIGNER', 'NOT_CREATED', 'CLAIM_STALE', 'NO_ESCALATION'])) })) }),
});
/**
 * Coverage report.
 * @bizcity-role CTR
 */
export type Coverage = z.infer<typeof CoverageSchema>;
