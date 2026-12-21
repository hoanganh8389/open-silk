// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 11:15 PM Johnny Chu - Chu Hoàng Anh] L-227 — allowedScope: a deny at one place removes that place only, and "cannot tell" is an error, never an empty list
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { skip } from './_csdl.mjs';
import { world } from './_workspace.mjs';

const W = await world('oc_t_l227');
const { db } = await import('../dist/db/client.js');
const { allowedScope, authorizeScoped } = await import('../dist/core/authz/scope.js');
const { MASTERDATA } = await import('../dist/core/masterdata-port.js');
const { providePort } = await import('../dist/core/ports.js');
const { ERROR_CODES } = await import('@bizcity/contracts').catch(() => import('../../contracts/dist/index.js'));
const EMPTY = { all: false, branchIds: [], warehouseIds: [], orgPaths: [] };
const scope = (id, perm = 'wst:read') => allowedScope(W.auth(id), perm);
let see, ban, id = 0;
/** A fresh person holding `see` at the first places and `ban` at the second ones. */
const person = async (allow, deny = []) => { const u = (id += 1); await W.user(u); for (const [t, p] of allow) await W.give(u, see, t, p, { purpose: 'report' }); for (const [t, p] of deny) await W.give(u, ban, t, p, { purpose: 'report' }); return u; };
before(async () => {
  if (!W.url) return;
  // region V1 = store 7 (warehouses 70, 71) + store 9 (warehouse 90); store 8 (warehouse 80) stands in V2
  W.tree.branch[9] = { code: 'S9', path: 'V1' }; W.tree.warehouse[90] = { branchId: '9', branchCode: 'S9' };
  W.tree.orgUnit[1] = { code: 'V1', path: 'V1', branchIds: ['7', '9'], branchCodes: ['S7', 'S9'] }; W.tree.orgUnit[2] = { code: 'V2', path: 'V2', branchIds: ['8'], branchCodes: ['S8'] };
  see = await W.role('see', ['wst:read']); ban = await W.role('ban', ['!wst:read'], 'restriction');
});
after(async () => { await W.c?.end(); await db.destroy(); });

test('L-227: without a deny the answer is the one it always was', { skip }, async () => {
  assert.deepEqual(await scope(await person([['org_unit', 1], ['warehouse', 80]])), { all: false, branchIds: ['7', '9'], warehouseIds: ['80'], orgPaths: ['V1'] });
  assert.deepEqual(await scope(await person([])), EMPTY); assert.deepEqual(await scope(await person([['tenant', null]])), { all: true });
  assert.deepEqual(await allowedScope(W.auth(1, W.t1, 'staff', ['wst:read']), 'wst:read'), { all: true });
});

test('L-227: a deny removes its own place, in every combination of branch, warehouse and unit', { skip }, async () => {
  const cases = [
    ['deny a branch of the region', [['org_unit', 1], ['branch', 8]], [['branch', 7]], { branchIds: ['9', '8'], warehouseIds: [], orgPaths: [] }],
    ['deny another region', [['org_unit', 1]], [['org_unit', 2]], { branchIds: ['7', '9'], warehouseIds: [], orgPaths: ['V1'] }],
    ['deny the region, keep a store outside', [['org_unit', 1], ['branch', 8]], [['org_unit', 1]], { branchIds: ['8'], warehouseIds: [], orgPaths: [] }],
    ['deny a warehouse: its store cannot be listed any more', [['branch', 7], ['branch', 8]], [['warehouse', 70]], { branchIds: ['8'], warehouseIds: [], orgPaths: [] }],
    ['deny a warehouse, its neighbour stays', [['warehouse', 70], ['warehouse', 71]], [['warehouse', 70]], { branchIds: [], warehouseIds: ['71'], orgPaths: [] }],
    ['deny a branch: its warehouses go too', [['warehouse', 70], ['warehouse', 80]], [['branch', 7]], { branchIds: [], warehouseIds: ['80'], orgPaths: [] }],
    ['deny the unit: its warehouses go too', [['warehouse', 90], ['warehouse', 80]], [['org_unit', 1]], { branchIds: [], warehouseIds: ['80'], orgPaths: [] }],
    ['deny everywhere', [['org_unit', 1], ['branch', 8]], [['tenant', null]], { branchIds: [], warehouseIds: [], orgPaths: [] }],
  ];
  for (const [name, allow, deny, want] of cases) {
    const u = await person(allow, deny), got = await scope(u);
    assert.deepEqual(got, { all: false, ...want }, name);
    // Never wider than the decision taken for one record at that place.
    for (const w of got.warehouseIds) assert.equal((await authorizeScoped(W.auth(u), 'wst:read', { warehouseId: w, branchId: W.tree.warehouse[w].branchId, orgPath: W.tree.branch[W.tree.warehouse[w].branchId].path }, 'report')).allowed, true, name);
    for (const [w, x] of Object.entries(W.tree.warehouse)) if (got.branchIds.includes(x.branchId)) assert.equal((await authorizeScoped(W.auth(u), 'wst:read', { branchId: x.branchId, warehouseId: w, orgPath: W.tree.branch[x.branchId].path }, 'report')).allowed, true, `${name}: warehouse ${w}`);
  }
});

test('L-227: tenant-wide except one place cannot be carried by this result: refused, neither everything nor nothing', { skip }, async () => {
  await assert.rejects(scope(await person([['tenant', null]], [['branch', 8]])), (e) => e.code === ERROR_CODES.VALIDATION && /workspaceWhere/.test(e.message));
});

test('L-227: when the unit tree cannot answer the call fails and says why; an unrelated permission is not affected', { skip }, async () => {
  const notReady = (e) => e.code === 'NOT_READY' && e.details.reason === 'WS-SCOPE-SOURCE-UNAVAILABLE';
  const region = await person([['org_unit', 1]]), plain = await person([['branch', 7]]), wh = await person([['branch', 7], ['branch', 8]], [['warehouse', 70]]);
  W.tree.on = false;
  try {
    await assert.rejects(scope(region), notReady); await assert.rejects(scope(wh), notReady);
    assert.deepEqual((await scope(plain)).branchIds, ['7'], 'no tree needed');
  } finally { W.tree.on = true; }
  // a deny on a unit that is gone must not disappear; an allow on a unit that is gone grants nothing
  await assert.rejects(scope(await person([['branch', 7]], [['org_unit', 99]])), notReady);
  assert.deepEqual(await scope(await person([['org_unit', 99]])), EMPTY);
  // no source registered at all
  providePort(MASTERDATA, () => undefined, { replaces: 'the test tree' });
  await assert.rejects(scope(region), notReady); assert.deepEqual(await scope(region, 'wst:cost'), EMPTY);
});
