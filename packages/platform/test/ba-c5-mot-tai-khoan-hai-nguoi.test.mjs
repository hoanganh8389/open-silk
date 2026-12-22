// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// BA-C5 (ADR-0024 amendment 3, L-233) — BA-02 / AC02: one account linked to two people of the staff list must not sign as "someone". The HR app owns the link (Q-BA-2); the core only reads it. Invented data.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_bac5');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const G = await import('../dist/core/workspace/registry.js');
const X = await import('../dist/entity/workspace.js');
const { providePort } = await import('../dist/core/ports.js');
const { defineMessages } = await import('../dist/core/i18n.js');

let staff = null, down = false, lead, lead7, n = 0;
const E = (ref, userId) => ({ ref, name: `Nhân viên ${ref}`, userId });
providePort(G.WORKSPACE_ROSTER, () => ({ people: async () => { if (down) throw new Error('hr offline'); return staff; } }));
defineMessages('bc5', { vi: { 'd.day': 'Chốt ngày' } });
G.defineDesk({ key: 'bc5.lead', version: 1, titleKey: 'bc5:d.day', roles: ['lead'], places: ['branch'], blocks: [{ key: 'q', kind: 'queue', titleKey: 'bc5:d.day', permission: 'wst:read' }] });
G.defineDuty({ type: 'bc5.close-day', ruleVersion: 1, titleKey: 'bc5:d.day', seatRole: 'lead', permission: 'wst:read', signPermission: 'wst:sign', reopenPermission: 'wst:sign',
  expected: async () => [{ place: { type: 'branch', id: '7' }, step: 'close' }],
  check: async () => ({ result: 'match', madeBy: ['user:90'], sources: [{ key: 's', state: 'complete', asOf: '2026-12-20T10:00:00Z', expected: 1, actual: 1 }] }) });

const act = (def, input, id, { perms = [], role = 'staff' } = {}) => A.runAction(def, input, { auth: W.auth(id, W.t1, role, perms), requestId: `bc5-${++n}`, idempotencyKey: `bc5-key-${String(n).padStart(6, '0')}` }).then((r) => r.data);
const boss = (def, input = {}) => act(def, input, 1, { perms: ['documents:write', 'users:write'], role: 'owner' });
const DAY = '2026-12-20';
let id;
const check = (u) => act(X.dutyCheckAction, { id, seat: lead7 }, u);
const sign = async (u) => act(X.dutySignAction, { id, seat: lead7, revision: (await check(u)).run.revision }, u);
const reopen = (u) => act(X.dutyReopenAction, { id, seat: lead7, reason: 'figures came late' }, u);
const signs = async () => (await W.c.query('SELECT count(*)::int AS n FROM workspace_decisions WHERE duty_id = $1', [id])).rows[0].n;
const lastNotes = async (action) => (await W.c.query('SELECT after_data FROM audit_logs WHERE action = $1 AND result_ok ORDER BY id DESC LIMIT 1', [action])).rows[0]?.after_data?.notes;
const coverage = async () => (await boss(X.workspaceCoverageAction, { businessDate: DAY })).people;

before(async () => {
  if (!W.url) return;
  lead = await W.role('lead', ['wst:read', 'wst:sign']); lead7 = `tenant:${lead}@branch:7`;
  for (const i of [1, 5, 6]) await W.user(i, i === 1 ? 'owner' : 'staff');
  for (const u of [5, 6]) { await W.give(u, lead, 'branch', 7); await W.give(u, lead, 'branch', 7, { purpose: 'approve' }); }
  await boss(X.dutySyncAction, { businessDate: DAY });
  id = String((await W.c.query("SELECT id FROM workspace_duties WHERE duty_type = 'bc5.close-day'")).rows[0].id);
});
after(async () => { await W.c?.end(); await db.destroy(); });
beforeEach(() => { down = false; });

test('AC02 coverage names both people of an account that belongs to two', { skip }, async () => {
  staff = [E('NV01', '5'), E('NV02', '5'), E('NV03', '6')];
  const p = await coverage(), why = Object.fromEntries(p.gaps.map((g) => [g.ref, g.reasons]));
  assert.ok(why.NV01?.includes('PERSON_AMBIGUOUS') && why.NV02?.includes('PERSON_AMBIGUOUS'), JSON.stringify(p.gaps));
  assert.equal(why.NV03, undefined, 'one account, one person: covered'); assert.equal(p.covered, 1);
});
test('AC02 such an account cannot sign or reopen; the person is named once the HR app fixes the link', { skip }, async () => {
  staff = [E('NV01', '5'), E('NV02', '5'), E('NV03', '6')];
  assert.equal(await W.reason(sign(5)), 'WS-PERSON-AMBIGUOUS'); assert.equal(await signs(), 0, 'nothing signed');
  staff = [E('NV01', '5'), E('NV02', null), E('NV03', '6')];
  await sign(5); assert.equal(await signs(), 1);
  assert.deepEqual((await lastNotes('core.duty.sign')).person, { state: 'one', ref: 'NV01' }, 'the evidence says which person signed');
  staff = [E('NV03', '6'), E('NV04', '6')];
  assert.equal(await W.reason(reopen(6)), 'WS-PERSON-AMBIGUOUS'); assert.equal(await signs(), 1);
});
test('the list decides only what it knows: not on it, list not connected, list down — the step goes on and says so', { skip }, async () => {
  staff = [E('NV09', '9')]; await reopen(6); assert.deepEqual((await lastNotes('core.duty.reopen')).person, { state: 'none', ref: null });
  down = true; await sign(5); assert.deepEqual((await lastNotes('core.duty.sign')).person, { state: 'unknown', ref: null });
  staff = null; await reopen(6); assert.deepEqual((await lastNotes('core.duty.reopen')).person, { state: 'unknown', ref: null }, 'a list that answers null cannot tell');
});
