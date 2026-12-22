// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// BA-C6 (ADR-0024 amendment 4) — BA-12 / AC05, AC15: the head office counts a day over the places that should close it, not over what arrived. Same rules as `day` of the bizcity_accountability@1 standard. Invented data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_bac6');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const G = await import('../dist/core/workspace/registry.js');
const X = await import('../dist/entity/workspace.js');
const { defineMessages } = await import('../dist/core/i18n.js');

const DAY = '2026-12-20', SOON = new Date(Date.now() + 86_400_000).toISOString();
const P = (type, id) => ({ type, id }), K = (p) => `${p.type}:${p.id}`;
let plan = null, codes = {}, boss, lead, chief, n = 0;
defineMessages('bc6', { vi: { 'd.day': 'Chốt ngày' } });
G.defineDuty({ type: 'bc6.close-day', ruleVersion: 1, titleKey: 'bc6:d.day', seatRole: 'lead', permission: 'wst:read', signPermission: 'wst:sign', reopenPermission: 'wst:sign', carryForward: ['SMALL-DIFF'],
  expected: async () => plan,
  check: async (_c, d) => { const f = codes[K(d.place)] ?? []; return { result: f.length ? 'mismatch' : 'match', madeBy: ['user:90'], findings: f.map((code) => ({ code, severity: 'block' })), sources: [{ key: 's', state: 'complete', asOf: '2026-12-20T10:00:00Z', expected: 1, actual: 1 }] }; } });

G.defineDuty({ type: 'bc6.one', ruleVersion: 1, titleKey: 'bc6:d.day', seatRole: 'lead', permission: 'wst:read', signPermission: 'wst:sign', expected: async () => [{ place: { type: 'branch', id: '7' } }],
  check: async () => ({ result: 'match', madeBy: ['user:90'], sources: [{ key: 's', state: 'complete', asOf: '2026-12-20T10:00:00Z', expected: 1, actual: 1 }] }) });
const act = (def, input, id, { perms = [], role = 'staff' } = {}) => A.runAction(def, input, { auth: W.auth(id, W.t1, role, perms), requestId: `bc6-${++n}`, idempotencyKey: `bc6-key-${String(n).padStart(6, '0')}` }).then((r) => r.data);
const owner = (def, input = {}) => act(def, input, 1, { perms: ['documents:write', 'users:write'], role: 'owner' });
const seatOf = (p) => `tenant:${lead}@${p.type}:${p.id}`;
const dutyAt = async (p) => String((await W.c.query("SELECT id FROM workspace_duties WHERE duty_type = 'bc6.close-day' AND place_type = $1 AND place_id = $2", [p.type, p.id])).rows[0].id);
const check = async (p) => act(X.dutyCheckAction, { id: await dutyAt(p), seat: seatOf(p) }, 5);
const sign = async (p, more = {}) => { const v = await check(p); return act(X.dutySignAction, { id: v.id, seat: seatOf(p), revision: v.run.revision, ...more }, 5); };
const count = (seat, more = {}) => act(X.workspaceDayAction, { type: 'bc6.close-day', seat, businessDate: DAY, ...more }, 3);
const HO = () => `tenant:${boss}@tenant`, REGION = () => `tenant:${boss}@org_unit:1`;
const b7 = P('branch', '7'), b8 = P('branch', '8'), w70 = P('warehouse', '70'), w71 = P('warehouse', '71'), w80 = P('warehouse', '80');

before(async () => {
  if (!W.url) return;
  lead = await W.role('lead', ['wst:read', 'wst:sign']); boss = await W.role('boss', ['wst:read']); chief = await W.role('chief', []);
  for (const i of [1, 3, 4, 5]) await W.user(i, i === 1 ? 'owner' : 'staff');
  for (const p of [b7, b8, w70, w71, w80]) { await W.give(5, lead, p.type, p.id); await W.give(5, lead, p.type, p.id, { purpose: 'approve' }); }
  await W.give(3, boss, 'tenant', null, { purpose: 'report' }); await W.give(3, boss, 'org_unit', 1, { purpose: 'report' }); await W.give(4, chief, 'tenant');
  plan = [b7, b8, w70, w71].map((place) => ({ place, step: 'close' }));
  await owner(X.dutySyncAction, { businessDate: DAY });
  plan = [...plan, { place: w80, step: 'close' }, { place: P('org_unit', '1'), step: 'close', off: 'region office closed for the holiday' }];
  // b7 clean · b8 carried with a taker · w70 checked, differences · w71 ready, not signed · w80 expected, never created
  await sign(b7);
  codes[K(b8)] = ['SMALL-DIFF']; let v = await check(b8);
  v = await act(X.dutyCarryAction, { id: v.id, seat: seatOf(b8), revision: v.run.revision, reason: 'coin shortage 5', dueAt: SOON }, 5);
  await act(X.dutyClaimAction, { id: v.carry.taskId, seat: seatOf(b8), version: (await W.c.query('SELECT version FROM entity_tasks WHERE id = $1', [v.carry.taskId])).rows[0].version }, 5);
  await sign(b8, { carryForward: ['SMALL-DIFF'], reason: 'coin shortage 5' });
  codes[K(w70)] = ['BIG-DIFF']; await check(w70); await check(w71);
});
after(async () => { await W.c?.end(); await db.destroy(); });

test('AC15 the head office counts the day over the places that should close it, each once', { skip }, async () => {
  const d = await count(HO());
  assert.deepEqual([d.measured, d.green, d.expected, d.counts], [true, false, 5, { clean: 1, carried: 1, blocked: 1, waiting: 1, recheck: 0, unknown: 1 }]);
  assert.deepEqual([d.followUp, d.notEffective, d.missing.length, d.unexpected], [4, 3, 1, []]);
  assert.match(d.missing[0], /warehouse\|80/); assert.deepEqual(d.excluded.map((x) => [x.place.type, x.reason]), [['org_unit', 'region office closed for the holiday']], 'a closed place leaves the count with its reason');
  assert.deepEqual(d.points.map((p) => [K(p.place), p.state]).sort(), [['branch:7', 'clean'], ['branch:8', 'carried'], ['warehouse:70', 'blocked'], ['warehouse:71', 'waiting'], ['warehouse:80', 'unknown']]);
});
test('a seat counts only the places it can see: the region sees store 7 and its warehouses', { skip }, async () => {
  const d = await count(REGION());
  assert.deepEqual([d.expected, d.points.map((p) => K(p.place)).sort()], [3, ['branch:7', 'warehouse:70', 'warehouse:71']]);
  assert.equal(await W.reason(act(X.workspaceDayAction, { type: 'bc6.close-day', seat: `tenant:${chief}@tenant`, businessDate: DAY }, 4)), 'WS-NOT-ALLOWED', 'no right to see the duty: no count');
});
test('data that changes after a signature is counted as recheck; a duty no longer in the schedule is named, not counted', { skip }, async () => {
  codes[K(b7)] = ['LATE-SLIP']; await owner(X.dutyReevaluateAction, { businessDate: DAY });
  plan = plan.filter((x) => K(x.place) !== 'warehouse:71');
  const d = await count(HO()); assert.deepEqual([d.counts.recheck, d.counts.clean, d.expected], [1, 0, 4]); assert.match(d.unexpected.join(), /warehouse\|71/);
  codes[K(b7)] = []; await owner(X.dutyReevaluateAction, { businessDate: DAY }); plan = [...plan, { place: w71, step: 'close' }];
});
test('no count without a trustworthy schedule: unknown, a place twice, or open and closed at once', { skip }, async () => {
  const keep = plan;
  for (const [what, p] of [['schedule cannot tell', null], ['the same place twice', [...keep, { place: b7, step: 'close' }]], ['open and closed', [...keep, { place: b7, step: 'close', off: 'closed' }]]]) {
    plan = p; const d = await count(HO()); assert.deepEqual([d.measured, d.green, d.expected], [false, false, null], what); assert.ok(d.why, what);
  }
  plan = keep; W.tree.on = false; const d = await count(HO()); assert.deepEqual([d.measured, d.why !== null], [false, true], 'a unit tree that cannot be read is not a count'); W.tree.on = true;
});
test('green only when every expected place closed clean, and nothing outside the schedule', { skip }, async () => {
  plan = [b7].map((place) => ({ place, step: 'close' }));
  const d = await count(HO()); assert.deepEqual([d.green, d.expected, d.unexpected.length], [false, 1, 3], 'duties of places the schedule dropped keep the day from green');
  const one = { type: 'bc6.one', seat: HO(), businessDate: DAY }, id = String((await W.c.query("SELECT id FROM workspace_duties WHERE duty_type = 'bc6.one'")).rows[0].id);
  assert.equal((await act(X.workspaceDayAction, one, 3)).green, false, 'not checked yet');
  const v = await act(X.dutyCheckAction, { id, seat: seatOf(b7) }, 5); await act(X.dutySignAction, { id, seat: seatOf(b7), revision: v.run.revision }, 5);
  const g = await act(X.workspaceDayAction, one, 3); assert.deepEqual([g.green, g.expected, g.counts.clean, g.followUp], [true, 1, 1, 0]);
});
test('the duties created for the day leave out closed places', { skip }, async () => {
  assert.equal((await W.c.query("SELECT count(*)::int AS n FROM workspace_duties WHERE duty_type = 'bc6.close-day' AND place_type = 'org_unit'")).rows[0].n, 0);
  plan = [{ place: P('org_unit', '1'), step: 'close', off: 'closed' }]; assert.equal((await owner(X.dutySyncAction, { businessDate: DAY })).created, 0);
});
