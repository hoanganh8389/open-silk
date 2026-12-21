// @bizcity-layer P contracts
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:24 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — fixtures of opensilk_workspace@1: fictional people, places and duties for contract tests on both sides
import { WORKSPACE_CONTRACT, WORKSPACE_REASONS as R, type DeskTemplateInput, type DutyCheckInput, type DutyIdentity, type WorkspaceBlockResult, type WorkspaceScope, type WorkspaceSeat } from './workspace.js';

const NO = { branchIds: [], warehouseIds: [], orgPaths: [] };
const seat = (role: string, place: WorkspaceSeat['place'], over: Partial<WorkspaceSeat> = {}): WorkspaceSeat => ({
  id: `${role}@${place.type}${place.id ? `:${place.id}` : ''}`, role, roleLabel: role, place, placeCode: place.id ? `P${place.id}` : null, purposes: ['operate'], assignmentIds: ['1'],
  status: 'active', selectable: true, reason: null, validFrom: '2026-01-01T00:00:00Z', validTo: null, ...over });
const context = { contract: WORKSPACE_CONTRACT, contextId: 'fixture', permissionVersion: 1, treeVersion: 'fixture', seatId: 'keeper@warehouse:70', businessDate: '2026-12-21', asOf: '2026-12-21T10:00:00Z', seatEndsAt: null } as const;
const block = (state: WorkspaceBlockResult['state'], reason: WorkspaceBlockResult['reason'], over: Partial<WorkspaceBlockResult> = {}): WorkspaceBlockResult =>
  ({ context, block: 'sales', state, reason, figures: [], rows: [], sources: [], sourceState: 'unknown', masked: [], refs: [], ...over });
const duty = (over: Partial<DutyIdentity> = {}): DutyIdentity => ({ type: 'sample.close-day', place: { type: 'branch', id: '7' }, businessDate: '2026-12-21', window: '', object: '', step: 'close', ...over });
const source = (state: 'complete' | 'missing' | 'unknown', expected: number | null, actual: number | null) => ({ key: 'sales', state, asOf: '2026-12-21T10:00:00Z', expected, actual });

/**
 * Fixtures of `opensilk_workspace@1`: two tenants, two roles, one person with two roles, two warehouses of one store, a missing source, an expired seat
 * and a duty nobody holds. All names and numbers are invented. Apps feed them to their screens and compare their own output with the same shapes.
 * @bizcity-role CTR
 */
export const WORKSPACE_FIXTURES = {
  contract: WORKSPACE_CONTRACT,
  tenants: [{ code: 'tenant-a', branches: ['7', '8'], warehouses: { 70: '7', 71: '7', 80: '8' } }, { code: 'tenant-b', branches: ['7'], warehouses: { 70: '7' } }],
  seats: {
    keeper: [seat('keeper', { type: 'warehouse', id: '70' })],
    lead: [seat('lead', { type: 'branch', id: '7' }, { purposes: ['operate', 'approve'] })],
    dualRole: [seat('keeper', { type: 'warehouse', id: '70' }), seat('lead', { type: 'branch', id: '7' }, { purposes: ['approve'], assignmentIds: ['2'] })],
    expired: [seat('keeper', { type: 'warehouse', id: '70' }, { status: 'expired', selectable: false, reason: R.SEAT_EXPIRED, validTo: '2026-06-01T00:00:00Z' })],
    none: [] as WorkspaceSeat[],
  },
  scopes: {
    all: { kind: 'all', except: NO }, warehouse70: { kind: 'some', branchIds: [], warehouseIds: ['70'], orgPaths: [], except: NO },
    empty: { kind: 'empty', reason: R.NO_SEAT }, unknown: { kind: 'unknown', reason: R.SCOPE_SOURCE_UNAVAILABLE },
  } satisfies Record<string, WorkspaceScope>,
  desk: { key: 'sample.keeper-desk', version: 1, titleKey: 'sample:desk.keeper', roles: ['keeper'], places: ['warehouse'],
    blocks: [
      { key: 'queue', kind: 'queue', titleKey: 'sample:block.queue', permission: 'sample:read' },
      { key: 'sales', kind: 'figures', titleKey: 'sample:block.sales', permission: 'sample:read', source: 'sample.day-sales', mask: { 'rows.*.cost': 'sample:cost-read' } },
      { key: 'closing', kind: 'closing', titleKey: 'sample:block.closing', permission: 'sample:read', duty: 'sample.close-day' },
    ] } satisfies DeskTemplateInput,
  blocks: {
    ok: block('ok', null, { sourceState: 'complete', figures: [{ key: 'total', labelKey: 'sample:figure.total', value: '0', unit: 'money', tone: 'ok', refs: [] }] }),
    forbidden: block('forbidden', R.NOT_ALLOWED), scopeUnknown: block('scope_unknown', R.SCOPE_SOURCE_UNAVAILABLE), sourceMissing: block('source_missing', R.SOURCE_NOT_REGISTERED), sourceFailed: block('source_failed', R.SOURCE_FAILED),
  },
  duties: { close: duty(), sameDutyOtherHolder: duty(), otherWarehouse: duty({ place: { type: 'warehouse', id: '71' } }), nobodyHoldsIt: duty({ place: { type: 'branch', id: '8' } }) },
  checks: {
    ready: { result: 'match', sources: [source('complete', 2, 2)] }, missingSource: { result: 'match', sources: [source('complete', 2, 1)] },
    unknownCount: { result: 'match', sources: [source('complete', null, 2)] }, noSource: { result: 'match', sources: [] },
    mismatch: { result: 'mismatch', sources: [source('complete', 2, 2)], findings: [{ code: 'SAMPLE-DIFF', severity: 'block' }] }, pending: { result: 'pending', sources: [source('complete', 2, 2)] },
  } satisfies Record<string, DutyCheckInput>,
  /** Every combination that matters of the three closing axes, with the expected answer. */
  closing: [
    { source: 'unknown', check: 'not_run', decision: 'none', state: 'open', signable: false },
    { source: 'missing', check: 'match', decision: 'none', state: 'blocked', signable: false },
    { source: 'unknown', check: 'match', decision: 'none', state: 'blocked', signable: false },
    { source: 'complete', check: 'mismatch', decision: 'none', state: 'blocked', signable: false },
    { source: 'complete', check: 'pending', decision: 'none', state: 'blocked', signable: false },
    { source: 'complete', check: 'match', decision: 'none', state: 'ready', signable: true },
    { source: 'complete', check: 'match', decision: 'signed', state: 'signed', signable: false },
    { source: 'complete', check: 'mismatch', decision: 'recheck', state: 'needs_recheck', signable: false },
    { source: 'complete', check: 'match', decision: 'recheck', state: 'needs_recheck', signable: true },
    { source: 'complete', check: 'match', decision: 'reopened', state: 'ready', signable: true },
  ],
} as const;
