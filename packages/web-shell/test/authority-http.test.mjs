// [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — màn Chủ dữ liệu QUA HTTP thật: action-client của web-shell ⇒ Fastify (inject) ⇒ authPlugin ⇒ mountActions
//   (AUTHORITY_ACTIONS + SYNC_RECEIVER_ACTIONS) ⇒ Postgres. Gửi đúng các lời gọi màn gửi (cùng khuôn đầu vào) và dùng chính hàm thuần của màn để quyết định:
//   danh sách ⇒ đọc trục + pendingOutbox ⇒ đóng băng ⇒ huỷ chuyển; bản chiếu bị cách ly ⇒ followSuggestion ⇒ theo chủ mới; lỗi CONFLICT ra câu đúng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg'); // web-shell không phụ thuộc pg — mượn của gói lõi trong repo
const url = await csdlMoi('oc_t_chu_du_lieu_http');
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { AUTHORITY_ACTIONS } = await import('../../platform/dist/entity/authority.js');
const { SYNC_RECEIVER_ACTIONS } = await import('../../platform/dist/core/sync/receiver-actions.js');
const { configureInstance } = await import('../../platform/dist/core/instance.js');
const { createHttpCall } = await import('../dist/action-client.js');
const m = await import('../dist/authority-model.js');

const built = url ? await buildViDuApp({ extraActions: [...AUTHORITY_ACTIONS, ...SYNC_RECEIVER_ACTIONS] }) : null;
const c = url ? new pg.Client({ connectionString: url }) : null;
after(async () => { await c?.end(); await built?.app.close(); await built?.db.destroy(); });

const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};
const call = () => createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
const loi = async (p) => { try { await p; return null; } catch (e) { return e; } };

test('qua HTTP: danh sách ⇒ đọc trục (+ gói chờ gửi) ⇒ đóng băng ⇒ huỷ chuyển — cùng lời gọi màn gửi, cùng hàm thuần màn dùng', { skip }, async () => {
  await c.connect();
  configureInstance('cake-tiem-banh-a');
  const t = built.tenantId;
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance) VALUES ($1, 'item', 'cake-tiem-banh-a')", [t]);
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, 'supplier', 'kiot-q1', 4, 'replica')", [t]);
  const k = call();

  const list = await k('core.authority.list', {});
  assert.deepEqual(m.mergeAxes([{ axis: 'item', label: 'Mặt hàng' }], list.items).map((d) => d.axis), ['item', 'supplier']);
  const g = await k('core.authority.get', { axis: 'item', eventPrefix: 'catalog.item.' });
  assert.equal(m.rowKind(g), 'own'); assert.equal(g.pendingOutbox, 0);
  assert.deepEqual(m.rowActions(m.rowKind(g), true), { freeze: true, cancel: false });

  // [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — đóng băng trả mã ghép 4 số; màn đọc lại mã (pairing), cấp mã mới (reissue); giverView từ offer thật
  const fz = await k('core.authority.freeze', { axis: 'item', to: 'kt-tiem-banh-a', reason: 'Kế toán quản lý danh mục' });
  assert.match(fz.pairingToken, /^[0-9]{4}$/);
  assert.equal(fz.offer.role, 'giver');
  const v = m.giverView(fz.offer);
  assert.deepEqual([v.step, v.showCode, v.canReissue, v.title], [2, true, true, 'Chờ kt-tiem-banh-a đồng ý']);
  const pg1 = await k('core.authority.pairing', { axis: 'item' });
  assert.equal(pg1.pairingToken, fz.pairingToken, 'tải lại trang ⇒ hiện lại đúng mã');
  const re = await k('core.authority.reissue', { axis: 'item' });
  assert.match(re.pairingToken, /^[0-9]{4}$/);
  assert.equal((await k('core.authority.pairing', { axis: 'item' })).pairingToken, re.pairingToken, 'mã mới thay mã cũ');
  assert.equal((await k('core.authority.get', { axis: 'item' })).offer.role, 'giver');
  // bên nhận không có lời mời ⇒ accept bị từ chối, câu cho người đúng
  const kh = await loi(k('core.authority.accept', { axis: 'supplier', pairingToken: '0000' }));
  assert.equal(kh?.code, 'CONFLICT'); assert.ok(m.authorityError(kh).message.length > 0);
  const g2 = await k('core.authority.get', { axis: 'item' });
  assert.equal(m.rowKind(g2), 'transferring');
  assert.equal(m.transferTarget(g2.history), 'kt-tiem-banh-a');
  assert.deepEqual(m.historyLines(g2.history).slice(0, 2).map((l) => l.title), ['Cấp mã ghép mới', 'Đóng băng → kt-tiem-banh-a'], 'mọi bước lõi ghi đều ra câu đọc được (không hiện nguyên mã)');

  // đóng băng lần nữa ⇒ CONFLICT NOT_LOCAL ⇒ câu cho người đúng
  const e = await loi(k('core.authority.freeze', { axis: 'item', to: 'kt-tiem-banh-a' }));
  assert.equal(e?.code, 'CONFLICT');
  assert.equal(m.authorityError(e).message, 'Bản cài này không đang là chủ của trục.');

  await k('core.authority.cancel', { axis: 'item' });
  const sau = await k('core.authority.get', { axis: 'item' });
  assert.ok(!sau.offer || sau.offer.status === 'withdrawn', 'huỷ chuyển ⇒ lời mời rút lại');
  assert.equal(m.rowKind(await k('core.authority.get', { axis: 'item' })), 'own');
});

// [2026-12-03 08:37 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP KG (L-62) — VẼ màn Chủ dữ liệu từ đúng dữ liệu máy chủ trả (kiem-man KG-1: mỗi màn có test HTTP)
test('qua HTTP ⇒ VẼ DataAuthorityScreen: mỗi trục máy chủ biết một dòng, loại dòng = rowKind của đúng bản ghi .get', { skip }, async () => {
  const { createElement: h } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { DataAuthorityScreen } = await import('../dist/authority-screen.js');
  const k = call();
  const list = await k('core.authority.list', {});
  assert.ok(list.items.length >= 2, 'ca trước đã khai item + supplier');
  const initial = {}; for (const it of list.items) initial[it.axis] = { data: await k('core.authority.get', { axis: it.axis }) };
  const html = renderToStaticMarkup(h(DataAuthorityScreen, { axes: [{ axis: 'item', label: 'Mặt hàng' }], peers: [], canWrite: true, call: k, initial, initialListed: list.items }));
  for (const it of list.items) {
    const tr = new RegExp(`<tr[^>]*data-axis="${it.axis}"[^>]*>`).exec(html);
    assert.ok(tr, `có dòng ${it.axis}`);
    assert.match(tr[0], new RegExp(`data-kind="${m.rowKind(initial[it.axis].data)}"`), `loại dòng ${it.axis}`);
  }
  assert.match(html, /Mặt hàng/);
});

test('qua HTTP: bản chiếu bị cách ly ⇒ followSuggestion từ core.sync.quarantine ⇒ core.authority.follow; epoch không vượt ⇒ câu EPOCH_NOT_AHEAD', { skip }, async () => {
  const t = built.tenantId;
  const q = (id, owner, epoch) => c.query(`INSERT INTO sync_quarantine (tenant_id, peer_instance, axis, remote_id, version, reason, page_owner, row_data)
    VALUES ($1, 'kt-tiem-banh-a', 'supplier', $2, 1, 'NOT_OWNER', $3, '{}')`, [t, id, JSON.stringify({ instance: owner, epoch })]);
  await q('S1', 'kt-tiem-banh-a', 5); await q('S2', 'kt-tiem-banh-a', 5);
  const k = call();
  const g = await k('core.authority.get', { axis: 'supplier' });
  assert.equal(m.rowKind(g), 'replica');
  const sg = m.followSuggestion(g, (await k('core.sync.quarantine', { axis: 'supplier' })).items);
  assert.deepEqual([sg.to, sg.ownerEpoch, sg.count], ['kt-tiem-banh-a', 5, 2]);

  const cu = await loi(k('core.authority.follow', { axis: 'supplier', to: sg.to, ownerEpoch: 4 }));
  assert.equal(m.authorityError(cu).message, 'Epoch của bên nhận không mới hơn epoch ở đây.');

  await k('core.authority.follow', { axis: 'supplier', to: sg.to, ownerEpoch: sg.ownerEpoch, reason: 'Kiot giao danh mục NCC cho kế toán' });
  const g2 = await k('core.authority.get', { axis: 'supplier' });
  assert.deepEqual([g2.authority.ownerInstance, g2.authority.epoch, g2.authority.state], ['kt-tiem-banh-a', 5, 'replica']);
  assert.equal(m.followSuggestion(g2, (await k('core.sync.quarantine', { axis: 'supplier' })).items), null, 'đã theo ⇒ hết đề xuất');
});

// [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — bước 3 qua HTTP thật (#189): trục khai bằng defineAxis ⇒ list.axes ⇒ records (theo trang) ⇒ tệp ⇒ proposeMapping
test('qua HTTP: trục defineAxis hiện ở danh sách với tên + đếm; records đọc theo trang thành tệp hợp lệ; proposeMapping + mappingResult ra cặp', { skip }, async () => {
  const { defineAxis } = await import('../../platform/dist/core/axes.js');
  const { proposeMapping } = await import('../../contracts/dist/index.js');
  const { loadAllRecords } = await import('../dist/authority-mapping.js');
  const ITEMS = [{ id: '12', code: 'BM-001', kind: null, name: 'Bánh mì bơ tỏi' }, { id: '13', code: 'BM-002', kind: null, name: 'Bánh mì hoa cúc' }, { id: '188', code: 'BM-TIRA', kind: null, name: 'Tiramisu' }];
  defineAxis({ axis: 'thu_ban_ghi', label: 'Bánh (thử)', module: 'vidu', entityType: 'thu_ban_ghi', eventPrefix: null,
    async records(_tx, _t, { cursor, limit }) { const from = cursor ? Number(cursor) : 0; const items = ITEMS.slice(from, from + Math.min(limit, 2)); const next = from + items.length; return { items, nextCursor: next < ITEMS.length ? String(next) : null }; },
    async count() { return ITEMS.length; } });
  const k = call();
  const l = await k('core.authority.list', {});
  const ax = m.mergeAxes([], l.items, l.axes).find((d) => d.axis === 'thu_ban_ghi');
  assert.deepEqual([ax?.label, ax?.entityType, ax?.hasRecords, ax?.count], ['Bánh (thử)', 'thu_ban_ghi', true, 3]);
  const file = await loadAllRecords(k, 'thu_ban_ghi');
  assert.deepEqual([file.items.length, file.instance, file.entityType], [3, 'cake-tiem-banh-a', 'thu_ban_ghi'], 'đọc đủ hai trang');
  const chk = m.checkRecordsFile(file, { axis: 'thu_ban_ghi', instance: 'cake-tiem-banh-a' });
  assert.equal(chk.ok, true);
  const remote = [{ id: '5104', code: 'BM-001' }, { id: '5105', code: 'BM-002' }, { id: '7000', code: 'MOI' }];
  const p = proposeMapping(file.items.map((r) => ({ id: r.id, code: r.code })), remote);
  assert.deepEqual(m.mappingResult(p, {}).pairs, [{ localId: '12', remoteId: '5104' }, { localId: '13', remoteId: '5105' }]);
  const e = await loi(k('core.authority.records', { axis: 'chua_khai' }));
  assert.equal(e?.code, 'NOT_FOUND', 'trục chưa khai ⇒ NOT_FOUND');
});

// [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — qua HTTP: lời mời tới bản cài CHƯA nối ⇒ delivery no_route ⇒ màn nói "sẽ không tới", nút Mở Kết nối.
//   Lõi chưa trả `delivery` (trước khi lane T #214 vào main) ⇒ SKIP có lý do, không giả lõi.
test('qua HTTP: lời mời tới bản cài chưa nối ⇒ delivery no_route ⇒ deliveryView "sẽ không tới" + Mở Kết nối', { skip }, async (t) => {
  configureInstance('cake-tiem-banh-a');
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance) VALUES ($1, 'uom', 'cake-tiem-banh-a') ON CONFLICT DO NOTHING", [built.tenantId]);
  const k = call();
  await k('core.authority.freeze', { axis: 'uom', to: 'kho-chua-noi', reason: 'thử lời mời không có đường' });
  const g = await k('core.authority.get', { axis: 'uom' });
  if (!('delivery' in g)) { t.skip('lõi chưa trả delivery ở core.authority.get (#214)'); await k('core.authority.cancel', { axis: 'uom' }); return; }
  assert.equal(g.delivery.state, 'no_route');
  const v = m.deliveryView(g.delivery, 'giver', g.offer.to);
  assert.deepEqual([v.tone, v.go, v.title], ['bad', 'connect', 'Lời mời sẽ không tới kho-chua-noi']);
  const row = (await k('core.authority.list', {})).items.find((x) => x.axis === 'uom');
  assert.equal(row.delivery.state, 'no_route', 'danh sách cũng có delivery (nhãn "lời mời chưa tới bên kia")');
  await k('core.authority.cancel', { axis: 'uom' });
});
