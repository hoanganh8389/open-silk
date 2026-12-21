// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// WSF-1 (ADR-0024) — W3 desk, W4 work, W5 closing, W6 coverage, through the real actions on a real database. Invented data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_wsf1b');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const G = await import('../dist/core/workspace/registry.js');
const D = await import('../dist/entity/workspace-duty.js');
const X = await import('../dist/entity/workspace.js');
const C = await import('../dist/entity/collab.js');
const { providePort } = await import('../dist/core/ports.js');
const { defineMessages } = await import('../dist/core/i18n.js');
const { sql } = await import('kysely');
const R = (await import('../../contracts/dist/index.js')).WORKSPACE_REASONS;

const DAY = '2026-12-21', NOW = '2026-12-21T10:00:00Z';
let keeper, lead, chief, k70, lead7, chiefAll, n = 0;
defineMessages('wst', { vi: { 'desk.keeper': 'Bàn thủ kho', 'desk.lead': 'Bàn trưởng cửa hàng', 'b.queue': 'Việc', 'b.sales': 'Doanh số', 'b.broken': 'Nguồn hỏng', 'b.absent': 'Nguồn chưa có', 'b.close': 'Chốt', 'f.total': 'Tổng', 'd.count': 'Đếm quỹ', 'd.day': 'Chốt ngày', 'd.region': 'Chốt toàn đơn vị' } });
G.defineWorkspaceSource({ key: 'wst.sales', async load(c) {
  const { rows: [r] } = await sql`SELECT count(*)::int AS n, coalesce(sum(amount), 0)::text AS total FROM wst_sales WHERE tenant_id = ${c.tenantId} AND ${c.where({ branch: 'branch_id', warehouse: 'warehouse_id' })}`.execute(c.tx);
  const { rows } = await sql`SELECT id::text, amount::text, cost::text FROM wst_sales WHERE tenant_id = ${c.tenantId} AND ${c.where({ branch: 'branch_id', warehouse: 'warehouse_id' })} ORDER BY id`.execute(c.tx);
  return { figures: [{ key: 'total', labelKey: 'wst:f.total', value: r.total, unit: 'money' }], rows, sources: [{ key: 'sales', state: 'complete', asOf: NOW, expected: r.n, actual: r.n }] };
} });
G.defineWorkspaceSource({ key: 'wst.broken', load: async (c) => { await sql`SELECT * FROM table_that_does_not_exist`.execute(c.tx); return { sources: [] }; } });
const blocks = [{ key: 'queue', kind: 'queue', titleKey: 'wst:b.queue', permission: 'wst:read' }, { key: 'sales', kind: 'figures', titleKey: 'wst:b.sales', permission: 'wst:read', source: 'wst.sales', mask: { 'rows.*.cost': 'wst:cost' } },
  { key: 'broken', kind: 'alerts', titleKey: 'wst:b.broken', permission: 'wst:read', source: 'wst.broken' }, { key: 'absent', kind: 'figures', titleKey: 'wst:b.absent', permission: 'wst:read', source: 'nowhere.data' }, { key: 'close', kind: 'closing', titleKey: 'wst:b.close', permission: 'wst:sign', duty: 'wst.close-day', purpose: 'approve' }];
G.defineDesk({ key: 'wst.keeper', version: 2, titleKey: 'wst:desk.keeper', roles: ['keeper'], places: ['warehouse', 'org_unit'], blocks });
G.defineDesk({ key: 'wst.lead', version: 1, titleKey: 'wst:desk.lead', roles: ['lead'], places: ['branch'], blocks });
const world7 = { stores: ['7', '8'], day: true, count: { expected: 2, actual: 2 }, diff: 0, madeBy: ['user:90'], amount: 100 };
G.defineDuty({ type: 'wst.count-cash', ruleVersion: 1, titleKey: 'wst:d.count', seatRole: 'keeper', escalateRole: 'lead', permission: 'wst:read', signPermission: 'wst:sign',
  expected: async () => ['70', '80'].map((id) => ({ place: { type: 'warehouse', id }, step: 'count' })), check: async () => ({ result: 'match', sources: [{ key: 'cash', state: 'complete', asOf: NOW, expected: 1, actual: 1 }], madeBy: ['user:90'] }) });
G.defineDuty({ type: 'wst.close-day', ruleVersion: 3, titleKey: 'wst:d.day', seatRole: 'lead', escalateRole: 'chief', permission: 'wst:read', signPermission: 'wst:sign', reopenPermission: 'wst:reopen', carryForward: ['SMALL-DIFF'],
  expected: async () => (world7.day ? world7.stores.map((id) => ({ place: { type: 'branch', id }, step: 'close' })) : null),
  check: async (c, d) => { const { rows: [r] } = await sql`SELECT coalesce(sum(amount), 0)::text AS total FROM wst_sales WHERE tenant_id = ${c.tenantId} AND branch_id = ${d.place.id}`.execute(c.tx);
    return { result: world7.diff ? 'mismatch' : 'match', amount: world7.amount, madeBy: world7.madeBy, figures: [{ key: 'total', labelKey: 'wst:f.total', value: r.total, unit: 'money' }], findings: world7.diff ? [{ code: world7.diff, severity: 'block' }] : [], sources: [{ key: 'sales', state: 'complete', asOf: new Date().toISOString(), ...world7.count }] }; } });
G.defineDuty({ type: 'wst.close-all', ruleVersion: 1, titleKey: 'wst:d.region', seatRole: 'chief', escalateRole: 'owner', permission: 'wst:read', signPermission: 'wst:sign', expected: async () => [{ place: { type: 'tenant' } }],
  check: async (c) => ({ result: 'match', madeBy: ['user:90'], sources: [await D.dutyAsSource(c.tx, c.tenantId, { type: 'wst.close-day', place: { type: 'branch', id: '7' }, businessDate: c.businessDate, step: 'close' }, 'store-7')] }) });

const act = (def, input, id, { perms = [], role = 'staff', key, tenant = W.t1 } = {}) => A.runAction(def, input, { auth: W.auth(id, tenant, role, perms), requestId: `ws-${++n}`, idempotencyKey: key ?? `wsf1-key-${String(n).padStart(5, '0')}` }).then((r) => r.data);
const queue = (id) => act(X.workspaceQueueAction, {}, id).then((q) => q.items);
const dutyId = async (type, place) => String((await W.c.query('SELECT id FROM workspace_duties WHERE duty_type = $1 AND coalesce(place_id, 0) = $2 AND business_date = $3', [type, place ?? 0, DAY])).rows[0].id);
const sync = () => act(X.dutySyncAction, { businessDate: DAY }, 1, { perms: ['documents:write'], role: 'owner' });
before(async () => {
  if (!W.url) return;
  await W.c.query(`CREATE TABLE wst_sales (id bigint, tenant_id bigint, branch_id bigint, warehouse_id bigint, amount numeric, cost numeric);
    INSERT INTO wst_sales VALUES (1, ${W.t1}, 7, 70, 100, 60), (2, ${W.t1}, 7, 71, 200, 120), (3, ${W.t1}, 8, 80, 400, 240)`);
  keeper = await W.role('keeper', ['wst:read']); lead = await W.role('lead', ['wst:read', 'wst:sign', 'wst:cost', 'wst:reopen']); chief = await W.role('chief', ['wst:read', 'wst:sign']);
  for (let i = 1; i <= 20; i++) await W.user(i, i === 1 ? 'owner' : 'staff');
  k70 = `tenant:${keeper}@warehouse:70`; lead7 = `tenant:${lead}@branch:7`; chiefAll = `tenant:${chief}@tenant`;
  for (const u of [2, 3, 4]) await W.give(u, keeper, 'warehouse', 70);
  for (const u of [5, 6]) await W.give(u, lead, 'branch', 7, { purpose: 'approve' });
  await W.give(5, lead, 'branch', 7); await W.give(7, chief, 'tenant', null, { purpose: 'approve' });
  await sync();
});
after(async () => { await W.c?.end(); await db.destroy(); });

test('F01 seat opens the right desk; no data in the frame; block states stay apart', { skip }, async () => {
  const o = await act(X.workspaceOpenAction, {}, 2);
  assert.equal(o.current, k70, 'the only usable seat is chosen'); assert.equal(o.desk.key, 'wst.keeper'); assert.equal(o.desk.version, 2);
  assert.deepEqual(o.desk.blocks.map((b) => [b.key, b.state]), [['queue', 'ok'], ['sales', 'ok'], ['broken', 'ok'], ['absent', 'source_missing'], ['close', 'forbidden']]);
  assert.deepEqual(o.desk.blocks[1].masked, ['rows.*.cost']);
  const s = await act(X.workspaceBlockAction, { block: 'sales', seat: k70 }, 2);
  assert.deepEqual([s.figures[0].value, s.rows, s.masked, s.sourceState], ['100', [{ id: '1', amount: '100', cost: null }], ['rows.*.cost'], 'complete']);
  const broken = await act(X.workspaceBlockAction, { block: 'broken', seat: k70 }, 2); assert.deepEqual([broken.state, broken.reason, broken.figures], ['source_failed', R.SOURCE_FAILED, []]);
  assert.equal((await act(X.workspaceBlockAction, { block: 'close', seat: k70 }, 2)).state, 'forbidden'); assert.equal(await W.reason(act(X.workspaceBlockAction, { block: 'nope', seat: k70 }, 2)), R.BLOCK_UNKNOWN);
  assert.equal(await W.reason(act(X.workspaceBlockAction, { block: 'sales', seat: k70 }, 9)), R.SEAT_UNKNOWN, 'another person cannot use this seat id');
  assert.equal((await act(X.workspaceBlockAction, { block: 'sales', seat: lead7 }, 5)).figures[0].value, '300');
});
test('desk missing and ambiguous are named; a template never grants', { skip }, async () => {
  assert.deepEqual([(await act(X.workspaceOpenAction, {}, 7)).desk.reason, (await act(X.workspaceOpenAction, {}, 9)).desk.reason], [R.DESK_MISSING, R.NO_SEAT]);
  G.defineDesk({ key: 'wst.other', version: 1, titleKey: 'wst:desk.lead', roles: ['chief'], places: ['tenant'], blocks }); G.defineDesk({ key: 'wst.other2', version: 1, titleKey: 'wst:desk.lead', roles: ['chief'], places: ['tenant'], blocks });
  const o = await act(X.workspaceOpenAction, {}, 7); assert.deepEqual([o.desk.state, o.desk.candidates], ['ambiguous', ['wst.other', 'wst.other2']]);
  assert.throws(() => G.defineDesk({ key: 'wst.lead', version: 9, titleKey: 'wst:desk.lead', roles: ['lead'], places: ['branch'], blocks }), /already registered/);
});
test('preview: structure only, no data, and its seat is refused by a write', { skip }, async () => {
  const p = await act(X.workspacePreviewAction, { role: `tenant:${keeper}`, placeType: 'warehouse' }, 1, { perms: ['users:write'], role: 'owner' });
  assert.deepEqual(p.desk.blocks.map((b) => b.state), ['ok', 'ok', 'ok', 'source_missing', 'forbidden']); assert.deepEqual(Object.keys(p).sort(), ['desk', 'seat']); assert.doesNotMatch(JSON.stringify(p), /"(rows|value|figures)":/);
  assert.equal(await W.reason(act(X.workspaceSwitchAction, { seat: p.seat }, 1, { role: 'owner' })), R.PREVIEW_READ_ONLY);
  assert.equal(await W.reason(act(X.dutySignAction, { id: await dutyId('wst.close-day', 7), seat: p.seat, revision: 1 }, 1, { role: 'owner' })), R.PREVIEW_READ_ONLY);
  assert.equal(await W.reason(act(X.workspacePreviewAction, { role: 'owner', placeType: 'tenant' }, 2)), 'FORBIDDEN');
});
test('F05 switching is logged, remembered, and a remembered seat that ends is reported, not replaced', { skip }, async () => {
  const id = await W.give(8, keeper, 'warehouse', 71); await W.give(8, lead, 'branch', 7, { purpose: 'approve' }); const k71 = `tenant:${keeper}@warehouse:71`;
  assert.equal((await act(X.workspaceOpenAction, {}, 8)).desk.reason, R.SEAT_REQUIRED, 'two seats: the person chooses');
  await act(X.workspaceSwitchAction, { seat: k71, machine: 'till-2' }, 8); assert.equal((await act(X.workspaceOpenAction, {}, 8)).current, k71);
  const log = (await W.c.query("SELECT actor, object_id, after_data, created_at FROM audit_logs WHERE action = 'core.workspace.switch' AND object_id = $1", [k71])).rows; assert.deepEqual([log.length, log[0].actor, log[0].after_data.input.machine], [1, 'user:8', 'till-2']);
  await W.revoke(id); const o = await act(X.workspaceOpenAction, {}, 8); assert.deepEqual([o.current, o.issue], [null, R.SEAT_REVOKED]);
});

test('F01 repeating the day creates nothing twice; a duty is not tied to its holder', { skip }, async () => {
  const before = (await W.c.query('SELECT count(*)::int AS n FROM workspace_duties')).rows[0].n; const again = await sync();
  assert.deepEqual([again.created, again.existing, again.unknownTypes], [0, 5, []]); assert.equal((await W.c.query('SELECT count(*)::int AS n FROM entity_tasks WHERE duty_id IS NOT NULL')).rows[0].n, before);
  world7.day = false; try { assert.deepEqual((await sync()).unknownTypes, ['wst.close-day']); } finally { world7.day = true; }
});
test('F04 two seats reach one piece of work: one item, both seats; the old "my tasks" does not close it by hand', { skip }, async () => {
  await W.give(10, keeper, 'warehouse', 70); await W.give(10, keeper, 'branch', 7);
  const q = (await queue(10)).filter((x) => x.step === 'count'); assert.equal(q.length, 1); assert.deepEqual(q[0].seats.sort(), [`tenant:${keeper}@branch:7`, k70].sort());
  assert.match((await act(C.taskCompleteAction, { id: q[0].taskId }, 10, { perms: ['documents:read'] }).catch((e) => e)).message, /core\.duty\.sign/);
});
test('F06 claim, handover accepted / declined / receiver without the seat / right lost at acceptance: the work never disappears', { skip }, async () => {
  const item = async (id) => (await queue(id)).find((x) => x.step === 'count' && x.ref);
  let t = await item(2); const go = (def, u, more = {}, seat = k70) => act(def, { id: t.taskId, seat, version: t.version, ...more }, u).then((r) => { t = { ...t, version: r.version }; return r; });
  await go(X.dutyClaimAction, 2); assert.equal(await W.reason(go(X.dutyClaimAction, 3)), R.ALREADY_CLAIMED); assert.equal((await item(3)).claim, 'other');
  assert.equal(await W.reason(act(X.dutyClaimAction, { id: t.taskId, seat: k70, version: 1 }, 3)), R.VERSION_CHANGED);
  assert.equal(await W.reason(go(X.dutyHandoverAction, 2, { to: '5', reason: 'end of shift' })), R.RECEIVER_NOT_HOLDER); assert.equal((await item(2)).claim, 'mine');
  await go(X.dutyHandoverAction, 2, { to: '3', reason: 'end of shift' }); assert.equal((await item(3)).handoverToMe, true); assert.equal((await item(2)).claim, 'mine', 'still with the giver');
  assert.equal(await W.reason(go(X.dutyAnswerAction, 4, { accept: true })), R.HANDOVER_NOT_OPEN); await go(X.dutyAnswerAction, 3, { accept: false }); assert.equal((await item(2)).claim, 'mine');
  const id4 = (await W.c.query('SELECT id FROM user_role_assignments WHERE user_id = 4')).rows[0].id;
  await go(X.dutyHandoverAction, 2, { to: '4', reason: 'end of shift' }); await W.revoke(id4);
  assert.equal(await W.reason(go(X.dutyAnswerAction, 4, { accept: true })), R.SEAT_REVOKED); assert.equal((await item(2)).claim, 'mine');
  await go(X.dutyHandoverAction, 2, { to: '3', reason: 'end of shift' }); await go(X.dutyAnswerAction, 3, { accept: true }); assert.equal((await item(3)).claim, 'mine');
  await W.revoke((await W.c.query('SELECT id FROM user_role_assignments WHERE user_id = 3')).rows[0].id); assert.equal((await item(2)).claim, 'stale'); await go(X.dutyClaimAction, 2);
});

test('F07 missing source, pending, mismatch and ready are separate; stale data cannot be signed', { skip }, async () => {
  const id = await dutyId('wst.close-day', 7); const check = () => act(X.dutyCheckAction, { id, seat: lead7 }, 5), sign = (revision, more = {}, u = 5) => act(X.dutySignAction, { id, seat: lead7, revision, ...more }, u);
  assert.equal((await act(X.dutyGetAction, { id, seat: lead7 }, 5)).state, 'open'); assert.equal(await W.reason(sign(1)), R.CHECK_NOT_RUN);
  world7.count = { expected: 2, actual: 1 }; let v = await check(); assert.deepEqual([v.source, v.check, v.state, v.reasons], ['missing', 'match', 'blocked', [R.SOURCE_INCOMPLETE]]); assert.equal(await W.reason(sign(v.run.revision)), R.SOURCE_INCOMPLETE);
  world7.count = { expected: null, actual: 2 }; assert.equal((await check()).source, 'unknown');
  world7.count = { expected: 2, actual: 2 }; world7.diff = 'BIG-DIFF'; v = await check(); assert.deepEqual([v.source, v.check, v.state], ['complete', 'mismatch', 'blocked']);
  assert.equal(await W.reason(sign(v.run.revision, { carryForward: ['BIG-DIFF'], reason: 'please' })), R.CHECK_MISMATCH, 'not a difference the module allows to carry');
  world7.diff = 0; v = await check(); assert.deepEqual([v.state, v.signable, v.can.sign], ['ready', true, true]); assert.equal((await check()).run.revision, v.run.revision, 'same data, same revision');
  await W.c.query(`INSERT INTO wst_sales VALUES (9, ${W.t1}, 7, 70, 7, 1)`); assert.equal(await W.reason(sign(v.run.revision)), R.DATA_CHANGED); v = await check(); assert.equal(await W.reason(sign(v.run.revision - 1)), R.VERSION_CHANGED);
  assert.equal(await W.reason(act(X.dutySignAction, { id, seat: k70, revision: v.run.revision }, 2)), R.OUT_OF_SCOPE, 'a warehouse seat does not reach the store duty');
  world7.madeBy = ['user:5']; v = await check(); assert.equal((await sign(v.run.revision).catch((e) => e)).details.reasonCode, 'AUTHZ-SEPARATION'); world7.madeBy = ['user:90']; await check();
});
test('F08 concurrent signing, repeated request, late data with parent, recheck, reopen', { skip }, async () => {
  const id = await dutyId('wst.close-day', 7), all = await dutyId('wst.close-all', null), get = () => act(X.dutyGetAction, { id, seat: lead7 }, 5); let v = await get();
  const [a, b] = await Promise.all([5, 6].map((u) => act(X.dutySignAction, { id, seat: lead7, revision: v.run.revision }, u, { key: `sign-by-${u}-0001` }).then(() => 'OK', (e) => e.details?.reason)));
  assert.deepEqual([a, b].sort(), ['OK', R.ALREADY_SIGNED].sort()); v = await get(); assert.equal(v.decisions.length, 1);
  const who = Number(v.decisions[0].by.slice(5)); await act(X.dutySignAction, { id, seat: lead7, revision: v.run.revision }, who, { key: `sign-by-${who}-0001` }); assert.equal((await get()).decisions.length, 1, 'same key replays');
  assert.equal((await queue(5)).some((x) => x.dutyId === id), false);
  let p = await act(X.dutyCheckAction, { id: all, seat: chiefAll }, 7); assert.equal(p.state, 'ready'); p = await act(X.dutySignAction, { id: all, seat: chiefAll, revision: p.run.revision }, 7); assert.equal(p.state, 'signed');
  const same = await act(X.dutyReevaluateAction, { businessDate: DAY }, 1, { perms: ['documents:write'], role: 'owner' }); assert.deepEqual(same.changed, []);

  await W.c.query(`INSERT INTO wst_sales VALUES (10, ${W.t1}, 7, 71, 50, 1)`); // late sale
  const late = await act(X.dutyReevaluateAction, { businessDate: DAY }, 1, { perms: ['documents:write'], role: 'owner' }); assert.deepEqual(late.changed.sort(), [id, all].sort());
  v = await get(); assert.deepEqual([v.state, v.decisions.map((d) => d.kind)], ['needs_recheck', ['recheck', 'signed']], 'the signature is kept'); assert.equal((await act(X.dutyGetAction, { id: all, seat: chiefAll }, 7)).state, 'needs_recheck');
  assert.equal((await queue(5)).some((x) => x.dutyId === id), true, 'the work is back in the queue');
  v = await act(X.dutySignAction, { id, seat: lead7, revision: v.run.revision }, 5); assert.equal(v.state, 'signed');
  assert.equal(await W.reason(act(X.dutyReopenAction, { id, seat: k70, reason: 'wrong amount' }, 2)), R.OUT_OF_SCOPE);
  v = await act(X.dutyReopenAction, { id, seat: lead7, reason: 'wrong amount' }, 5); assert.deepEqual([v.state, v.decisions[0].kind, v.decisions[0].reason], ['ready', 'reopened', 'wrong amount']); assert.equal(await W.reason(act(X.dutyReopenAction, { id, seat: lead7, reason: 'again' }, 5)), R.NOT_SIGNED);
  const ev = (await W.c.query("SELECT type, count(*)::int AS n FROM event_outbox WHERE subject = $1 GROUP BY 1 ORDER BY 1", [`core.duty:${id}`])).rows; assert.deepEqual(ev.map((e) => [e.type, e.n]), [['core.duty.recheck', 1], ['core.duty.reopened', 1], ['core.duty.signed', 2]]);
  const audit = (await W.c.query("SELECT after_data FROM audit_logs WHERE action = 'core.duty.sign' AND result_ok AND object_id = $1 ORDER BY id DESC LIMIT 1", [id])).rows[0].after_data; assert.deepEqual([audit.notes.seat, !!audit.notes.decision, audit.authz.at(-1).allowed], [lead7, true, true]);
  for (const q of ['UPDATE workspace_decisions SET reason = $$x$$', 'DELETE FROM workspace_check_runs']) await assert.rejects(W.c.query(q), /chỉ thêm/);
});
test('F08 a parent evaluated before its child in one run is evaluated again when the child changes', { skip }, async () => {
  const id = await dutyId('wst.close-day', 7), all = await dutyId('wst.close-all', null); let v = await act(X.dutyCheckAction, { id, seat: lead7 }, 5); await act(X.dutySignAction, { id, seat: lead7, revision: v.run.revision }, 5);
  v = await act(X.dutyCheckAction, { id: all, seat: chiefAll }, 7); await act(X.dutySignAction, { id: all, seat: chiefAll, revision: v.run.revision }, 7); await W.c.query(`INSERT INTO wst_sales VALUES (11, ${W.t1}, 7, 71, 5, 1)`);
  await db.transaction().execute((tx) => D.reevaluateDuties(tx, W.t1, { ids: [all, id] }, 'user:1')); assert.equal((await act(X.dutyGetAction, { id: all, seat: chiefAll }, 7)).state, 'needs_recheck');
});
test('carry forward: only the declared difference, named by the signer, with a reason', { skip }, async () => {
  const id = await dutyId('wst.close-day', 7); world7.diff = 'SMALL-DIFF'; const v = await act(X.dutyCheckAction, { id, seat: lead7 }, 5), sign = (m) => act(X.dutySignAction, { id, seat: lead7, revision: v.run.revision, ...m }, 5);
  assert.equal(await W.reason(sign({})), R.CHECK_MISMATCH); assert.equal(await W.reason(sign({ carryForward: ['SMALL-DIFF'] })), R.REASON_REQUIRED);
  // someone takes the remainder first (the rule itself: ba-1-chuyen-tiep-leo-thang.test.mjs)
  const c = (await act(X.dutyCarryAction, { id, seat: lead7, revision: v.run.revision, reason: 'coin shortage 5', dueAt: new Date(Date.now() + 86_400_000).toISOString() }, 5)).carry; await act(X.dutyClaimAction, { id: c.taskId, seat: lead7, version: 1 }, 5);
  const s = await sign({ carryForward: ['SMALL-DIFF'], reason: 'coin shortage 5' }); assert.deepEqual([s.state, s.decisions[0].carriedForward], ['signed', ['SMALL-DIFF']]); world7.diff = 0;
});

test('F09 coverage finds a person without a desk and a store without a person, with no documents; unknown lists are "not measured"', { skip }, async () => {
  const cover = (d) => act(X.workspaceCoverageAction, { businessDate: d }, 1, { perms: ['users:write'], role: 'owner' }); let c = await cover('2027-01-01');
  assert.deepEqual([c.people.measured, c.people.total, c.people.covered], [false, null, null]);
  let staff = [{ ref: 'e1', name: 'An', userId: null }, { ref: 'e2', name: 'Bình', userId: '2' }, { ref: 'e3', name: 'Chi', userId: '9' }, { ref: 'e4', name: 'Dũng', userId: '7' }, { ref: 'e5', name: 'Em', userId: '4' }, { ref: 'e6', name: 'Giang', userId: '5' }];
  providePort(G.WORKSPACE_ROSTER, () => ({ people: async () => staff })); c = await cover('2027-01-01');
  assert.deepEqual(Object.fromEntries(c.people.gaps.map((g) => [g.ref, g.reasons])), { e1: ['NO_ACCOUNT'], e2: ['MISSING_PERMISSION'], e3: ['NO_SEAT'], e4: ['DESK_AMBIGUOUS'], e5: ['NO_SEAT'] });
  const s8 = c.duties.gaps.find((g) => g.identity.type === 'wst.close-day' && g.identity.place.id === '8'); assert.deepEqual(s8.reasons, ['NO_HOLDER', 'NOT_CREATED']); assert.equal(c.duties.total, 5);
  world7.day = false; try { c = await cover('2027-01-01'); assert.deepEqual([c.duties.measured, c.duties.total, c.duties.unknownTypes], [false, null, ['wst.close-day']]); } finally { world7.day = true; }
  assert.equal((await W.c.query("SELECT count(*)::int AS n FROM workspace_duties WHERE business_date = '2027-01-01'")).rows[0].n, 0, 'the report creates nothing');
});
test('F02 / F03 unit tree down: the queue says it is blind; tenant B gets nothing; API keys and assistants are refused', { skip }, async () => {
  W.tree.on = false; try { const q = await act(X.workspaceQueueAction, {}, 2); assert.deepEqual([q.state, q.reason], ['scope_unknown', R.SCOPE_SOURCE_UNAVAILABLE]); } finally { W.tree.on = true; }
  await W.user(60, 'owner', W.t2); const id = await dutyId('wst.close-day', 7); assert.equal(await W.reason(act(X.dutyGetAction, { id }, 60, { tenant: W.t2, role: 'owner' })), 'NOT_FOUND'); assert.deepEqual((await act(X.workspaceQueueAction, {}, 60, { tenant: W.t2, role: 'owner' })).items, []);
  assert.equal(await W.reason(A.runAction(X.workspaceOpenAction, {}, { auth: { ...W.auth(2), kind: 'apikey', actor: 'apikey:1' }, requestId: 'k' })), 'FORBIDDEN'); assert.equal(await W.reason(A.runAction(X.workspaceOpenAction, {}, { auth: W.auth(2), requestId: 'k', via: 'mcp:test' })), 'FORBIDDEN');
});
