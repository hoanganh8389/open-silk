// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// WSF-1 (ADR-0024) — the installed web shell against the installed server, over the real routes: session, desk, seat switch, closing card. Rendered on the server side; no browser is started here.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

const installed = await import('@bizcity/testing').then((m) => m, () => null);
const skip = !installed ? 'the core packages are not installed in this folder (pnpm install)' : installed.testDbSkip();
const DAY = '2026-12-21', U = {};
let srv, db, K, S, R, h, render, t1, W, labels;
const transport = (who) => {
  const fetch = async (url, init) => { const r = await srv.app.inject({ method: init.method, url: String(url).replace('http://app', ''), headers: { ...init.headers, ...U[who].headers }, ...(init.body ? { payload: init.body } : {}) }); return new Response(r.payload, { status: r.statusCode, headers: { 'content-type': 'application/json' } }); };
  return S.workspaceTransport({}, { base: 'http://app', fetch });
};
const start = async (who) => {
  const s = S.createWorkspaceSession(transport(who), { businessDate: DAY }); labels ??= await S.loadShellCatalog(S.workspaceLabels(transport(who)), 'vi'); assert.ok(labels, 'a person who holds only seats can read the labels'); await s.setUser(U[who].userId); return s;
};
const html = (el) => render(h(S.I18nProvider, { locale: 'vi', initial: labels }, el)).replace(/<!-- -->/g, '');

before(async () => {
  if (skip) return;
  process.env.JWT_SECRET ??= 'workspace-app-test'.padEnd(48, 'x');
  W = await installed.freshDb('ws_app_ui', { loadMigrations: async () => (await import('../modules.mjs')).migrations });
  const { modules, migrations } = await import('../modules.mjs');
  K = await import('@bizcity/testing/workspace'); await import('../wiring.mjs'); S = await import('@bizcity/web-shell'); ({ createElement: h } = await import('react')); ({ renderToStaticMarkup: render } = await import('react-dom/server'));
  const { installModules } = await import('@bizcity/server'); assert.deepEqual((await installModules(modules, { by: 'test', connectionString: W.url })).errors, []);
  srv = await installed.testServer({ modules, migrations, workspace: true }); ({ db } = await import('@bizcity/platform/db/client'));
  t1 = await installed.addTenant(W.url, 'ui-a'); const { default: pg } = await import('pg'), c = new pg.Client({ connectionString: W.url }); await c.connect();
  await c.query(`INSERT INTO store_places (tenant_id, id, kind, parent_id, code, path) VALUES (${t1}, 7, 'branch', NULL, 'S7', 'S7'), (${t1}, 70, 'warehouse', 7, 'K1', 'S7\\K1')`);
  await c.query(`INSERT INTO store_orders (tenant_id, business_date, branch_id, warehouse_id, customer, amount, cost, created_by) VALUES (${t1}, '${DAY}', 7, 70, 'An', 123456, 60, 'user:900')`);
  await c.query(`INSERT INTO store_deliveries (tenant_id, business_date, branch_id, expected, received, cash) VALUES (${t1}, '${DAY}', 7, 1, 1, 123456)`); await c.end();
  for (const [name, role] of [['boss', 'owner'], ['dual', 'staff']]) U[name] = await installed.signIn(W.url, t1, { role, name });
  const keeper = await K.addSeatRole(W.url, t1, 'keeper', ['store:read']), lead = await K.addSeatRole(W.url, t1, 'lead', ['store:read', 'store:sign', 'store:reopen']);
  R = { keeper: (await K.giveSeat(W.url, t1, U.dual.userId, keeper, { type: 'warehouse', id: '70' })).seat, lead: (await K.giveSeat(W.url, t1, U.dual.userId, lead, { type: 'branch', id: '7' })).seat };
  await K.giveSeat(W.url, t1, U.dual.userId, lead, { type: 'branch', id: '7' }, { purpose: 'approve' });
  const sync = await srv.app.inject({ method: 'POST', url: '/api/v1/workspace/duties/sync', headers: { ...U.boss.headers, 'idempotency-key': 'ws-ui-sync-0001' }, payload: { businessDate: DAY } }); assert.equal(sync.statusCode, 200, sync.payload);
});
after(async () => { await srv?.close(); await db?.destroy().catch(() => {}); });

test('desk of the chosen seat drawn from real answers; switching seat changes the desk and closes an open card', { skip }, async () => {
  const s = await start('dual'); assert.equal(s.getState().phase, 'ready'); assert.equal(s.getState().seats.filter((x) => x.selectable).length, 2);
  await s.switchSeat(R.lead, 'till-1'); assert.deepEqual([s.getState().error, s.getState().desk?.key], [null, 'store.lead']); await s.loadBlock('sales');
  const out = html(h(S.WorkspaceDesk, { session: s })); assert.ok(out.includes('Bàn trưởng cửa hàng') && out.includes('Doanh số trong ngày'), 'labels come from the module'); assert.match(out, /123[.,]456/); assert.ok(out.includes('Đủ nguồn'));
  const q = await s.read('core.workspace.queue', { seat: R.lead }), item = q.items.find((x) => x.dutyType === 'store.close-day'); assert.ok(item?.dutyId, 'the closing block finds its duty by type');
  const card = s.handle(); await s.switchSeat(R.keeper); assert.equal(s.getState().desk.key, 'store.keeper'); assert.equal(card.live, false);
  await assert.rejects(card.run('core.duty.check', { id: item.dutyId, seat: R.lead }), (e) => S.reasonOf(e) === 'WS-SEAT-CHANGED'); s.close();
});
test('closing card: check, sign and reopen through the session, drawn at each step', { skip }, async () => {
  const s = await start('dual'); await s.switchSeat(R.lead); const id = (await s.read('core.workspace.queue', { seat: R.lead })).items.find((x) => x.dutyType === 'store.close-day').dutyId, card = s.handle();
  const draw = (d) => html(h(S.ClosingCard, { session: s, dutyId: id, initial: d }));
  assert.ok(draw(await s.read('core.duty.get', { id, seat: R.lead })).includes('Chưa kiểm')); const ready = await card.run('core.duty.check', { id, seat: R.lead }); assert.ok(draw(ready).includes('Sẵn sàng ký'));
  const signed = await card.run('core.duty.sign', { id, seat: R.lead, revision: ready.run.revision }); assert.equal(signed.state, 'signed'); assert.ok(draw(signed).includes('Đã ký'));
  assert.notEqual((await card.run('core.duty.reopen', { id, seat: R.lead, reason: 'count again' })).state, 'signed'); s.close();
});
