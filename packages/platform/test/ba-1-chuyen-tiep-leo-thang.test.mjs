// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// BA-1 (ADR-0024 amendment, L-228 … L-231) — nothing left open may disappear: a signature with a remainder needs someone who took it, duties escalate, and long lists hide nothing silently. Invented data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_ba1');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const G = await import('../dist/core/workspace/registry.js');
const X = await import('../dist/entity/workspace.js');
const C = await import('../dist/entity/collab.js');
const { defineMessages } = await import('../dist/core/i18n.js');

const DAY = '2026-12-20', SOON = new Date(Date.now() + 86_400_000).toISOString(), PAST = new Date(Date.now() - 60_000).toISOString();
let keeper, lead, chief, clerk, k70, lead7, n = 0;
defineMessages('bat', { vi: { 'd.day': 'Chốt ngày', 'd.free': 'Việc không có đường leo thang' } });
const data = { codes: [], amount: 100, fail: false };
const base = { ruleVersion: 1, permission: 'wst:read', signPermission: 'wst:sign' };
G.defineDuty({ ...base, type: 'bat.close-day', titleKey: 'bat:d.day', seatRole: 'lead', escalateRole: 'chief', reopenPermission: 'wst:reopen', carryForward: ['SMALL-DIFF', 'LATE-SLIP'],
  expected: async () => ['7', '8'].map((id) => ({ place: { type: 'branch', id }, step: 'close' })),
  check: async () => { if (data.fail) throw new Error('offline'); return { result: data.codes.length ? 'mismatch' : 'match', amount: data.amount, madeBy: ['user:90'], findings: data.codes.map((code) => ({ code, severity: 'block' })), sources: [{ key: 's', state: 'complete', asOf: '2026-12-20T10:00:00Z', expected: 1, actual: 1 }] }; } });
G.defineDuty({ ...base, type: 'bat.free', titleKey: 'bat:d.free', seatRole: 'keeper', expected: async () => [{ place: { type: 'warehouse', id: '70' } }], check: async () => ({ result: 'match', sources: [] }) });

const act = (def, input, id, { perms = [], role = 'staff', key } = {}) => A.runAction(def, input, { auth: W.auth(id, W.t1, role, perms), requestId: `ba-${++n}`, idempotencyKey: key ?? `ba1-key-${String(n).padStart(6, '0')}` }).then((r) => r.data);
const boss = (def, input = {}) => act(def, input, 1, { perms: ['documents:write', 'users:write'], role: 'owner' });
const queue = async (id) => (await act(X.workspaceQueueAction, {}, id)).items;
const mine = async (id) => (await act(C.myTasksAction, {}, id, { perms: ['documents:read'] })).tasks;
const why = W.reason;
let id;
const check = (u = 5) => act(X.dutyCheckAction, { id, seat: lead7 }, u);
const sign = (v, more = {}, u = 5) => act(X.dutySignAction, { id, seat: lead7, revision: v.run.revision, ...more }, u);
const offer = (v, more = {}, u = 5) => act(X.dutyCarryAction, { id, seat: lead7, revision: v.run.revision, reason: 'coin shortage 5', dueAt: SOON, ...more }, u);
const toClerk = () => ({ to: { role: `tenant:${clerk}`, scope: { type: 'tenant' } } });
const row = async (task) => (await W.c.query('SELECT * FROM entity_tasks WHERE id = $1', [task])).rows[0];
const step = async (def, task, u, seat) => act(def, { id: task, seat, version: (await row(task)).version }, u);
const ANY = () => `tenant:${clerk}@tenant`;
const YES = { carryForward: ['SMALL-DIFF'], reason: 'coin shortage 5' };

before(async () => {
  if (!W.url) return;
  keeper = await W.role('keeper', ['wst:read']); lead = await W.role('lead', ['wst:read', 'wst:sign', 'wst:reopen']); chief = await W.role('chief', ['wst:read', 'wst:sign']); clerk = await W.role('clerk', []);
  for (let i = 1; i <= 12; i++) await W.user(i, i === 1 ? 'owner' : 'staff');
  k70 = `tenant:${keeper}@warehouse:70`; lead7 = `tenant:${lead}@branch:7`;
  await W.give(2, keeper, 'warehouse', 70);
  for (const u of [5, 6]) { await W.give(u, lead, 'branch', 7, { purpose: 'approve' }); await W.give(u, lead, 'branch', 7); }
  await W.give(7, chief, 'org_unit', 1); await W.give(8, clerk, 'tenant'); await W.give(9, clerk, 'tenant'); await W.give(10, chief, 'branch', 8);
  await boss(X.dutySyncAction, { businessDate: DAY });
  id = String((await W.c.query("SELECT id FROM workspace_duties WHERE duty_type = 'bat.close-day' AND place_id = 7")).rows[0].id);
});
after(async () => { await W.c?.end(); await db.destroy(); });

test('BA-07 a remainder is signed only after someone took it, with a new due time; then the day closes and the remainder stays open', { skip }, async () => {
  data.codes = ['SMALL-DIFF']; let v = await check();
  assert.equal(await why(sign(v, YES)), 'WS-CARRY-NOT-ACCEPTED', 'nobody took it: not signed');
  assert.equal((await W.c.query("SELECT count(*)::int AS n FROM workspace_decisions WHERE duty_id = $1", [id])).rows[0].n, 0);
  assert.equal(await why(offer(v, { dueAt: PAST })), 'VALIDATION_ERROR'); assert.equal(await why(offer({ run: { revision: v.run.revision + 1 } })), 'WS-VERSION-CHANGED');
  assert.equal(await why(act(X.dutyCarryAction, { id, seat: k70, revision: v.run.revision, reason: 'not mine', dueAt: SOON }, 2)), 'WS-OUT-OF-SCOPE', 'only someone who could sign offers it');
  v = await offer(v, toClerk()); assert.deepEqual([v.state, v.carry.state, v.carry.codes, v.carry.acceptedBy, v.carry.dueAt, v.carry.reason], ['blocked', 'waiting', ['SMALL-DIFF'], null, SOON, 'coin shortage 5']);
  const t = v.carry.taskId; assert.equal(await why(sign(v, YES)), 'WS-CARRY-NOT-ACCEPTED', 'offered is not accepted');
  assert.deepEqual((await queue(8)).map((x) => [x.taskId, x.carry?.dutyId, x.carry?.codes]), [[t, id, ['SMALL-DIFF']]]);
  await step(X.dutyClaimAction, t, 8, ANY()); assert.equal(await why(sign(v, { ...YES, reason: '' })), 'WS-REASON-REQUIRED'); assert.equal(await why(sign(v, {})), 'WS-CHECK-MISMATCH', 'the signer still names the difference');
  v = await sign(v, YES); assert.deepEqual([v.state, v.decisions[0].carriedForward, v.carry.state, v.carry.acceptedBy, v.carry.taskId], ['signed', ['SMALL-DIFF'], 'accepted', '8', t]);
  assert.equal((await row(t)).status, 'open', 'the remainder is still somebody\'s work'); assert.equal((await queue(5)).some((x) => x.dutyId === id), false, 'the duty itself is done');
  assert.deepEqual((await queue(8)).map((x) => x.claim), ['mine']);
});
test('BA-07 the remainder is closed by the check, never by hand; a source that is down closes nothing', { skip }, async () => {
  const t = (await queue(8))[0].taskId;
  for (const cancel of [false, true]) assert.match((await act(C.taskCompleteAction, { id: t, cancel }, 8, { perms: ['documents:read'] }).catch((e) => e)).message, /core\.duty\.settle/);
  assert.equal(await why(step(X.dutySettleAction, t, 8, ANY())), 'WS-CARRY-NOT-SETTLED'); assert.equal(await why(step(X.dutySettleAction, t, 9, ANY())), 'WS-NOT-HOLDER', 'only who took it');
  data.fail = true; assert.equal(await why(step(X.dutySettleAction, t, 8, ANY())), 'WS-SOURCE-FAILED'); data.fail = false; assert.equal((await row(t)).status, 'open');
  data.codes = []; await step(X.dutySettleAction, t, 8, ANY()); const r = await row(t); assert.deepEqual([r.status, r.done_by], ['done', 'user:8']); assert.deepEqual(await queue(8), []);
  let v = await act(X.dutyGetAction, { id, seat: lead7 }, 5); assert.equal(v.state, 'needs_recheck', 'the data under the signature changed, so it is looked at again'); assert.equal(v.carry, null);
  v = await sign(v); assert.equal(v.state, 'signed'); assert.deepEqual(v.decisions.map((d) => d.kind), ['signed', 'recheck', 'signed']);
});
test('BA-07 an acceptance is for one result: new figures, a holder who left, or a passed due time need a new one; nothing is left twice', { skip }, async () => {
  await act(X.dutyReopenAction, { id, seat: lead7, reason: 'count again' }, 5); data.codes = ['SMALL-DIFF']; let v = await offer(await check(), toClerk()); const first = v.carry.taskId; await step(X.dutyClaimAction, first, 8, ANY());
  data.codes = ['SMALL-DIFF', 'LATE-SLIP']; v = await check(); const both = { carryForward: ['SMALL-DIFF', 'LATE-SLIP'], reason: 'slip comes tomorrow' }; assert.equal(await why(sign(v, both)), 'WS-CARRY-NOT-ACCEPTED');
  v = await offer(v); const second = v.carry.taskId; assert.deepEqual([(await row(first)).status, v.carry.seat.role], ['cancelled', `tenant:${lead}`], 'a new offer replaces the unsigned one; default receiver = the seat of the duty');
  await step(X.dutyClaimAction, second, 6, lead7); await W.c.query('UPDATE user_role_assignments SET revoked_at = now(), revoked_by = $$user:1$$, revoke_reason = $$left$$ WHERE user_id = 6');
  assert.equal(await why(sign(v, both)), 'WS-CARRY-NOT-ACCEPTED'); assert.equal((await act(X.dutyGetAction, { id, seat: lead7 }, 5)).carry.state, 'stale');
  await step(X.dutyClaimAction, second, 5, lead7); await W.c.query("UPDATE entity_tasks SET due_at = now() - interval '1 minute' WHERE id = $1", [second]); assert.equal(await why(sign(v, both)), 'WS-CARRY-NOT-ACCEPTED', 'a due time already passed is not a new due time');
  v = await offer(v, toClerk()); const third = v.carry.taskId; await step(X.dutyClaimAction, third, 9, ANY()); await sign(v, both); assert.equal((await row(third)).status, 'open');
  await act(X.dutyReopenAction, { id, seat: lead7, reason: 'slip arrived' }, 5); assert.equal((await row(third)).status, 'open', 'reopening does not lose it'); data.codes = []; v = await sign(await check()); assert.equal(v.carry, null); assert.equal((await row(third)).status, 'done', 'a clean signature leaves no remainder behind');
  data.codes = ['BIG-DIFF']; await act(X.dutyReopenAction, { id, seat: lead7, reason: 'again' }, 5); assert.equal(await why(offer(await check())), 'WS-CHECK-MISMATCH', 'a difference the module does not allow is never offered');
});
test('BA-07 two offers at once leave one', { skip }, async () => {
  data.codes = ['SMALL-DIFF']; const v = await check(); await Promise.allSettled([offer(v), offer(v), offer(v, toClerk())]);
  assert.equal((await W.c.query("SELECT count(*)::int AS n FROM entity_tasks WHERE carry_duty_id = $1 AND status = 'open'", [id])).rows[0].n, 1);
});

test('BA-02 an overdue duty and an overdue remainder reach the level above; coverage names a duty without a way up', { skip }, async () => {
  const r = await boss(C.taskEscalateAction); assert.ok(r.escalated >= 1);
  assert.equal((await queue(7)).some((x) => x.dutyId === id), true, 'the region manager sees the store that did not close'); assert.equal((await mine(7)).length > 0, true);
  const t = (await W.c.query("SELECT id FROM entity_tasks WHERE carry_duty_id = $1 AND status = 'open'", [id])).rows[0].id; await W.c.query("UPDATE entity_tasks SET due_at = now() - interval '1 hour', due_date = current_date - 2, seat_tenant_role_id = $2, seat_scope_type = 'branch', seat_scope_id = 7 WHERE id = $1", [t, lead]);
  await boss(C.taskEscalateAction); assert.equal((await queue(7)).some((x) => x.taskId === String(t)), true, 'so does the remainder');
  const gaps = (await boss(X.workspaceCoverageAction, { businessDate: DAY })).duties.gaps, of = (type, place) => gaps.find((g) => g.identity.type === type && g.identity.place.id === place)?.reasons ?? [];
  assert.ok(of('bat.free', '70').includes('NO_ESCALATION')); assert.ok(!of('bat.close-day', '7').includes('NO_ESCALATION'));
  await W.c.query('UPDATE user_role_assignments SET revoked_at = now(), revoked_by = $$user:1$$, revoke_reason = $$left$$ WHERE user_id = 7');
  assert.ok((await boss(X.workspaceCoverageAction, { businessDate: DAY })).duties.gaps.find((g) => g.identity.type === 'bat.close-day' && g.identity.place.id === '7').reasons.includes('NO_ESCALATION'), 'a role nobody holds is not a way up');
  await W.give(7, chief, 'org_unit', 1);
});
test('BA-02 a duty created before the route existed gets it on the next sync', { skip }, async () => {
  await W.c.query("UPDATE entity_tasks SET escalate_role = NULL, escalate_tenant_role_id = NULL, escalated_at = NULL, escalated_level = NULL WHERE duty_id = $1", [id]); await boss(X.dutySyncAction, { businessDate: DAY });
  assert.equal(String((await W.c.query('SELECT escalate_tenant_role_id AS r FROM entity_tasks WHERE duty_id = $1', [id])).rows[0].r), String(chief));
});

test('BA-13 long lists: work of others in front hides nothing, and a cut list says so', { skip, timeout: 180_000 }, async () => {
  const fill = (count, cols, vals, title) => W.c.query(`INSERT INTO entity_tasks (tenant_id, ref, title, due_date, created_by, ${cols}) SELECT ${W.t1}, 'core.duty:${id}', '${title} ' || g, '2026-01-01', 'user:1', ${vals} FROM generate_series(1, ${count}) g`);
  const seat = `seat_tenant_role_id, seat_scope_type, seat_scope_id`, esc = `${seat}, escalate_tenant_role_id, escalated_at, escalated_level`;
  // 1200 escalated to the manager of store 8, then one to the region: the region manager must still see theirs.
  await fill(1200, esc, `${lead}, 'branch', 8, ${chief}, now(), 'branch:8'`, 'other'); await fill(1, esc, `${lead}, 'branch', 7, ${chief}, now(), 'org:V1'`, 'mine-up');
  assert.ok((await queue(7)).some((x) => x.title === 'mine-up 1'), 'queue'); assert.ok((await mine(7)).some((x) => x.title === 'mine-up 1'), 'my tasks');
  // 1200 for the same role at another store, then one here.
  await fill(1200, seat, `${keeper}, 'warehouse', 80`, 'far'); await fill(1, seat, `${keeper}, 'warehouse', 70`, 'here');
  assert.ok((await mine(2)).some((x) => x.title === 'here 1')); assert.equal((await act(C.myTasksAction, {}, 2, { perms: ['documents:read'] })).truncated, false);
  const many = await act(C.myTasksAction, {}, 10, { perms: ['documents:read'] }); assert.deepEqual([many.tasks.length, many.truncated], [200, true]);
  const q = await act(X.workspaceQueueAction, {}, 10); assert.equal(q.truncated, true, 'more than the list holds: it says so');
});
test('BA-13 tasks nobody can receive do not keep the later ones from moving up', { skip, timeout: 180_000 }, async () => {
  await W.c.query("UPDATE entity_tasks SET status = 'cancelled', done_by = 'user:1', done_at = now() WHERE status = 'open'"); const ghost = await W.role('ghost', []);
  const add = (count, role, title) => W.c.query(`INSERT INTO entity_tasks (tenant_id, ref, title, due_date, created_by, seat_tenant_role_id, seat_scope_type, seat_scope_id, escalate_tenant_role_id) SELECT ${W.t1}, 'core.duty:${id}', '${title} ' || g, '2026-01-01', 'user:1', ${lead}, 'branch', 7, ${role} FROM generate_series(1, ${count}) g`);
  await add(250, ghost, 'stuck'); await add(1, chief, 'can move'); assert.deepEqual(await boss(C.taskEscalateAction), { escalated: 1, unresolved: 250 });
  assert.ok((await mine(7)).some((x) => x.title === 'can move 1'));
});
