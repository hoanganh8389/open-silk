// [2026-12-01 05:21 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1 — nguồn đọc cho màn Chủ dữ liệu (docs/ui/CHU-DU-LIEU.md §4), chạy thật qua runAction:
//   core.authority.list (mọi trục, sắp theo mã) · core.authority.get + eventPrefix ⇒ pendingOutbox (đếm đúng như cổng kích hoạt; không gửi ⇒ null; tiền tố sai ⇒ VALIDATION)
//   · core.sync.quarantine theo trục (mọi bên phát) / theo một bên, kèm pageOwner, chỉ dòng chưa xử lý · quyền documents:read · AUTHORITY_ACTIONS đủ bảy action.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_chu_du_lieu_doc');
const A = await import('../dist/entity/authority.js');
const Q = await import('../dist/core/sync/receiver-actions.js');
const { configureInstance } = await import('../dist/core/instance.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

let t1, c;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'cdl-doc'); c = new pg.Client({ connectionString: url }); await c.connect();
  configureInstance('cake-1');
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance) VALUES ($1, 'partner', 'cake-1'), ($1, 'item', 'cake-1')", [t1]);
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance, epoch, state) VALUES ($1, 'warehouse', 'ketoan-1', 2, 'replica')", [t1]);
  const ev = (await c.query(`INSERT INTO event_outbox (id, seq, tenant_id, type, subject, source_module, actor_kind, actor_id)
    VALUES (gen_random_uuid(), nextval('event_outbox_seq_seq'), $1, 'catalog.item.changed', 'catalog.item:L1', 'catalog', 'user', 'user:1') RETURNING id`, [t1])).rows[0].id;
  await c.query("INSERT INTO event_deliveries (tenant_id, consumer, event_id, status) VALUES ($1, 'ketoan-1', $2, 'pending')", [t1, ev]);
  const q = (peer, id, reason, owner, resolved = false) => c.query(`INSERT INTO sync_quarantine (tenant_id, peer_instance, axis, remote_id, version, reason, page_owner, row_data, resolved_at, resolved_by, resolution)
    VALUES ($1, $2, 'warehouse', $3, 10, $4, $5, '{}', ${resolved ? "now(), 'sync', 'applied'" : 'NULL, NULL, NULL'})`, [t1, peer, id, reason, owner ? JSON.stringify(owner) : null]);
  await q('kiot-1', 'W1', 'NOT_OWNER', { instance: 'kiot-1', epoch: 3 });
  await q('ketoan-1', 'W2', 'STALE_EPOCH', { instance: 'ketoan-1', epoch: 1 });
  await q('ketoan-1', 'W3', 'NOT_OWNER', null, true);
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-cdl-${++k}` });
const xem = () => nguoi(t1, 2, 'documents:read');

test('core.authority.list: mọi trục, sắp theo mã, kèm mã bản cài; cần documents:read', { skip }, async () => {
  const r = (await goi(A.authorityListAction, {}, xem())).data;
  assert.equal(r.self, 'cake-1');
  assert.deepEqual(r.items.map((a) => [a.axis, a.ownerInstance, a.state, a.epoch]), [['item', 'cake-1', 'local', 1], ['partner', 'cake-1', 'local', 1], ['warehouse', 'ketoan-1', 'replica', 2]]);
  assert.equal(await ma(goi(A.authorityListAction, {}, nguoi(t1, 3))), 'FORBIDDEN');
});

test('core.authority.get + eventPrefix ⇒ pendingOutbox đếm đúng; không gửi ⇒ null; tiền tố sai ⇒ lỗi khuôn', { skip }, async () => {
  assert.equal((await goi(A.authorityGetAction, { axis: 'item', eventPrefix: 'catalog.item.' }, xem())).data.pendingOutbox, 1);
  assert.equal((await goi(A.authorityGetAction, { axis: 'item', eventPrefix: 'catalog.partner.' }, xem())).data.pendingOutbox, 0);
  assert.equal((await goi(A.authorityGetAction, { axis: 'item' }, xem())).data.pendingOutbox, null);
  assert.equal(await ma(goi(A.authorityGetAction, { axis: 'item', eventPrefix: "x'; --" }, xem())), 'ZOD', 'khuôn đầu vào (HTTP trả VALIDATION_ERROR)');
});

test('core.sync.quarantine: theo trục (mọi bên phát) / theo một bên; kèm pageOwner; chỉ dòng chưa xử lý', { skip }, async () => {
  const all = (await goi(Q.syncQuarantineAction, { axis: 'warehouse' }, xem())).data.items;
  assert.deepEqual(all.map((r) => [r.peer, r.remoteId, r.reason, r.pageOwner]), [['kiot-1', 'W1', 'NOT_OWNER', { instance: 'kiot-1', epoch: 3 }], ['ketoan-1', 'W2', 'STALE_EPOCH', { instance: 'ketoan-1', epoch: 1 }]]);
  const one = (await goi(Q.syncQuarantineAction, { axis: 'warehouse', peer: 'ketoan-1' }, xem())).data.items;
  assert.deepEqual(one.map((r) => r.remoteId), ['W2']);
  assert.equal((await goi(Q.syncQuarantineAction, { axis: 'warehouse', limit: 1 }, xem())).data.items.length, 1);
  assert.equal(await ma(goi(Q.syncQuarantineAction, { axis: 'warehouse' }, nguoi(t1, 3))), 'FORBIDDEN');
});

// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — thêm decline, reissue, pairing (mười action)
test('AUTHORITY_ACTIONS đủ mười một action (S004-DM-4a thêm records); action ghi + action xem mã đều đóng với trợ lý', () => {
  assert.deepEqual(A.AUTHORITY_ACTIONS.map((d) => d.id).sort(), ['core.authority.accept', 'core.authority.activate', 'core.authority.cancel', 'core.authority.decline', 'core.authority.follow', 'core.authority.freeze', 'core.authority.get', 'core.authority.list', 'core.authority.pairing', 'core.authority.records', 'core.authority.reissue']);
  assert.deepEqual([A.authorityPairingAction.expose.mcp, A.authorityPairingAction.expose.ai], [false, 'deny'], 'xem mã ghép không mở cho trợ lý');
  for (const d of A.AUTHORITY_ACTIONS.filter((x) => x.effect === 'write')) assert.deepEqual([d.expose.mcp, d.expose.ai], [false, 'deny'], d.id);
  assert.deepEqual(Q.SYNC_RECEIVER_ACTIONS.map((d) => d.id), ['core.sync.quarantine']);
});
