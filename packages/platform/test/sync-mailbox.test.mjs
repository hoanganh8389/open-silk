// [2026-11-30 10:05 PM Johnny Chu - Chu Hoàng Anh] S002-4e phần 2 — hộp thư kết nối (mockup k4, k5) trên Postgres thật: quyền sync:manage / sync:quarantine,
//   thư mục tách vận chuyển / nghiệp vụ, mở một gói (che trường nhạy cảm, hai biên nhận, bản cách ly), thử lại, mở lại từ cách ly bắt buộc lý do + bằng chứng,
//   không mở lại được bản khác nội dung, đơn vị khác không thấy. Gói vào sổ qua đúng điểm nhận đã ký; bản cài gửi là *fixture*.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-nhan';
const url = await csdlMoi('oc_t_sync_hop_thu');
const S = await import('../dist/core/sync-inbound.js');
const X = await import('../dist/core/sync-inbox.js');
const W = await import('../dist/core/sync-wire.js');
const M = await import('../dist/core/sync-mailbox.js');
const { PERMISSIONS, isKnownPermission, listModulePermissions } = await import('../dist/core/auth.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const K = 'khoa-cap-0001';
S.registerPeerSource({ instance: 'oc-gui', on: ['thu.don.da-tao', 'thu.cach-ly.da-tao', 'thu.hong.da-tao'], keys: async () => ({ active: { k: K } }) });
let choQua = false;
X.registerInboxHandler({ type: 'thu.don.da-tao', module: 'thu', async handle() { return { outcome: 'posted', produced: ['ledger.event:x'] }; } });
X.registerInboxHandler({ type: 'thu.cach-ly.da-tao', module: 'thu', async handle() { return choQua ? { outcome: 'processed' } : { outcome: 'quarantined', reason: 'POLICY_VIOLATION' }; } });
X.registerInboxHandler({ type: 'thu.hong.da-tao', module: 'thu', maxAttempts: 1, async handle() { if (!choQua) throw new Error('hỏng có chủ ý'); return { outcome: 'processed' }; } });

let t1, t2, c;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'don-vi-a'); t2 = await themDonVi(url, 'don-vi-b'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });

let n = 0;
const ev = (type, over = {}) => ({ id: `0193a4b2-7c1e-7b4a-9d2e-${String(++n).padStart(12, '0')}`, type, version: 1, tenant: 'don-vi-a', occurredAt: '2026-11-30T10:15:00Z',
  source: { module: 'thu', instance: 'oc-gui' }, subject: `thu.doc:${n}`, actor: { kind: 'system', id: 'thu' }, correlationId: null, causationId: null,
  docRef: `pos.sale:${n}`, data: { total: '1250000.00', customer: { name: 'Nguyễn Văn A', phone: '0909123456' } }, ...over });
const nhan = (e) => { const raw = JSON.stringify({ contract: 'bizcity_sync@1', event: e, target: { instance: 'oc-nhan', tenant: e.tenant } });
  return S.receiveDelivery({ headers: { 'bizcity-source-instance': 'oc-gui', 'bizcity-key-id': 'k', 'bizcity-signature': W.signHmac(K, raw) }, rawBody: raw }); };
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-hop-thu-${++k}`, idempotencyKey: `khoa-hop-thu-${String(k).padStart(4, '0')}` });
const quanLy = () => nguoi(t1, 1, 'sync:manage');
const cachLy = () => nguoi(t1, 2, 'sync:manage', 'sync:quarantine');
const refOf = async (id) => (await c.query('SELECT id::text FROM event_inbox WHERE event_id = $1 AND conflict_of IS NULL', [id])).rows[0].id;

test('hai quyền mới là quyền của module sync (không thêm vào quyền nền), rủi ro cao; action gác đúng quyền; mở lại không cho AI', () => {
  for (const p of ['sync:manage', 'sync:quarantine']) {
    assert.ok(!PERMISSIONS.includes(p), 'không phải quyền nền');
    assert.ok(isKnownPermission(p));
    assert.deepEqual([listModulePermissions().find((x) => x.key === p).module, listModulePermissions().find((x) => x.key === p).risk], ['sync', 'high']);
  }
  assert.deepEqual(M.SYNC_MAILBOX_ACTIONS.map((a) => [a.id, a.permission, a.effect]), [
    ['core.sync.mailbox.list', 'sync:manage', 'read'], ['core.sync.mailbox.open', 'sync:manage', 'read'],
    ['core.sync.mailbox.retry', 'sync:manage', 'write'], ['core.sync.mailbox.reopen', 'sync:quarantine', 'write'],
    // [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 — màn Kết nối đi cùng nhóm hộp thư (test riêng: sync-peers.test.mjs)
    ['core.sync.peers.list', 'sync:manage', 'read'],
    // [2026-12-02 01:59 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 tạm dừng — chủ duyệt 2026-12-02
    ['core.sync.peers.pause', 'sync:manage', 'write'], ['core.sync.peers.resume', 'sync:manage', 'write'], ['core.sync.peers.test', 'sync:manage', 'write']]);
  assert.equal(M.syncMailboxReopenAction.expose.ai, 'deny');
  // [2026-12-02 01:57 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k4 — mọi action sync:manage / sync:quarantine khai đúng: không mở cho trợ lý (runAction chặn quyền rủi ro cao)
  for (const a of M.SYNC_MAILBOX_ACTIONS) assert.deepEqual([a.id, a.expose.mcp, a.expose.ai], [a.id, false, 'deny']);
  assert.deepEqual(M.maskPayload({ total: '1.00', customer: { name: 'A', phone: '09', items: [{ email: 'x@y' }] } }), { total: '1.00', customer: { name: '•••', phone: '•••', items: [{ email: '•••' }] } });
});

test('k4 thư mục: hộp đến có vận chuyển + nghiệp vụ tách cột; cách ly / lỗi đúng thư mục; không có sync:manage ⇒ FORBIDDEN; đơn vị khác không thấy', { skip }, async () => {
  const a = ev('thu.don.da-tao'); const b = ev('thu.cach-ly.da-tao'); const h = ev('thu.hong.da-tao');
  for (const e of [a, b, h]) assert.equal((await nhan(e)).status, 202);
  await X.processInboxOnce({ tenantId: t1 });
  const den = await goi(M.syncMailboxListAction, { folder: 'inbox' }, quanLy());
  const dong = (id) => den.data.rows.find((r) => r.eventId === id);
  assert.deepEqual([dong(a.id).transport, dong(a.id).business, dong(a.id).docRef], ['received', 'posted', a.docRef]);
  assert.deepEqual([dong(b.id).business, dong(b.id).reason], ['quarantined', 'POLICY_VIOLATION']);
  assert.equal(den.data.counts['in:quarantined'], 1);
  assert.deepEqual((await goi(M.syncMailboxListAction, { folder: 'quarantined' }, quanLy())).data.rows.map((r) => r.eventId), [b.id]);
  assert.deepEqual((await goi(M.syncMailboxListAction, { folder: 'failed' }, quanLy())).data.rows.map((r) => r.eventId), [h.id]);
  assert.equal(await ma(goi(M.syncMailboxListAction, { folder: 'inbox' }, nguoi(t1, 3, 'documents:read'))), 'FORBIDDEN');
  assert.equal((await goi(M.syncMailboxListAction, { folder: 'inbox' }, nguoi(t2, 4, 'sync:manage'))).data.rows.length, 0);
});

test('k5 mở một gói: đầu thư đủ, nội dung đã che trường nhạy cảm (tiền giữ nguyên), biên nhận giao nhận + nghiệp vụ, dòng thời gian; gói đơn vị khác ⇒ NOT_FOUND', { skip }, async () => {
  const a = ev('thu.don.da-tao');
  await nhan(a); await X.processInboxOnce({ tenantId: t1 });
  const ref = await refOf(a.id);
  const g = (await goi(M.syncMailboxOpenAction, { dir: 'in', ref }, quanLy())).data;
  assert.deepEqual([g.header.from, g.header.eventId, g.header.idempotencyKey, g.header.docRef, g.header.bodyHash], ['oc-gui', a.id, a.id, a.docRef, W.bodyHash(a)]);
  assert.deepEqual(g.content.data, { total: '1250000.00', customer: { name: '•••', phone: '•••' } });
  assert.ok(!JSON.stringify(g).includes('0909123456'), 'không lộ số điện thoại ở đâu trong gói mở');
  assert.deepEqual([g.deliveryReceipt.kind, g.businessReceipt.kind, g.businessReceipt.outcome], ['delivery', 'business', 'posted']);
  assert.equal(g.canReopen, false);
  assert.equal(await ma(goi(M.syncMailboxOpenAction, { dir: 'in', ref }, nguoi(t2, 4, 'sync:manage'))), 'NOT_FOUND');
});

test('mở lại từ cách ly: cần sync:quarantine + lý do; xử lý lại với NỘI DUNG GỐC; có bằng chứng ai làm, lý do gì; gói không ở cách ly ⇒ CONFLICT', { skip }, async () => {
  const b = ev('thu.cach-ly.da-tao');
  await nhan(b); await X.processInboxOnce({ tenantId: t1 });
  const ref = await refOf(b.id);
  assert.equal(await ma(goi(M.syncMailboxReopenAction, { ref, reason: 'đã sửa chính sách' }, quanLy())), 'FORBIDDEN', 'sync:manage chưa đủ');
  assert.equal(await ma(goi(M.syncMailboxReopenAction, { ref, reason: 'ok' }, cachLy())), 'ZOD', 'lý do quá ngắn');
  const r = await goi(M.syncMailboxReopenAction, { ref, reason: 'Đã cập nhật chính sách giá cho chi nhánh' }, cachLy());
  assert.equal(r.data.state, 'received');
  const truoc = (await c.query('SELECT body_hash, event FROM event_inbox WHERE id = $1', [ref])).rows[0];
  choQua = true;
  try { await X.processInboxOnce({ tenantId: t1 }); } finally { choQua = false; }
  const sau = (await c.query('SELECT state, body_hash, event FROM event_inbox WHERE id = $1', [ref])).rows[0];
  assert.equal(sau.state, 'processed');
  assert.deepEqual([sau.body_hash, sau.event], [truoc.body_hash, truoc.event], 'nội dung gốc không đổi');
  const ev1 = (await c.query(`SELECT actor, object_type, object_id, after_data FROM audit_logs WHERE action = 'core.sync.mailbox.reopen' ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.equal(ev1.actor, 'user:2');
  assert.deepEqual([ev1.object_type, ev1.object_id], ['sync-package', `in:${ref}`]);
  assert.match(JSON.stringify(ev1.after_data), /Đã cập nhật chính sách giá/);
  assert.equal(await ma(goi(M.syncMailboxReopenAction, { ref, reason: 'mở lại lần nữa xem' }, cachLy())), 'CONFLICT');
});

test('bản cách ly vì khác nội dung (SYNC_CONTENT_MISMATCH) không mở lại được; thử lại chỉ cho gói lỗi xử lý', { skip }, async () => {
  const a = ev('thu.don.da-tao');
  await nhan(a);
  await nhan({ ...a, data: { total: '9.00' } });
  const conflictRef = (await c.query('SELECT id::text FROM event_inbox WHERE event_id = $1 AND conflict_of IS NOT NULL', [a.id])).rows[0].id;
  const r = await goi(M.syncMailboxReopenAction, { ref: conflictRef, reason: 'thử mở bản khác nội dung' }, cachLy()).then(() => 'OK', (e) => e?.details?.reason ?? e?.code);
  assert.equal(r, 'SYNC_CONTENT_MISMATCH');
  const g = (await goi(M.syncMailboxOpenAction, { dir: 'in', ref: await refOf(a.id) }, quanLy())).data;
  assert.equal(g.conflicts.length, 1, 'gói gốc mở ra thấy bản cách ly');
  const h = ev('thu.hong.da-tao');
  await nhan(h); await X.processInboxOnce({ tenantId: t1 });
  const hr = await refOf(h.id);
  assert.equal((await c.query('SELECT state FROM event_inbox WHERE id = $1', [hr])).rows[0].state, 'failed');
  assert.equal((await goi(M.syncMailboxRetryAction, { dir: 'in', ref: hr, reason: 'đã sửa cấu hình máy chủ' }, quanLy())).data.state, 'received');
  choQua = true;
  try { await X.processInboxOnce({ tenantId: t1 }); } finally { choQua = false; }
  assert.equal((await c.query('SELECT state FROM event_inbox WHERE id = $1', [hr])).rows[0].state, 'processed');
  assert.equal(await ma(goi(M.syncMailboxRetryAction, { dir: 'in', ref: hr, reason: 'thử lại gói đã xong' }, quanLy())), 'CONFLICT');
});
