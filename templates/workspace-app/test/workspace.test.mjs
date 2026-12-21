// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// WSF-1 (ADR-0024) — acceptance F01–F09 of the Workspace Framework over HTTP, on the packages this app has INSTALLED. Invented data. F10 (upgrade) is run by the core repository.
//   Needs `pnpm install` and TEST_DATABASE_URL. Without either, the tests are skipped and say so: a skipped test is not a pass.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

const installed = await import('@bizcity/testing').then((m) => m, () => null);
const skip = !installed ? 'the core packages are not installed in this folder (pnpm install)' : installed.testDbSkip();
const DAY = '2026-12-21';
let W, R, srv, db, A, B, pgc, n = 0;
const U = {}, S = {}, role = {};

const q = async (text, args) => (await pgc.query(text, args)).rows;
/** One HTTP request, as a browser sends it. */
const api = async (who, method, path, { seat, body, key } = {}) => {
  const res = await srv.app.inject({ method, url: `/api/v1${path}`, headers: { ...U[who]?.headers, ...(seat ? { 'x-bizcity-seat': seat } : {}), ...(method === 'POST' ? { 'idempotency-key': key ?? `ws-app-key-${String(++n).padStart(6, '0')}` } : {}) }, ...(body ? { payload: body } : {}) });
  const b = res.json(); return { status: res.statusCode, data: b.data, reason: b.error?.details?.reason ?? b.error?.code ?? null, rule: b.error?.details?.reasonCode ?? null };
};
const get = (who, path, o) => api(who, 'GET', path, o), post = (who, path, body, o) => api(who, 'POST', path, { ...o, body });
const ok = async (p) => { const r = await p; assert.ok(r.status < 300, `HTTP ${r.status} ${r.reason}`); return r.data; };
const refused = async (p, reason) => { const r = await p; assert.ok(r.status >= 400, `expected a refusal, got ${r.status}`); assert.ok([r.reason, r.rule].includes(reason), `expected ${reason}, got ${r.reason} / ${r.rule}`); };
const block = (who, seat, name) => get(who, `/workspace/blocks/${name}?seat=${encodeURIComponent(seat)}&businessDate=${DAY}`);
const orders = (who, o = {}, extra = '') => get(who, `/m/store/orders?businessDate=${DAY}${extra}`, o);
const person = async (name, tenant = A, r = 'staff') => { U[name] = await installed.signIn(W.url, tenant, { role: r, name }); return U[name].userId; };
const seat = async (name, r, type, id, o) => { const s = await K.giveSeat(W.url, A, U[name].userId, role[r], { type, ...(id ? { id } : {}) }, o); S[name] = s; return s; };
const duty = async (type, place) => (await q('SELECT id::text FROM workspace_duties WHERE tenant_id = $1 AND duty_type = $2 AND place_id = $3 AND business_date = $4', [A, type, place, DAY]))[0].id;
const sync = () => ok(post('boss', '/workspace/duties/sync', { businessDate: DAY }));
let K;

before(async () => {
  if (skip) return;
  process.env.JWT_SECRET ??= 'workspace-app-test'.padEnd(48, 'x');
  W = await installed.freshDb('ws_app', { loadMigrations: async () => (await import('../modules.mjs')).migrations });
  K = await import('@bizcity/testing/workspace');
  const { modules, migrations } = await import('../modules.mjs'); await import('../wiring.mjs');
  ({ WORKSPACE_REASONS: R } = await import('@bizcity/module-sdk'));
  const { installModules } = await import('@bizcity/server');
  const rep = await installModules(modules, { by: 'test', connectionString: W.url }); assert.deepEqual(rep.errors, []);
  srv = await installed.testServer({ modules, migrations, workspace: true });
  ({ db } = await import('@bizcity/platform/db/client'));
  const { default: pg } = await import('pg'); pgc = new pg.Client({ connectionString: W.url }); await pgc.connect();
  A = await installed.addTenant(W.url, 'tenant-a'); B = await installed.addTenant(W.url, 'tenant-b');
  for (const t of [A, B]) await q(`INSERT INTO store_places (tenant_id, id, kind, parent_id, code, path) VALUES ($1, 1, 'org_unit', NULL, 'V1', 'V1'), ($1, 7, 'branch', 1, 'S7', 'V1\\S7'), ($1, 8, 'branch', NULL, 'S8', 'V2\\S8'), ($1, 70, 'warehouse', 7, 'K1', 'V1\\S7\\K1'), ($1, 71, 'warehouse', 7, 'K2', 'V1\\S7\\K2'), ($1, 80, 'warehouse', 8, 'K3', 'V2\\S8\\K3')`, [t]);
  await q(`INSERT INTO store_orders (tenant_id, business_date, branch_id, warehouse_id, customer, amount, cost, created_by) VALUES ($1, $3, 7, 70, 'An', 100, 60, 'user:900'), ($1, $3, 7, 71, 'Bình', 200, 120, 'user:900'), ($1, $3, 8, 80, 'Chi', 400, 240, 'user:900'), ($2, $3, 7, 70, 'Other tenant', 9999, 1, 'user:901')`, [A, B, DAY]);
  await q('INSERT INTO store_deliveries (tenant_id, business_date, branch_id, expected, received, cash) VALUES ($1, $2, 7, 2, 2, 300), ($1, $2, 8, 1, 1, 400)', [A, DAY]);
  await person('boss', A, 'owner'); await person('bossB', B, 'owner');
  for (const p of ['keeper', 'keeper2', 'keeper3', 'lead', 'lead2', 'region', 'dual', 'all', 'nobody', 'brief', 'small']) await person(p);
  role.keeper = await K.addSeatRole(W.url, A, 'keeper', ['store:read', 'store:order-create']);
  role.lead = await K.addSeatRole(W.url, A, 'lead', ['store:read', 'store:cost-read', 'store:sign', 'store:reopen']);
  role.region = await K.addSeatRole(W.url, A, 'region', ['store:read', 'store:sign']);
  for (const p of ['keeper', 'keeper2', 'keeper3']) await seat(p, 'keeper', 'warehouse', '70');
  for (const p of ['lead', 'lead2', 'dual']) { await seat(p, 'lead', 'branch', '7'); await seat(p, 'lead', 'branch', '7', { purpose: 'approve' }); }
  await seat('region', 'region', 'org_unit', '1'); await seat('region', 'region', 'org_unit', '1', { purpose: 'approve' });
  S.dualKeeper = await K.giveSeat(W.url, A, U.dual.userId, role.keeper, { type: 'warehouse', id: '70' });
  S.all = await seat('all', 'lead', 'tenant'); await seat('small', 'lead', 'branch', '7'); await seat('small', 'lead', 'branch', '7', { purpose: 'approve', amountMax: 50 });
  await sync();
});
after(async () => { await srv?.close(); await pgc?.end(); await db?.destroy().catch(() => {}); });

test('contract kit: everything this app registered is usable', { skip }, async () => {
  const r = await K.checkWorkspace(); assert.deepEqual(r.errors, []); assert.deepEqual([r.checked.desks, r.checked.sources, r.checked.duties], [3, 1, 3]);
});

test('F01 each seat opens its desk, a region covers only the stores under it, repeating the day creates nothing', { skip }, async () => {
  const o = await ok(get('keeper', '/workspace')); assert.deepEqual([o.current, o.desk.key, o.desk.blocks.map((b) => b.key)], [S.keeper.seat, 'store.keeper', ['queue', 'sales']]);
  assert.equal((await ok(get('lead', '/workspace'))).desk.key, 'store.lead');
  assert.equal((await ok(get('region', '/workspace'))).desk.key, 'store.region');
  assert.equal((await ok(block('region', S.region.seat, 'sales'))).figures[0].value, '300.00', 'store 8 is not under this region');
  const count = async () => (await q('SELECT count(*)::int AS n FROM entity_tasks WHERE tenant_id = $1 AND duty_id IS NOT NULL', [A]))[0].n, was = await count();
  assert.equal((await sync()).created, 0); assert.equal(await count(), was); assert.equal(was, 6, 'three warehouses, two stores, one region');
});

test('F02 never assigned, last seat revoked, unit tree unavailable and explicitly everywhere are four different answers', { skip }, async () => {
  assert.equal((await ok(get('nobody', '/workspace'))).desk.reason, R.NO_SEAT);
  const last = await seat('brief', 'keeper', 'warehouse', '70'); await ok(post('brief', '/workspace/switch', { seat: last.seat })); await K.revokeSeat(W.url, last.assignmentId);
  const o = await ok(get('brief', '/workspace')); assert.deepEqual([o.current, o.issue], [null, R.SEAT_REVOKED]); assert.notEqual((await orders('brief')).status, 200, 'losing the last seat does not open everything');
  assert.equal((await ok(orders('all'))).total, '700.00');
  await q('ALTER TABLE store_places RENAME TO store_places_down');
  try {
    const x = await ok(get('keeper', '/workspace')); assert.equal(x.desk.reason, R.SCOPE_SOURCE_UNAVAILABLE, 'not "you have no seat"');
    assert.equal(x.seats.find((s) => s.id === S.keeper.seat).reason, R.SCOPE_SOURCE_UNAVAILABLE);
    await refused(orders('keeper', { seat: S.keeper.seat }), R.SCOPE_SOURCE_UNAVAILABLE); await refused(orders('keeper'), R.SCOPE_SOURCE_UNAVAILABLE);
    assert.equal((await ok(get('keeper', '/workspace/queue'))).state, 'scope_unknown');
  } finally { await q('ALTER TABLE store_places_down RENAME TO store_places'); }
});

test('F03 K1 does not see K2 or the other tenant: totals, rows, search, file, assistant, background query, masked fields', { skip }, async () => {
  const s = S.keeper.seat, b = await ok(block('keeper', s, 'sales'));
  assert.deepEqual([b.figures.map((f) => f.value), b.rows.map((r) => [r.customer, r.cost]), b.masked], [['100.00', '1'], [['An', null]], ['rows.*.cost']]);
  for (const o of [{ seat: s }, {}]) {
    const l = await ok(orders('keeper', o)); assert.deepEqual([l.n, l.total, l.rows.map((r) => r.customer)], [1, '100.00', ['An']]);
    assert.deepEqual([(await ok(orders('keeper', o, '&q=B%C3%ACnh'))).n, (await ok(orders('keeper', o, '&q=Other'))).n], [0, 0]);
    assert.equal((await ok(get('keeper', `/m/store/orders.csv?businessDate=${DAY}`, o))).csv.split('\n').length, 2);
  }
  // The same action called by an assistant for this person, and the filter used by a job, end at the same rows.
  const { runAction } = await import('@bizcity/platform/core/actions'); const { workspaceWhere } = await import('@bizcity/module-sdk'); const { sql } = await import('kysely');
  const auth = { tenantId: A, actor: `user:${U.keeper.userId}`, actorName: 'keeper', kind: 'user', role: 'staff', roles: ['staff'], permissions: new Set(['store:read']) };
  const list = (await import('../modules/store/module.mjs')).default.actions.find((a) => a.id === 'store.order.list');
  assert.equal((await runAction(list, { businessDate: DAY }, { auth, requestId: 'mcp-1', via: 'mcp:test' })).data.total, '100.00');
  await db.transaction().execute(async (tx) => {
    await sql`SELECT set_config('app.tenant_id', ${A}, true)`.execute(tx);
    const { where } = await workspaceWhere({ seat: null, data: { tx }, legacyAuth: auth }, 'store:read', { branch: 'branch_id', warehouse: 'warehouse_id' });
    assert.equal((await sql`SELECT count(*)::int AS n FROM store_orders WHERE tenant_id = ${A} AND ${where}`.execute(tx)).rows[0].n, 1);
  });
  await refused(get('bossB', `/workspace/duties/${await duty('store.close-day', 7)}`), 'NOT_FOUND');
  assert.equal((await ok(get('bossB', '/workspace/queue'))).items.length, 0);
});

test('F04 two roles count once; wrong seat, own work, over the limit and preview are refused', { skip }, async () => {
  assert.equal((await ok(orders('dual'))).total, '300.00', 'warehouse 70 is reached twice and counted once');
  const o = await ok(get('dual', '/workspace')); assert.equal(o.desk.reason, R.SEAT_REQUIRED, 'two seats: the person chooses');
  const order = { businessDate: DAY, warehouse: '70', customer: 'Dũng', amount: '10' };
  await refused(post('dual', '/m/store/orders', order), R.SEAT_REQUIRED); await refused(post('dual', '/m/store/orders', order, { seat: S.dual.seat }), R.NOT_ALLOWED);
  await refused(post('dual', '/m/store/orders', { ...order, warehouse: '71' }, { seat: S.dualKeeper.seat }), R.OUT_OF_SCOPE);
  await refused(post('dual', '/m/store/orders', order, { seat: S.region.seat }), R.SEAT_UNKNOWN);
  const p = await ok(get('boss', `/workspace/preview?role=tenant:${role.lead}&placeType=branch`)); assert.equal(p.desk.key, 'store.lead'); await refused(post('boss', '/m/store/orders', order, { seat: p.seat }), R.PREVIEW_READ_ONLY);
  const id = await duty('store.close-day', 7), v = await ok(post('small', `/workspace/duties/${id}/check`, { seat: S.small.seat })); await refused(post('small', `/workspace/duties/${id}/sign`, { seat: S.small.seat, revision: v.run.revision }), 'AUTHZ-CONDITION'); // limit 50, total 300
  await ok(post('dual', '/m/store/orders', order, { seat: S.dualKeeper.seat })); await q('UPDATE store_deliveries SET cash = 310 WHERE tenant_id = $1 AND branch_id = 7', [A]);
  const w = await ok(post('dual', `/workspace/duties/${id}/check`, { seat: S.dual.seat })); await refused(post('dual', `/workspace/duties/${id}/sign`, { seat: S.dual.seat, revision: w.run.revision }), 'AUTHZ-SEPARATION');
});

test('F05 a seat that ends while the card is open stops reads and writes; switching is logged', { skip }, async () => {
  const s = await seat('brief', 'lead', 'branch', '8'); await ok(post('brief', '/workspace/switch', { seat: s.seat, machine: 'till-1' })); const first = await ok(block('brief', s.seat, 'sales')); assert.equal(first.figures[0].value, '400.00');
  await q("UPDATE user_role_assignments SET valid_until = now() - interval '1 second' WHERE id = $1", [s.assignmentId]);
  await refused(block('brief', s.seat, 'sales'), R.SEAT_EXPIRED); assert.equal((await ok(get('brief', '/workspace'))).issue, R.SEAT_EXPIRED);
  assert.equal((await q("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'core.workspace.switch' AND actor = $1 AND after_data -> 'input' ->> 'machine' = 'till-1'", [`user:${U.brief.userId}`]))[0].n, 1);
});

test('F06 handover accepted, declined, receiver loses the seat, holder leaves: the task is always somewhere', { skip }, async () => {
  const mine = async (who) => (await ok(get(who, '/workspace/queue'))).items.find((x) => x.step === 'count'), s = S.keeper.seat; let t = await mine('keeper');
  const go = async (who, op, more = {}) => { const r = await api(who, 'POST', `/workspace/tasks/${t.taskId}/${op}`, { body: { seat: s, version: t.version, ...more } }); if (r.status < 300) t = { ...t, version: r.data.version }; return r; };
  await ok(go('keeper', 'claim')); await refused(go('keeper2', 'claim'), R.ALREADY_CLAIMED); await refused(go('keeper', 'handover', { to: U.lead.userId, reason: 'end of shift' }), R.RECEIVER_NOT_HOLDER);
  await ok(go('keeper', 'handover', { to: U.keeper2.userId, reason: 'end of shift' })); assert.equal((await mine('keeper2')).handoverToMe, true); await ok(go('keeper2', 'answer', { accept: false })); assert.equal((await mine('keeper')).claim, 'mine');
  await ok(go('keeper', 'handover', { to: U.keeper3.userId, reason: 'end of shift' })); await K.revokeSeat(W.url, S.keeper3.assignmentId); await refused(go('keeper3', 'answer', { accept: true }), R.SEAT_REVOKED); assert.equal((await mine('keeper')).claim, 'mine');
  await ok(go('keeper', 'handover', { to: U.keeper2.userId, reason: 'end of shift' })); await ok(go('keeper2', 'answer', { accept: true })); assert.equal((await mine('keeper2')).claim, 'mine');
  await K.revokeSeat(W.url, S.keeper2.assignmentId); assert.equal((await mine('keeper')).claim, 'stale', 'nobody replaced them: the work is back for the next holder of the seat'); await ok(go('keeper', 'claim'));
});

test('F07 missing source, unknown count, pending, mismatch and ready stay apart; a stale result cannot be signed', { skip }, async () => {
  const id = await duty('store.close-day', 7), s = S.lead.seat, check = () => ok(post('lead', `/workspace/duties/${id}/check`, { seat: s })), sign = (revision, more = {}) => post('lead', `/workspace/duties/${id}/sign`, { seat: s, revision, ...more });
  const set = (expected, received, cash) => q('UPDATE store_deliveries SET expected = $2, received = $3, cash = $4 WHERE tenant_id = $1 AND branch_id = 7', [A, expected, received, cash]);
  const total = async () => Number((await q('SELECT sum(amount) AS t FROM store_orders WHERE tenant_id = $1 AND branch_id = 7', [A]))[0].t), cash = await total();
  const state = (v) => [v.source, v.check, v.state, v.signable];
  await set(3, 2, cash); let v = await check(); assert.deepEqual(state(v), ['missing', 'match', 'blocked', false]); await refused(sign(v.run.revision), R.SOURCE_INCOMPLETE);
  await set(null, 2, cash); assert.deepEqual(state(await check()), ['unknown', 'match', 'blocked', false]);
  await set(3, 3, null); assert.deepEqual(state(await check()), ['complete', 'pending', 'blocked', false]);
  await set(3, 3, cash - 60); v = await check(); assert.deepEqual(state(v), ['complete', 'mismatch', 'blocked', false]); await refused(sign(v.run.revision, { carryForward: ['CASH-DIFF'], reason: 'no idea' }), R.CHECK_MISMATCH);
  await set(3, 3, cash); v = await check(); assert.deepEqual(state(v), ['complete', 'match', 'ready', true]);
  await q("INSERT INTO store_orders (tenant_id, business_date, branch_id, warehouse_id, customer, amount, cost, created_by) VALUES ($1, $2, 7, 71, 'Late', 5, 1, 'user:900')", [A, DAY]); await refused(sign(v.run.revision), R.DATA_CHANGED);
});

test('F08 two people sign at once, a request is sent twice, data arrives late, recheck and reopen keep the evidence', { skip }, async () => {
  const id = await duty('store.close-day', 7), region = await duty('store.close-region', 1), s = S.lead.seat; await q('UPDATE store_deliveries SET expected = 3, received = 3, cash = (SELECT sum(amount) FROM store_orders WHERE tenant_id = $1 AND branch_id = 7) WHERE tenant_id = $1 AND branch_id = 7', [A]);
  let v = await ok(post('lead', `/workspace/duties/${id}/check`, { seat: s })); const sign = (who, key) => post(who, `/workspace/duties/${id}/sign`, { seat: s, revision: v.run.revision }, { key });
  const two = await Promise.all([sign('lead', 'sign-lead-000001'), sign('lead2', 'sign-lead2-00001')]); assert.deepEqual(two.map((r) => r.reason).sort(), [R.ALREADY_SIGNED, null].sort());
  const winner = two[0].status < 300 ? ['lead', 'sign-lead-000001'] : ['lead2', 'sign-lead2-00001']; await ok(sign(...winner));
  const signed = async () => (await q("SELECT count(*)::int AS n FROM workspace_decisions WHERE duty_id = $1 AND kind = 'signed'", [id]))[0].n; assert.equal(await signed(), 1, 'sent twice, signed once');
  let r = await ok(post('region', `/workspace/duties/${region}/check`, { seat: S.region.seat })); r = await ok(post('region', `/workspace/duties/${region}/sign`, { seat: S.region.seat, revision: r.run.revision })); assert.equal(r.state, 'signed');
  await q("INSERT INTO store_orders (tenant_id, business_date, branch_id, warehouse_id, customer, amount, cost, created_by) VALUES ($1, $2, 7, 70, 'Later', 1, 1, 'user:900')", [A, DAY]);
  assert.deepEqual((await ok(post('boss', '/workspace/duties/reevaluate', { businessDate: DAY }))).changed.sort(), [id, region].sort(), 'the store and the region above it');
  v = await ok(get('lead', `/workspace/duties/${id}?seat=${s}`)); assert.deepEqual([v.state, v.decisions.map((d) => d.kind)], ['needs_recheck', ['recheck', 'signed']], 'the old signature is kept');
  // A difference is signed only after someone took it, with a new due time; it then stays their work until the check no longer finds it.
  const carried = { seat: s, revision: v.run.revision, carryForward: ['SMALL-CASH-DIFF'], reason: 'order after closing' }; await refused(post('lead', `/workspace/duties/${id}/sign`, carried), R.CARRY_NOT_ACCEPTED);
  v = await ok(post('lead', `/workspace/duties/${id}/carry`, { seat: s, revision: v.run.revision, reason: 'order after closing', dueAt: new Date(Date.now() + 86_400_000).toISOString() })); assert.equal(v.carry.state, 'waiting');
  const rest = async (who) => (await ok(get(who, '/workspace/queue'))).items.find((x) => x.carry?.dutyId === id); await ok(post('lead2', `/workspace/tasks/${v.carry.taskId}/claim`, { seat: s, version: (await rest('lead2')).version }));
  const small = await ok(post('lead', `/workspace/duties/${id}/sign`, carried)); assert.equal((await rest('lead2')).claim, 'mine', 'signed, and still somebody\'s work');
  const settle = async () => post('lead2', `/workspace/tasks/${v.carry.taskId}/settle`, { seat: s, version: (await rest('lead2')).version }); await refused(settle(), R.CARRY_NOT_SETTLED); assert.deepEqual([small.state, small.decisions[0].carriedForward], ['signed', ['SMALL-CASH-DIFF']]);
  await refused(post('lead', `/workspace/duties/${id}/reopen`, { seat: s, reason: ' ' }), 'VALIDATION_ERROR'); v = await ok(post('lead', `/workspace/duties/${id}/reopen`, { seat: s, reason: 'count again' })); assert.equal(v.decisions[0].kind, 'reopened');
  await q('UPDATE store_deliveries SET cash = cash + 1 WHERE tenant_id = $1 AND branch_id = 7', [A]); await ok(settle()); assert.equal(await rest('lead2'), undefined);
  const trail = await q("SELECT DISTINCT action FROM audit_logs WHERE object_id = $1 AND result_ok AND action IN ('core.duty.sign', 'core.duty.reopen') ORDER BY 1", [id]); assert.deepEqual(trail.map((x) => x.action), ['core.duty.reopen', 'core.duty.sign']);
});

test('BA-02 a store that did not close reaches the region above it', { skip }, async () => {
  const id = await duty('store.close-day', 7), seen = async () => (await ok(get('region', '/workspace/queue'))).items.some((x) => x.dutyId === id); assert.equal(await seen(), false);
  await q("UPDATE entity_tasks SET due_date = '2026-01-01' WHERE duty_id = $1", [id]); await ok(post('boss', '/tasks/escalate', {})); assert.equal(await seen(), true);
});

test('F09 a person without a desk and a store without a person are found on a day with no data at all', { skip }, async () => {
  await q("INSERT INTO store_staff (tenant_id, code, name, user_id) VALUES ($1, 'E1', 'No account', NULL), ($1, 'E2', 'No seat', $2), ($1, 'E3', 'Fine', $3)", [A, U.nobody.userId, U.lead.userId]);
  await K.revokeSeat(W.url, S.all.assignmentId);
  const c = await ok(get('boss', '/workspace/coverage?businessDate=2027-03-01')); assert.deepEqual([c.people.total, c.people.covered, c.people.gaps.map((g) => [g.ref, g.reasons])], [3, 1, [['E1', ['NO_ACCOUNT']], ['E2', ['NO_SEAT']]]]);
  const s8 = c.duties.gaps.find((g) => g.identity.type === 'store.close-day' && g.identity.place.id === '8'); assert.ok(s8.reasons.includes('NO_HOLDER')); assert.equal((await q("SELECT count(*)::int AS n FROM workspace_duties WHERE business_date = '2027-03-01'"))[0].n, 0);
});
// [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) — last: it changes the store's cut-off
test('AC04 a store whose day is still running shows and stamps that day, whatever the date on the wall', { skip }, async () => {
  // A cut-off two minutes ahead: the store is still in yesterday. Around midnight two minutes ahead is tomorrow, and the case would prove nothing.
  const vn = new Date(Date.now() + 7 * 3_600_000), ahead = new Date(vn.getTime() + 120_000).toISOString().slice(11, 16); if (ahead < vn.toISOString().slice(11, 16)) return;
  const yesterday = new Date(vn.getTime() - 86_400_000).toISOString().slice(0, 10), today = vn.toISOString().slice(0, 10);
  await q('UPDATE store_places SET day_cutoff = $2 WHERE tenant_id = $1 AND id = 7', [A, ahead]);
  const desk = await ok(get('lead', '/workspace')); assert.deepEqual([desk.context.businessDate, desk.context.calendar], [yesterday, { state: 'place', timeZone: 'Asia/Ho_Chi_Minh', cutoff: ahead, version: null }]);
  assert.equal((await ok(get('all', '/workspace'))).context.businessDate, today, 'the tenant keeps its own day');
  const o = await ok(post('dual', '/m/store/orders', { warehouse: '70', customer: 'Em', amount: '5' }, { seat: S.dualKeeper.seat }));
  assert.equal((await q('SELECT business_date::text AS d FROM store_orders WHERE tenant_id = $1 AND id = $2', [A, o.id])).rows[0].d, yesterday);
});
