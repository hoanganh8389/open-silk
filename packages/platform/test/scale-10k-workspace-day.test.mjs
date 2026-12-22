// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 11:20 PM Johnny Chu - Chu Hoàng Anh] SCALE-10K lát 1 (việc số 5 chủ giao 21/12: thử 10.000 cửa hàng) — phần lõi:
//   10.000 cửa hàng chia 10 khu vực. Đồng bộ nghĩa vụ một ngày, rồi `core.workspace.day` của trụ sở (thấy cả 10.000) và của một khu vực (thấy 1.000).
//   Kiểm đúng số (mỗi nơi đếm một lần, đúng khu vực) và đo thời gian từng bước. Ngưỡng thời gian rộng (chặn chỗ tăng bậc hai, không chặn máy chậm).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const N = Number(process.env.S10K_N ?? 10_000), REGIONS = 10, PER = N / REGIONS;
const W = await world('oc_t_s10k');
const { db } = await import('../dist/db/client.js');
const A = await import('../dist/core/actions.js');
const G = await import('../dist/core/workspace/registry.js');
const X = await import('../dist/entity/workspace.js');
const { defineMessages } = await import('../dist/core/i18n.js');

const DAY = '2026-12-20';
const branch = (i) => ({ type: 'branch', id: String(i) });
const regionOf = (i) => Math.ceil(i / PER);
// cửa hàng 1…N; nơi chia hết cho 100 nghỉ (100 nơi), có lý do — rời khỏi mẫu số
const plan = Array.from({ length: N }, (_, k) => k + 1).map((i) => (i % 100 === 0 ? { place: branch(i), step: 'close', off: 'nghỉ sửa chữa' } : { place: branch(i), step: 'close' }));
defineMessages('s10k', { vi: { 'd.day': 'Chốt ngày' } });
G.defineDuty({ type: 's10k.close-day', ruleVersion: 1, titleKey: 's10k:d.day', seatRole: 'lead', permission: 'wst:read', signPermission: 'wst:sign', expected: async () => plan,
  check: async () => ({ result: 'match', madeBy: ['user:90'], sources: [{ key: 's', state: 'complete', asOf: '2026-12-20T10:00:00Z', expected: 1, actual: 1 }] }) });

let n = 0, boss;
const act = (def, input, id, { perms = [], role = 'staff' } = {}) => A.runAction(def, input, { auth: W.auth(id, W.t1, role, perms), requestId: `s10k-${++n}`, idempotencyKey: `s10k-key-${String(n).padStart(6, '0')}` }).then((r) => r.data);
const timed = async (label, fn) => { const t0 = performance.now(); const v = await fn(); const ms = Math.round(performance.now() - t0); console.log(`  ${label}: ${ms} ms`); return { v, ms }; };

before(async () => {
  if (!W.url) return;
  // cây đơn vị qua port master data (như mọi test workspace): N cửa hàng, 10 khu vực
  W.tree.branch = {}; W.tree.orgUnit = {}; W.tree.warehouse = {};
  for (let r = 1; r <= REGIONS; r++) W.tree.orgUnit[r] = { code: `V${r}`, path: `V${r}`, branchIds: [], branchCodes: [] };
  for (let i = 1; i <= N; i++) { const r = regionOf(i); W.tree.branch[i] = { code: `S${i}`, path: `V${r}` }; W.tree.orgUnit[r].branchIds.push(String(i)); W.tree.orgUnit[r].branchCodes.push(`S${i}`); }
  await W.role('lead', ['wst:read', 'wst:sign']); boss = await W.role('boss', ['wst:read']);
  for (const i of [1, 3, 4]) await W.user(i, i === 1 ? 'owner' : 'staff');
  await W.give(3, boss, 'tenant', null, { purpose: 'report' });
  await W.give(4, boss, 'org_unit', 3, { purpose: 'report' });
});
after(async () => { await W.c?.end(); await db.destroy(); });

test('SCALE-10K: đồng bộ nghĩa vụ 10.000 cửa hàng, trụ sở đếm đủ 9.900 nơi phải chốt, khu vực 3 đếm đúng 990 nơi của mình', { skip, timeout: 600_000 }, async () => {
  const sync = await timed(`core.duty.sync (${N} nơi)`, () => act(X.dutySyncAction, { businessDate: DAY }, 1, { perms: ['documents:write', 'users:write'], role: 'owner' }));
  assert.equal(sync.v.created + sync.v.existing, N - N / 100, 'mỗi nơi phải chốt có một nghĩa vụ, nơi nghỉ không');
  const again = await timed('core.duty.sync lần hai (không tạo thêm)', () => act(X.dutySyncAction, { businessDate: DAY }, 1, { perms: ['documents:write', 'users:write'], role: 'owner' }));
  assert.deepEqual([again.v.created, again.v.existing], [0, N - N / 100]);

  const ho = await timed('core.workspace.day — trụ sở', () => act(X.workspaceDayAction, { type: 's10k.close-day', seat: `tenant:${boss}@tenant`, businessDate: DAY }, 3));
  assert.deepEqual([ho.v.measured, ho.v.expected, ho.v.excluded.length, ho.v.unexpected.length], [true, N - N / 100, N / 100, 0]);
  assert.equal(new Set(ho.v.points.map((p) => p.place.id)).size, ho.v.points.length, 'mỗi nơi đếm một lần');

  const reg = await timed('core.workspace.day — khu vực 3', () => act(X.workspaceDayAction, { type: 's10k.close-day', seat: `tenant:${boss}@org_unit:3`, businessDate: DAY }, 4));
  const inR3 = plan.filter((x) => regionOf(Number(x.place.id)) === 3);
  assert.deepEqual([reg.v.measured, reg.v.expected, reg.v.excluded.length], [true, inR3.filter((x) => !x.off).length, inR3.filter((x) => x.off).length]);
  assert.ok(reg.v.points.every((p) => regionOf(Number(p.place.id)) === 3), 'khu vực chỉ thấy cửa hàng của mình');

  // ngưỡng rộng: chặn tăng bậc hai (10.000² phép so), không chặn máy chậm
  for (const [label, ms] of [['sync', sync.ms], ['day trụ sở', ho.ms], ['day khu vực', reg.ms]]) assert.ok(ms < 60_000, `${label} ${ms} ms ≥ 60 s`);
});
