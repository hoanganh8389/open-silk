// [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 — qua HTTP với core.sync.peers.list THẬT (#217): action-client ⇒ Fastify ⇒ authPlugin ⇒ Postgres,
//   máy chủ cục bộ đóng vai đích (một đích nhận, một đích hỏng). Bỏ qua khi lõi chưa có action (trước khi #217 vào main) — không giả lõi.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip as skipDb } from '../../platform/test/_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-ui-peers';
const url = await csdlMoi('oc_t_lien_ket_ui'); // trước mọi mã dist (mã đọc DATABASE_URL lúc nạp)
const M = await import('../dist/sync-peers-model.js');
const V = await import('../dist/sync-peers.js');
const r = (el) => renderToStaticMarkup(el);
const MB = await import('../../platform/dist/core/sync-mailbox.js');
const coAction = !!MB.syncPeersListAction;
// [2026-12-02 11:44 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát — gắn thêm core.sync.reconcile.* (#234) như app thật
const RA = await import('../../platform/dist/core/sync/reconcile-actions.js');
const built = url && coAction ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp({ extraActions: [...MB.SYNC_MAILBOX_ACTIONS, ...RA.SYNC_RECONCILE_ACTIONS] }); })() : null;
let srv;
after(async () => { await built?.app.close(); await built?.db.destroy(); if (srv) await new Promise((ok) => srv.close(ok)); });

test('qua HTTP: core.sync.peers.list thật ⇒ trạng thái đúng (đang nối / lỗi kho khoá / chỉ nhận); màn vẽ được; không lộ bí mật', { skip: !coAction ? 'lõi chưa có core.sync.peers.list (#217)' : skipDb }, async () => {
  const W = await import('../../platform/dist/core/sync-wire.js');
  const P2 = await import('../../platform/dist/core/peer-delivery.js');
  const S = await import('../../platform/dist/core/sync-inbound.js');
  const { emitEvent } = await import('../../platform/dist/core/events.js');
  srv = http.createServer((req, res) => { let raw = ''; req.on('data', (d) => { raw += d; }); req.on('end', () => { const env = JSON.parse(raw);
    res.writeHead(202, { 'content-type': 'application/json' }); res.end(JSON.stringify({ contract: 'bizcity_sync@1', kind: 'delivery', eventId: env.event.id, source: env.event.source.instance, target: env.target, bodyHash: W.bodyHash(env.event), receivedAt: new Date().toISOString(), inbox: 'received' })); }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const SECRET = 'bi-mat-ui-khong-duoc-lo-0001';
  P2.registerPeer({ instance: 'ui-ke-toan', url: `${base}/kt`, on: ['ui.lk.da-tao'], lane: { baseDelayMs: 10, maxDelayMs: 20 }, key: async () => ({ keyId: 'g1', secret: SECRET }) });
  P2.registerPeer({ instance: 'ui-kho-hong', url: `${base}/kh`, on: ['ui.kh.da-tao'], key: async () => { throw new Error('vault://bi-mat'); } });
  S.registerPeerSource({ instance: 'ui-pos', on: ['ui.pos.da-tao'], keys: async () => ({ active: { kp: 'khoa-pos-ui-0001' } }) });
  await built.db.transaction().execute((trx) => emitEvent(trx, { tenantId: built.tenantId, type: 'ui.lk.da-tao', subject: 'ui.doc:1', source: 'ui', data: {}, actor: { kind: 'system', id: 'ui' } }));
  for (let n = 0; n < 3; n++) await P2.dispatchPeersOnce();

  const { createHttpCall } = await import('../dist/action-client.js');
  const fetchVia = async (u, init = {}) => { const x = await built.app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: x.statusCode, ok: x.statusCode < 400, json: async () => x.json() }; };
  const call = createHttpCall(built.routes, { fetch: fetchVia, headers: () => ({ 'x-api-key': built.key }) });
  const list = await call('core.sync.peers.list', {});
  const one = (i) => list.peers.find((p) => p.instance === i);
  assert.equal(M.peerStatus(one('ui-ke-toan')).label, 'Đang nối', 'gói đã có biên nhận khớp');
  assert.equal(M.peerStatus(one('ui-kho-hong')).detail, 'Không đọc được khoá kết nối ở kho bí mật');
  assert.equal(M.peerStatus(one('ui-pos')).label, 'Chỉ nhận');
  assert.deepEqual(M.laneRows(one('ui-pos').lane), []);
  assert.ok(M.laneRows(one('ui-ke-toan').lane).some((x) => x.key === 'maxAttempts'));
  const html = r(h(V.LinkedAppsScreen, { call, initial: list, initialAuthority: [] }));
  assert.match(html, /data-peer="ui-ke-toan" data-status="ok"/); assert.match(html, /data-peer="ui-kho-hong" data-status="error"/);
  for (const bi of [SECRET, 'khoa-pos-ui-0001', 'vault://']) assert.ok(!JSON.stringify(list).includes(bi) && !html.includes(bi), `không lộ ${bi}`);
});

// [2026-12-02 10:56 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 — Tạm dừng / Chạy lại / Thử kết nối QUA HTTP thật (#218, #229): đúng lời gọi màn gửi,
//   kết quả đọc bằng chính hàm thuần của màn (peerStatus / peerRowActions / pingLine). Chạy sau ca trên (dùng chung bản cài đã khai).
test('qua HTTP: tạm dừng (có lý do) ⇒ danh sách "Tạm dừng" + chỉ còn Chạy lại; chạy lại ⇒ hết; thử kết nối kho khoá hỏng ⇒ ok=false chặng key', { skip: !coAction ? 'lõi chưa có core.sync.peers.list' : skipDb }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fetchVia = async (u, init = {}) => { const x = await built.app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: x.statusCode, ok: x.statusCode < 400, json: async () => x.json() }; };
  const call = createHttpCall(built.routes, { fetch: fetchVia, headers: () => ({ 'x-api-key': built.key }) });
  const one = async (i) => (await call('core.sync.peers.list', {})).peers.find((p) => p.instance === i);
  await assert.rejects(call('core.sync.peers.pause', { peer: 'ui-ke-toan', reason: 'ab' }), (e) => e.code === 'VALIDATION_ERROR', 'lý do < 3 ký tự bị lõi chặn (màn chặn trước bằng pauseReasonError)');
  const p = await call('core.sync.peers.pause', { peer: 'ui-ke-toan', reason: 'bảo trì máy' });
  assert.equal(p.changed, true);
  const dung = await one('ui-ke-toan');
  assert.equal(M.peerStatus(dung).label, 'Tạm dừng'); assert.match(M.peerStatus(dung).detail, /bảo trì máy/);
  assert.deepEqual(M.peerRowActions(dung), { test: false, pause: false, resume: true });
  assert.equal((await call('core.sync.peers.resume', { peer: 'ui-ke-toan' })).changed, true);
  assert.equal((await one('ui-ke-toan')).paused, null);
  await assert.rejects(call('core.sync.peers.pause', { peer: 'ui-pos', reason: 'không gửi tới' }), (e) => e.code === 'NOT_FOUND', 'bản cài chỉ nhận ⇒ không tạm dừng được (màn cũng không hiện nút)');
  const ping = await call('core.sync.peers.test', { peer: 'ui-kho-hong' });
  assert.deepEqual([ping.ok, ping.stage], [false, 'key'], 'lỗi kết nối là KẾT QUẢ 200, không phải lỗi gọi');
  assert.match(M.pingLine(ping).title, /khoá/);
  assert.ok(!JSON.stringify(ping).includes('vault://'), 'không lộ đường kho bí mật');
});

// [2026-12-02 11:44 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát — QUA HTTP thật (#234): hai nguồn digest (một trả 2 dòng bản chiếu chưa có ⇒ lệch, một ném ⇒ lỗi chặng fetch);
//   reconcile.list hiện lần chạy cuối; màn tính ô số bằng chính reconcileSummary.
test('qua HTTP: đối soát — lệch nêu số dòng thiếu, nguồn hỏng ⇒ chặng fetch, list giữ lần chạy cuối ⇒ ô số "khớp 0 / 2"', { skip: !coAction ? 'lõi chưa có core.sync.peers.list' : skipDb }, async () => {
  const R = await import('../../platform/dist/core/sync/reconcile.js');
  R.registerDigestSource({ peer: 'ui-pos', axis: 'item', digest: async () => [{ id: 'm-1', version: 1 }, { id: 'm-2', version: 1 }] });
  R.registerDigestSource({ peer: 'ui-pos', axis: 'partner', digest: async () => { throw new Error('chủ không trả lời'); } });
  const { createHttpCall } = await import('../dist/action-client.js');
  const fetchVia = async (u, init = {}) => { const x = await built.app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body }); return { status: x.statusCode, ok: x.statusCode < 400, json: async () => x.json() }; };
  const call = createHttpCall(built.routes, { fetch: fetchVia, headers: () => ({ 'x-api-key': built.key }) });
  assert.deepEqual((await call('core.sync.reconcile.list', {})).items.map((i) => [i.axis, i.last]), [['item', null], ['partner', null]], 'chưa chạy lần nào');
  const lech = await call('core.sync.reconcile.run', { peer: 'ui-pos', axis: 'item' });
  assert.deepEqual([lech.status, lech.counts.missing], ['mismatch', 2]);
  assert.match(M.reconcileLine(lech, 'Mặt hàng').title, /lệch 2 dòng/);
  const hong = await call('core.sync.reconcile.run', { peer: 'ui-pos', axis: 'partner' });
  assert.deepEqual([hong.status, hong.stage], ['error', 'fetch']);
  const sau = (await call('core.sync.reconcile.list', {})).items;
  const s = M.reconcileSummary(sau, { item: 'Mặt hàng', partner: 'Khách' });
  assert.deepEqual([s.ran, s.match], [2, 0]);
  assert.deepEqual(s.mismatched.map((m) => [m.label, m.rows, m.error]), [['Mặt hàng', 2, false], ['Khách', null, true]]);
  const html = r(h(V.LinkedAppsScreen, { call, initial: await call('core.sync.peers.list', {}), initialAuthority: [], initialReconcile: sau, axisLabels: { item: 'Mặt hàng', partner: 'Khách' } }));
  assert.ok(html.includes('Đối soát gần nhất</small><b class="bz-peer-bad">khớp 0 / 2</b><span>lệch: Mặt hàng (2 dòng), Khách (lỗi)'), 'ô số thứ năm');
  assert.match(html, /data-peer="ui-pos"[\s\S]*?>Đối soát ngay<\/button>/);
});
