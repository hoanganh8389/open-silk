// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// BA-C7 (ADR-0024 amendment 5) — BA-08 / BA-13: every confirmation of a closing has one code, the evidence receipt (`evidenceId` + `hash`), and the history shows it. It is a hash in the evidence chain, not a digital signature. Invented data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_bac7');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const E = await import('../dist/core/evidence-actions.js');
const G = await import('../dist/core/workspace/registry.js');
const X = await import('../dist/entity/workspace.js');
const { defineMessages } = await import('../dist/core/i18n.js');

const DAY = '2026-12-20';
let lead, diff = [], n = 0;
defineMessages('bc7', { vi: { 'd.day': 'Chốt ngày' } });
G.defineDuty({ type: 'bc7.close-day', ruleVersion: 1, titleKey: 'bc7:d.day', seatRole: 'lead', permission: 'wst:read', signPermission: 'wst:sign', reopenPermission: 'wst:sign',
  expected: async () => [{ place: { type: 'branch', id: '7' } }],
  check: async () => ({ result: diff.length ? 'mismatch' : 'match', madeBy: ['user:90'], findings: diff.map((code) => ({ code, severity: 'block' })), sources: [{ key: 's', state: 'complete', asOf: '2026-12-20T10:00:00Z', expected: 1, actual: 1 }] }) });
const run = (def, input, id, { perms = [], role = 'staff' } = {}) => A.runAction(def, input, { auth: W.auth(id, W.t1, role, perms), requestId: `bc7-${++n}`, idempotencyKey: `bc7-key-${String(n).padStart(6, '0')}` });
const act = (...a) => run(...a).then((r) => r.data);
const SEAT = () => `tenant:${lead}@branch:7`;
const dutyId = async () => String((await W.c.query("SELECT id FROM workspace_duties WHERE duty_type = 'bc7.close-day'")).rows[0].id);
const notesOf = async (evidenceId) => (await W.c.query('SELECT after_data FROM audit_logs WHERE id = $1', [evidenceId])).rows[0].after_data.notes;
const runHash = async (id, revision) => (await W.c.query('SELECT input_hash FROM workspace_check_runs WHERE duty_id = $1 AND revision = $2', [id, revision])).rows[0].input_hash;
let id, signed, reopened;

before(async () => {
  if (!W.url) return;
  lead = await W.role('lead', ['wst:read', 'wst:sign']);
  for (const i of [1, 5]) await W.user(i, i === 1 ? 'owner' : 'staff');
  await W.give(5, lead, 'branch', '7'); await W.give(5, lead, 'branch', '7', { purpose: 'approve' });
  await act(X.dutySyncAction, { businessDate: DAY }, 1, { perms: ['documents:write', 'users:write'], role: 'owner' });
  id = await dutyId();
  const v = await act(X.dutyCheckAction, { id, seat: SEAT() }, 5);
  signed = await run(X.dutySignAction, { id, seat: SEAT(), revision: v.run.revision }, 5);
  reopened = await run(X.dutyReopenAction, { id, seat: SEAT(), reason: 'count again' }, 5);
});
after(async () => { await W.c?.end(); await db.destroy(); });

test('BA-08 a signature shows its confirmation code in the history, the same code the signer got back', { skip }, async () => {
  const r = signed.meta.receipt;
  assert.ok(r?.evidenceId && /^sha256:[0-9a-f]{64}$/.test(r.hash), 'the signer gets a receipt with a hash');
  const d = await act(X.dutyGetAction, { id, seat: SEAT() }, 5), s = d.decisions.find((x) => x.kind === 'signed');
  assert.deepEqual(s.receipt, { evidenceId: r.evidenceId, hash: r.hash, at: r.at });
  const ev = await act(E.evidenceGetAction, { id: r.evidenceId }, 1, { perms: ['documents:read'], role: 'owner' });
  assert.deepEqual([ev.action, ev.object.id, ev.chain.hash, ev.verify.hashValid], ['core.duty.sign', id, r.hash, true], 'anyone with the code can check it against the evidence chain');
});

test('BA-08 the code holds what was confirmed: decision, revision, the data hash of that check, seat and person', { skip }, async () => {
  const notes = await notesOf(signed.meta.receipt.evidenceId), s = signed.data.decisions.find((x) => x.kind === 'signed');
  assert.deepEqual([notes.decision, notes.revision, notes.inputHash, notes.seat], [s.id, s.revision, await runHash(id, s.revision), SEAT()]);
  assert.equal(notes.person?.state, 'not_connected', 'who the account was is noted, even when nobody is linked');
});

test('BA-08 a reopening has its own code, names its decision, and the earlier signature keeps its code', { skip }, async () => {
  const r = reopened.meta.receipt, d = reopened.data.decisions, back = d.find((x) => x.kind === 'reopened');
  const notes = await notesOf(r.evidenceId);
  assert.deepEqual([notes.decision, notes.revision, notes.seat], [back.id, back.revision, SEAT()]);
  assert.equal(notes.inputHash, await runHash(id, back.revision));
  const now = await act(X.dutyGetAction, { id, seat: SEAT() }, 5);
  assert.deepEqual(now.decisions.map((x) => [x.kind, x.receipt?.evidenceId]), [['reopened', r.evidenceId], ['signed', signed.meta.receipt.evidenceId]]);
});

test('BA-08 a decision nobody confirmed (data changed after signing) carries no code', { skip }, async () => {
  const v = await act(X.dutyCheckAction, { id, seat: SEAT() }, 5), s = await act(X.dutySignAction, { id, seat: SEAT(), revision: v.run.revision }, 5);
  diff = ['LATE-BILL']; const after = await act(X.dutyCheckAction, { id, seat: SEAT() }, 5); diff = [];
  assert.equal(after.decisions[0].kind, 'recheck');
  assert.equal(after.decisions[0].receipt, null, 'the system marked it; no person confirmed anything');
  assert.ok(after.decisions.find((x) => x.id === s.decisions[0].id).receipt?.hash);
});
