// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// WSF-1 (ADR-0024) — the seat gate of a business action (`seat: 'required' | 'optional'`): who gets in, what a handler that forgets its place costs, what a lost seat still sees. Invented data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_wsf1c');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const { workspaceWhere } = await import('../dist/core/workspace/bind.js');
const { sql } = await import('kysely');
const { z } = await import('zod');
let keeper, n = 0; const PLACE = { branch: 'branch_id', warehouse: 'warehouse_id' };

const total = async (ctx) => ({ total: (await sql`SELECT coalesce(sum(amount), 0)::text AS t FROM wst_sales WHERE tenant_id = ${ctx.tenant.id} AND ${(await workspaceWhere(ctx, 'wst:read', PLACE)).where}`.execute(ctx.data.tx)).rows[0].t });
const add = async (ctx, i) => ({ id: (await sql`INSERT INTO wst_sales (tenant_id, branch_id, warehouse_id, amount, cost) VALUES (${ctx.tenant.id}, 7, ${i.warehouse}, 1, 0) RETURNING id::text`.execute(ctx.data.tx)).rows[0].id });
const read = (id, more, handler = total) => A.defineAction({ id, title: id, permission: 'wst:read', effect: 'read', idempotency: 'natural', input: z.object({}), output: z.object({ total: z.string() }), expose: {}, handler, ...more });
const write = (id, more, handler) => A.defineAction({ id, title: id, permission: 'wst:read', effect: 'write', idempotency: 'required', sideEffects: ['documents'], input: z.object({ warehouse: z.string() }), output: z.object({ id: z.string() }), expose: {}, handler, ...more });
const plain = read('wst.gate.plain', {}, async () => ({ total: 'all' })), list = read('wst.gate.list', { seat: 'optional' }), leaky = read('wst.gate.leaky', { seat: 'optional' }, async () => ({ total: 'all' }));
const create = write('wst.gate.create', { seat: 'required' }, async (ctx, i) => { await ctx.seat.require('wst:read', { type: 'wst_sales', branchCode: 'S7', branchId: '7', warehouseId: i.warehouse }); return add(ctx, i); });
const careless = write('wst.gate.careless', { seat: 'required' }, add);

const run = (def, id, { input = {}, seat, key, perms = [], auth } = {}) => A.runAction(def, input, { auth: auth ?? W.auth(id, W.t1, 'staff', perms), requestId: `gate-${++n}`, idempotencyKey: key ?? `gate-key-${String(n).padStart(5, '0')}`, ...(seat ? { seat } : {}) }).then((r) => r.data);
const count = async () => (await W.c.query('SELECT count(*)::int AS n FROM wst_sales')).rows[0].n;
before(async () => {
  if (!W.url) return;
  await W.c.query(`CREATE TABLE wst_sales (id bigserial, tenant_id bigint, branch_id bigint, warehouse_id bigint, amount numeric, cost numeric);
    INSERT INTO wst_sales (tenant_id, branch_id, warehouse_id, amount) VALUES (${W.t1}, 7, 70, 100), (${W.t1}, 7, 71, 200), (${W.t1}, 8, 80, 400), (${W.t2}, 7, 70, 9999)`);
  keeper = await W.role('keeper', ['wst:read']); for (const i of [1, 2, 3, 4, 5]) await W.user(i, i === 1 ? 'owner' : 'staff');
  await W.give(2, keeper, 'warehouse', 70); await W.give(3, keeper, 'warehouse', 70); await W.give(3, keeper, 'warehouse', 71);
});
after(async () => { await W.c?.end(); await db.destroy(); });
const K70 = () => `tenant:${keeper}@warehouse:70`, K71 = () => `tenant:${keeper}@warehouse:71`;

test('an action that does not declare seat keeps its old answer: a right held only at a place does not open it', { skip }, async () => {
  assert.equal(await W.reason(run(plain, 2)), 'FORBIDDEN'); assert.equal((await run(plain, 2, { perms: ['wst:read'] })).total, 'all');
});
test('declared read: without a seat the union of live seats, with a seat only that one; nobody else gets in', { skip }, async () => {
  assert.equal((await run(list, 3)).total, '300'); assert.equal((await run(list, 3, { seat: K71() })).total, '200'); assert.equal((await run(list, 2)).total, '100');
  assert.equal(await W.reason(run(list, 4)), 'WS-NO-SEAT', 'the same answer as opening the desk'); assert.equal(await W.reason(run(list, 2, { seat: K71() })), 'WS-SEAT-UNKNOWN', 'a seat id sent by the client proves nothing');
});
test('unit tree down: refused as "cannot tell", not an empty list', { skip }, async () => {
  W.tree.on = false; try { assert.equal(await W.reason(run(list, 2)), 'WS-SCOPE-SOURCE-UNAVAILABLE'); } finally { W.tree.on = true; }
});
test('a handler that forgets the place fails and is rolled back', { skip }, async () => {
  await assert.rejects(run(leaky, 2)); const was = await count(); await assert.rejects(run(careless, 2, { seat: K70(), input: { warehouse: '71' } })); assert.equal(await count(), was, 'nothing written');
});
test('declared write: exactly one seat, at its own place', { skip }, async () => {
  assert.equal(await W.reason(run(create, 3, { input: { warehouse: '70' } })), 'WS-SEAT-REQUIRED'); const was = await count();
  assert.notEqual(await W.reason(run(create, 3, { seat: K70(), input: { warehouse: '71' } })), 'OK', 'the other seat of the same person does not help'); assert.equal(await count(), was);
  await run(create, 3, { seat: K70(), input: { warehouse: '70' } }); assert.equal(await count(), was + 1);
});
test('repeated request answers once; after the seat is revoked even the stored answer is refused', { skip }, async () => {
  const a = await W.give(5, keeper, 'warehouse', 70), o = { seat: K70(), input: { warehouse: '70' }, key: 'gate-same-key-1' }, first = await run(create, 5, o), was = await count();
  assert.deepEqual(await run(create, 5, o), first); assert.equal(await count(), was); await W.revoke(a); assert.match(String(await W.reason(run(create, 5, o))), /^WS-(SEAT|NO-SEAT)/); assert.equal(await count(), was);
});
test('API key: whole tenant when it holds the right, never a seat', { skip }, async () => {
  const key = (perms) => ({ ...W.auth(1, W.t1, 'staff', perms), kind: 'api_key', actor: 'apikey:1' });
  assert.equal((await run(list, 0, { auth: key(['wst:read']) })).total, String(700 + (await count()) - 4), 'one tenant only'); assert.notEqual(await W.reason(run(list, 0, { auth: key([]) })), 'OK'); assert.notEqual(await W.reason(run(create, 0, { auth: key(['wst:read']), input: { warehouse: '70' } })), 'OK');
});
