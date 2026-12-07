// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — defineAxis chạy thật: khai sai bị chặn lúc nạp, một trục một chủ khai · core.authority.records theo trang
//   (kèm axis, instance, at, entityType; dòng sai khuôn của app ⇒ lỗi rõ; trục chưa khai / không có records ⇒ lỗi có lý do) · list trả `axes` kể cả trục chưa có dòng
//   chủ dữ liệu · get tự lấy tiền tố sự kiện của trục ⇒ pendingOutbox · activate lấy eventPrefix / entityType từ khai báo, gửi lệch ⇒ lỗi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_define_axis');
const { defineAxis, getAxis, listAxes } = await import('../dist/core/axes.js');
const A = await import('../dist/entity/authority.js');
const { configureInstance } = await import('../dist/core/instance.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

// 25 bản ghi giả của trục item (app thật đọc từ bảng của mình); cursor = vị trí
const ITEMS = Array.from({ length: 25 }, (_, i) => ({ id: `I${String(i).padStart(3, '0')}`, code: `SP-${i}`, kind: i % 2 ? 'hang' : 'dich-vu', name: `Mặt hàng ${i}` }));
const itemAxis = defineAxis({
  axis: 'item', label: 'Mặt hàng', module: 'catalog', entityType: 'item', eventPrefix: 'catalog.item.',
  async records(_tx, _t, { cursor, limit }) { const at = Number(cursor ?? 0); const items = ITEMS.slice(at, at + limit); return { items, nextCursor: at + limit < ITEMS.length ? String(at + limit) : null }; },
  async count() { return ITEMS.length; },
});
defineAxis({ axis: 'uom', label: 'Đơn vị tính', module: 'catalog', entityType: 'uom', eventPrefix: null });
defineAxis({ axis: 'bad_rows', label: 'Hỏng', module: 'thu', entityType: 'thu_x', eventPrefix: null, async records() { return { items: [{ id: 'x', code: '', kind: null, name: 'n' }], nextCursor: null }; } });

let t1, c;
before(async () => {
  if (!url) return;
  configureInstance('cake-1');
  t1 = await themDonVi(url, 'define-axis'); c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query("INSERT INTO data_authority (tenant_id, axis, owner_instance) VALUES ($1, 'item', 'cake-1')", [t1]);
  const ev = (await c.query(`INSERT INTO event_outbox (id, seq, tenant_id, type, subject, source_module, actor_kind, actor_id)
    VALUES (gen_random_uuid(), nextval('event_outbox_seq_seq'), $1, 'catalog.item.changed', 'catalog.item:I1', 'catalog', 'user', 'user:1') RETURNING id`, [t1])).rows[0].id;
  await c.query("INSERT INTO event_deliveries (tenant_id, consumer, event_id, status) VALUES ($1, 'ketoan-1', $2, 'pending')", [t1, ev]);
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-ax-${++k}`, idempotencyKey: `ax-khoa-${String(k).padStart(4, '0')}` });
const xem = () => nguoi(t1, 2, 'documents:read');
const qtri = () => nguoi(t1, 1, 'documents:read', 'settings:write');

test('defineAxis: khai sai bị chặn lúc nạp; khai lại cùng đối tượng vô hại; trục trùng mã của module khác ⇒ lỗi', () => {
  assert.throws(() => defineAxis({ axis: 'Item', label: 'x', module: 'm', entityType: 'm_x', eventPrefix: null }), /mã trục/);
  assert.throws(() => defineAxis({ axis: 'kho', label: ' ', module: 'm', entityType: 'm_x', eventPrefix: null }), /label/);
  assert.throws(() => defineAxis({ axis: 'kho', label: 'Kho', module: 'm', entityType: 'm_x', eventPrefix: 'catalog.kho' }), /eventPrefix/);
  // [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] L-102 — entityType là khoá entity_links: không dấu chấm (trước đây activate nhận rồi hỏng giữa giao dịch)
  assert.throws(() => defineAxis({ axis: 'kho', label: 'Kho', module: 'm', entityType: 'catalog.kho', eventPrefix: null }), /entityType/);
  assert.equal(defineAxis(itemAxis), itemAxis);
  assert.throws(() => defineAxis({ ...itemAxis, module: 'hrm' }), /đã do module catalog khai/);
  assert.equal(getAxis('item').entityType, 'item');
  assert.deepEqual(listAxes().map((d) => d.axis), ['bad_rows', 'item', 'uom']);
});

test('core.authority.records: theo trang, kèm axis/instance/at/entityType; dòng sai khuôn ⇒ lỗi rõ; chưa khai / không có records ⇒ lỗi có lý do', { skip }, async () => {
  const p1 = (await goi(A.authorityRecordsAction, { axis: 'item', limit: 10 }, xem())).data;
  assert.deepEqual([p1.axis, p1.instance, p1.entityType, p1.items.length, p1.nextCursor], ['item', 'cake-1', 'item', 10, '10']);
  assert.ok(!Number.isNaN(Date.parse(p1.at)));
  assert.deepEqual(p1.items[1], { id: 'I001', code: 'SP-1', kind: 'hang', name: 'Mặt hàng 1' });
  const p3 = (await goi(A.authorityRecordsAction, { axis: 'item', limit: 10, cursor: '20' }, xem())).data;
  assert.deepEqual([p3.items.length, p3.nextCursor], [5, null]);
  assert.equal((await goi(A.authorityRecordsAction, { axis: 'item' }, xem())).data.items.length, 25, 'mặc định một trang tới 10 000');
  assert.equal(await ma(goi(A.authorityRecordsAction, { axis: 'partner' }, xem())), 'NOT_FOUND');
  const no = await goi(A.authorityRecordsAction, { axis: 'uom' }, xem()).catch((e) => e);
  assert.equal(no.details?.reason, 'AXIS_NO_RECORDS');
  await assert.rejects(goi(A.authorityRecordsAction, { axis: 'bad_rows' }, xem()), /dòng 1 sai khuôn/);
  assert.equal(await ma(goi(A.authorityRecordsAction, { axis: 'item', limit: 10_001 }, xem())), 'ZOD');
  assert.equal(await ma(goi(A.authorityRecordsAction, { axis: 'item' }, nguoi(t1, 3))), 'FORBIDDEN');
});

test('list trả axes (kể cả trục chưa có dòng chủ dữ liệu, kèm số bản ghi); get tự lấy tiền tố sự kiện ⇒ pendingOutbox', { skip }, async () => {
  const l = (await goi(A.authorityListAction, {}, xem())).data;
  assert.deepEqual(l.items.map((a) => a.axis), ['item']);
  assert.deepEqual(l.axes.find((a) => a.axis === 'item'), { axis: 'item', label: 'Mặt hàng', module: 'catalog', entityType: 'item', eventPrefix: 'catalog.item.', hasRecords: true, count: 25 });
  assert.deepEqual(l.axes.find((a) => a.axis === 'uom'), { axis: 'uom', label: 'Đơn vị tính', module: 'catalog', entityType: 'uom', eventPrefix: null, hasRecords: false, count: null });
  const g = (await goi(A.authorityGetAction, { axis: 'item' }, xem())).data;
  assert.deepEqual([g.pendingOutbox, g.axisDef.entityType], [1, 'item'], 'không gửi eventPrefix vẫn đếm được');
  assert.equal((await goi(A.authorityGetAction, { axis: 'uom' }, xem())).data.pendingOutbox, null, 'trục không phát sự kiện ⇒ null');
});

test('activate lấy eventPrefix / entityType từ defineAxis; gửi lệch ⇒ lỗi; vẫn cần bên kia đồng ý', { skip }, async () => {
  await goi(A.authorityFreezeAction, { axis: 'item', to: 'ketoan-1' }, qtri());
  await c.query("UPDATE data_authority SET offer = offer || '{\"status\":\"confirmed\",\"peerEpoch\":2}'::jsonb WHERE tenant_id = $1 AND axis = 'item'", [t1]);
  assert.equal(await ma(goi(A.authorityActivateAction, { axis: 'item', entityType: 'khac', pairs: [] }, qtri())), 'VALIDATION_ERROR');
  assert.equal(await ma(goi(A.authorityActivateAction, { axis: 'item', entityType: 'catalog.item', pairs: [] }, qtri())), 'ZOD', 'L-102: chặn ở cổng đầu vào');
  assert.equal(await ma(goi(A.authorityActivateAction, { axis: 'item', eventPrefix: null, pairs: [] }, qtri())), 'VALIDATION_ERROR', 'trục khai có phát sự kiện, gửi null ⇒ lệch');
  const e = await goi(A.authorityActivateAction, { axis: 'item', pairs: [{ localId: 'I001', remoteCode: 'SP-1' }] }, qtri()).catch((x) => x);
  assert.equal(e.details?.reason, 'OUTBOX_NOT_DRAINED', 'tiền tố lấy từ khai báo ⇒ cổng outbox chặn đúng');
  await c.query("UPDATE event_deliveries SET status = 'done', done_at = now() WHERE tenant_id = $1", [t1]);
  const r = (await goi(A.authorityActivateAction, { axis: 'item', pairs: [{ localId: 'I001', remoteCode: 'SP-1' }] }, qtri())).data;
  assert.deepEqual([r.state, r.epoch, r.links], ['replica', 2, 1]);
  assert.equal((await c.query("SELECT entity_type FROM entity_links WHERE tenant_id = $1 AND local_id = 'I001'", [t1])).rows[0].entity_type, 'item', 'entityType từ khai báo');
});
