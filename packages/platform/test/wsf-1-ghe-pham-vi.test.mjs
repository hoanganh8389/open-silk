// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// WSF-1 (ADR-0024) — W1 seats and W2 scope on a real database. The first three cases reproduce gaps measured on 3df2524f before the change.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip, ma } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_wsf1');
const S = await import('../dist/core/workspace/seats.js');
const { db } = await import('../dist/db/client.js');
const { sql } = await import('kysely');
const { z } = await import('zod');
const A = await import('../dist/core/actions.js');
const { maskFields } = await import('../dist/core/field-mask.js');
const { allowedScope } = await import('../dist/core/authz/scope.js');
const R = (await import('@bizcity/contracts').catch(() => import('../../contracts/dist/index.js'))).WORKSPACE_REASONS;

let keeper, lead, viewer, ban;
const open = (id, seat, opts = {}) => S.openWorkspace(db, W.auth(id, opts.tenant ?? W.t1, opts.role ?? 'staff'), { seat, ...opts });
before(async () => {
  if (!W.url) return;
  await W.c.query(`CREATE TABLE wst_sales (id bigint, tenant_id bigint, branch_id bigint, warehouse_id bigint, to_warehouse_id bigint, amount numeric, cost numeric);
    INSERT INTO wst_sales VALUES (1, ${W.t1}, 7, 70, NULL, 100, 60), (2, ${W.t1}, 7, 71, NULL, 200, 120), (3, ${W.t1}, 8, 80, NULL, 400, 240), (4, ${W.t1}, 7, 70, 80, 5, 3), (5, ${W.t2}, 7, 70, NULL, 1000, 1)`);
  keeper = await W.role('keeper', ['wst:read']); lead = await W.role('lead', ['wst:read', 'wst:cost', 'wst:sign']); viewer = await W.role('viewer', ['wst:read']);
  ban = await W.role('ban', ['!wst:read'], 'restriction');
  for (let i = 1; i <= 12; i++) await W.user(i, i === 1 ? 'owner' : 'staff');
  await W.user(50, 'staff', W.t2);
});
after(async () => { await W.c?.end(); await db.destroy(); });
const sum = async (scope, cols = { branch: 'branch_id', warehouse: 'warehouse_id' }, t = W.t1) => Number((await sql`SELECT coalesce(sum(amount), 0) AS s FROM wst_sales WHERE tenant_id = ${t} AND ${S.seatWhere(scope, cols)}`.execute(db)).rows[0].s);

test('F02 no assignment, last one revoked, tree unavailable and explicit all give four different answers', { skip }, async () => {
  const none = await open(2); // primary role only: nobody said where
  assert.equal(none.current, null); assert.deepEqual(none.seats.map((s) => [s.id, s.selectable, s.reason]), [['staff@tenant', false, R.SEAT_SCOPE_UNSET]]);
  assert.deepEqual(await S.seatScope(none, null, 'wst:read'), { kind: 'empty', reason: R.NO_SEAT });

  const id = await W.give(3, keeper, 'warehouse', 70); const seat = `tenant:${keeper}@warehouse:70`;
  assert.equal((await open(3, seat)).current.id, seat); assert.equal((await open(3, id)).current.id, seat, 'an assignment id is accepted too');
  await W.revoke(id);
  const gone = await open(3, seat);
  assert.equal(gone.current, null); assert.equal(gone.issue, R.SEAT_REVOKED); assert.equal((await S.seatScope(gone, null, 'wst:read')).kind, 'empty');

  await W.give(4, keeper, 'org_unit', 1, { purpose: 'report' }); const region = `tenant:${keeper}@org_unit:1`;
  W.tree.on = false;
  try {
    const ws = await open(4, region); const scope = await S.seatScope(ws, ws.current, 'wst:read');
    assert.deepEqual(scope, { kind: 'unknown', reason: R.SCOPE_SOURCE_UNAVAILABLE });
    assert.throws(() => S.seatWhere(scope, { branch: 'branch_id' }), (e) => e.code === 'NOT_READY');
    assert.equal(await W.reason((async () => S.requireSeatOf(ws))()), R.SCOPE_SOURCE_UNAVAILABLE);
  } finally { W.tree.on = true; }
  // A deny on a region whose place cannot be read must refuse, not disappear.
  await W.give(11, viewer, 'tenant', null, { purpose: 'report' }); await W.give(11, ban, 'org_unit', 1, { purpose: 'report' });
  const wide = `tenant:${viewer}@tenant`, where = { branchId: '7' }; W.tree.on = false;
  try { const ws = await open(11, wide); assert.equal((await S.authorizeSeat(ws, ws.current, 'wst:read', where, 'report')).reason, R.SCOPE_SOURCE_UNAVAILABLE); assert.equal((await S.seatScope(ws, ws.current, 'wst:read')).kind, 'unknown'); } finally { W.tree.on = true; }
  const ok11 = await open(11, wide); assert.equal((await S.authorizeSeat(ok11, ok11.current, 'wst:read', where, 'report')).reasonCode, 'AUTHZ-DENIED-BY-RULE'); assert.equal((await S.authorizeSeat(ok11, ok11.current, 'wst:read', { branchId: '8' }, 'report')).allowed, true);
  const back = await open(4, region); assert.deepEqual((await S.seatScope(back, back.current, 'wst:read')).branchIds, ['7']);

  const owner = await open(1, 'owner@tenant', { role: 'owner' });
  assert.deepEqual(await S.seatScope(owner, owner.current, 'wst:read'), { kind: 'all', except: { branchIds: [], warehouseIds: [], orgPaths: [] } });
});

test('losing the last assignment never widens, even when the app lets primary roles work tenant-wide', { skip }, async () => {
  S.definePrimarySeatPolicy((_role, f) => (f.scopedAssignments ? 'none' : 'tenant'));
  try { assert.equal((await open(2)).seats[0].selectable, true); assert.equal((await open(3)).seats[0].selectable, false, 'user 3 had a scoped assignment once'); }
  finally { S.definePrimarySeatPolicy(null); }
});

test('F01 a region covers only its own stores', { skip }, async () => {
  const ws = await open(4, `tenant:${keeper}@org_unit:1`); const scope = await S.seatScope(ws, ws.current, 'wst:read');
  assert.equal(await sum(scope), 305); // rows 1, 2, 4 of store 7
  assert.equal((await S.authorizeSeat(ws, ws.current, 'wst:read', await S.locatePlace(db, W.t1, { type: 'warehouse', id: '71' }), 'report')).allowed, true);
  assert.equal((await S.authorizeSeat(ws, ws.current, 'wst:read', await S.locatePlace(db, W.t1, { type: 'warehouse', id: '80' }), 'report')).reason, R.OUT_OF_SCOPE);
});

test('F03 warehouse 70 sees nothing of warehouse 71, of the other store or tenant: total, rows, in-memory hits, masked field', { skip }, async () => {
  await W.give(5, keeper, 'warehouse', 70, { purpose: 'report' });
  const ws = await open(5, `tenant:${keeper}@warehouse:70`); const scope = await S.seatScope(ws, ws.current, 'wst:read');
  assert.equal(await sum(scope), 105); assert.equal(await sum(scope, { branch: 'branch_id' }), 0, 'a table without a warehouse column must not leak the whole store');
  assert.equal(S.seatSees(scope, { branchId: '7', warehouseId: '71' }), false); assert.equal(S.seatSees(scope, { branchId: '7', warehouseId: '70' }), true);
  assert.equal(S.narrowScope(scope, { warehouseIds: ['71', '70'] }).warehouseIds.join(), '70'); assert.equal(S.narrowScope(scope, { warehouseIds: ['80'] }).kind, 'empty');
  const row = { amount: '100', cost: '60' };
  assert.deepEqual(maskFields(row, { cost: 'wst:cost' }, await S.seatViewer(ws, ws.current, ['wst:cost'])), { value: { amount: '100', cost: null }, masked: ['cost'] });
  const other = await open(50, undefined, { tenant: W.t2 }); assert.equal(other.seats.length, 1); assert.notEqual(S.contextOf(other).contextId, S.contextOf(ws).contextId);
});

test('F03 a transfer is visible from either side, and hidden when one side is denied', { skip }, async () => {
  await W.give(6, viewer, 'warehouse', 80, { purpose: 'report' });
  const ws = await open(6, `tenant:${viewer}@warehouse:80`); const cols = [{ branch: 'branch_id', warehouse: 'warehouse_id' }, { warehouse: 'to_warehouse_id' }];
  assert.equal(await sum(await S.seatScope(ws, ws.current, 'wst:read'), cols), 405);
  await W.give(6, ban, 'warehouse', 70, { purpose: 'report' });
  const w2 = await open(6, `tenant:${viewer}@warehouse:80`); assert.equal(await sum(await S.seatScope(w2, w2.current, 'wst:read'), cols), 400);
});

test('reproduced: a deny at one store used to empty the other store too; now only that store is removed', { skip }, async () => {
  await W.give(7, viewer, 'org_unit', 1, { purpose: 'report' }); await W.give(7, viewer, 'branch', 8, { purpose: 'report' }); await W.give(7, ban, 'branch', 8, { purpose: 'report' });
  assert.deepEqual((await allowedScope(W.auth(7), 'wst:read')).branchIds, [], 'the older helper still answers this way');
  const a = await open(7, `tenant:${viewer}@org_unit:1`); assert.deepEqual((await S.seatScope(a, a.current, 'wst:read')).branchIds, ['7']);
  const b = await open(7, `tenant:${viewer}@branch:8`); assert.equal((await S.seatScope(b, b.current, 'wst:read')).kind, 'empty');
  assert.equal(b.seats.some((s) => s.id.startsWith(`tenant:${ban}`)), false, 'a restriction is not a seat');
});

test('F04 a write uses one seat only: no borrowing, limit and separation of duty per seat', { skip }, async () => {
  await W.give(8, keeper, 'branch', 8); await W.give(8, lead, 'branch', 7, { purpose: 'approve', max: 500 });
  const at7 = { branchId: '7', amount: 100, createdBy: 'user:2' }, k = await open(8, `tenant:${keeper}@branch:8`), l = await open(8, `tenant:${lead}@branch:7`);
  assert.equal(await W.reason(S.requireSeatAccess(k, 'wst:sign', at7, 'approve')), R.OUT_OF_SCOPE);
  assert.equal(await W.reason(S.requireSeatAccess(k, 'wst:sign', { ...at7, branchId: '8' }, 'approve')), R.NOT_ALLOWED);
  assert.equal(await W.reason(S.requireSeatAccess(l, 'wst:sign', at7, 'approve')), 'OK');
  const over = await S.authorizeSeat(l, l.current, 'wst:sign', { ...at7, amount: 501 }, 'approve'); assert.deepEqual([over.allowed, over.failed.condition], [false, 'amount_max']);
  assert.equal((await S.authorizeSeat(l, l.current, 'wst:sign', { ...at7, createdBy: 'user:8' }, 'approve')).reasonCode, 'AUTHZ-SEPARATION');
  assert.equal((await S.authorizeSeat(l, l.current, 'wst:sign', { amount: 1, createdBy: 'user:2' }, 'approve')).reason, R.OUT_OF_SCOPE, 'a record without a place is refused');
  assert.equal(await W.reason((async () => S.requireSeatOf(await open(8)))()), R.SEAT_REQUIRED);
  assert.equal(await W.reason((async () => S.requireSeatOf(await open(8, 'preview:lead@branch')))()), R.PREVIEW_READ_ONLY);
  assert.equal(await W.reason((async () => S.requireSeatOf(await open(8, `tenant:${lead}@tenant`)))()), R.SEAT_UNKNOWN, 'a seat id made up by the client is not a grant');
  assert.equal(await ma(S.openWorkspace(db, { ...W.auth(8), kind: 'apikey', actor: 'apikey:1' })), 'FORBIDDEN');
});

test('F05 expiry and switching change the context id and the cache key', { skip }, async () => {
  await W.give(9, keeper, 'warehouse', 70, { from: '2026-01-01T00:00:00Z', until: '2099-01-01T00:00:00Z', purpose: 'report' }); await W.give(9, keeper, 'warehouse', 71, { purpose: 'report' });
  const s70 = `tenant:${keeper}@warehouse:70`, a = await open(9, s70), b = await open(9, `tenant:${keeper}@warehouse:71`);
  assert.equal(S.contextOf(a).seatEndsAt, '2099-01-01T00:00:00.000Z'); assert.equal(S.contextOf(a).contextId, S.contextOf(await open(9, s70)).contextId);
  const key = async (w) => S.workspaceCacheKey(w, await S.seatScope(w, w.current, 'wst:read'), { q: 1 }); assert.notEqual(await key(a), await key(b));
  const late = await open(9, s70, { now: new Date('2099-01-02T00:00:00Z') }); assert.equal(late.current, null); assert.equal(late.issue, R.SEAT_EXPIRED);
  assert.notEqual(S.contextOf(late).contextId, S.contextOf(a).contextId);
});

test('existing write actions: the named seat narrows, is part of the request identity and is written to the evidence', { skip }, async () => {
  const act = A.defineAction({ id: 'wst.note.add', title: 'Note', permission: 'wst:sign', effect: 'write', idempotency: 'required', sideEffects: ['documents'], input: z.object({ b: z.string() }), output: z.object({ seat: z.string().nullable(), branches: z.array(z.string()).nullable() }), expose: {},
    async handler(ctx, { b }) { await ctx.authz.require('wst:sign', { branchId: b, createdBy: 'user:2', amount: 1 }, 'approve'); return { seat: ctx.seat?.id ?? null, branches: ctx.branchScope ? [...ctx.branchScope] : null }; } });
  await W.give(10, lead, 'branch', 7, { purpose: 'approve' }); await W.give(10, keeper, 'branch', 8);
  await W.c.query("INSERT INTO user_role_assignments (tenant_id,user_id,tenant_role_id,scope_type,purpose,reason,granted_by) VALUES ($1,10,$2,'tenant','approve','workspace test','user:1')", [W.t1, lead]);
  const auth = W.auth(10, W.t1, 'staff', ['wst:sign', 'wst:read']); let n = 0; const go = (b, seat, key = `wst-note-${++n}-key`) => A.runAction(act, { b }, { auth, requestId: 'r', idempotencyKey: key, ...(seat ? { seat } : {}) });
  assert.deepEqual((await go('8')).data, { seat: null, branches: null }, 'without a seat nothing changes');
  const s7 = `tenant:${lead}@branch:7`; assert.deepEqual((await go('7', s7, 'same-key-123')).data, { seat: s7, branches: ['S7'] });
  assert.equal(await ma(go('8', s7)), 'FORBIDDEN'); assert.equal(await W.reason(go('8', `tenant:${keeper}@branch:8`)), R.NOT_ALLOWED);
  assert.equal(await ma(go('7', `tenant:${lead}@tenant`, 'same-key-123')), 'IDEMPOTENCY_CONFLICT');
  const ev = (await W.c.query("SELECT after_data FROM audit_logs WHERE action = 'wst.note.add' AND result_ok AND idempotency_key = 'same-key-123'")).rows[0].after_data;
  assert.equal(ev.notes.seat, s7); assert.equal(ev.authz.at(-1).allowed, true);
});
