// [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 — core.sync.peers.list trên Postgres thật + máy chủ HTTP cục bộ đóng vai đích (*fixture*):
//   một dòng mỗi bản cài (gửi, nhận, cả hai) · địa chỉ chỉ tên máy · khoá chỉ mã + vân tay (không bí mật, không mã đối chiếu) · số gói chờ / thử lại / bỏ
//   và gói chờ lâu nhất · biên nhận cuối · ngắt mạch mở khi đích hỏng · thông số kênh đã gộp mặc định · kho bí mật lỗi ⇒ keysError, danh sách vẫn trả
//   · không có sync:manage ⇒ FORBIDDEN · đơn vị khác không thấy số gói · trợ lý không gọi được (quyền rủi ro cao).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-thu-noi';
const url = await csdlMoi('oc_t_sync_peers');
const { emitEvent } = await import('../dist/core/events.js');
const P = await import('../dist/core/peer-delivery.js');
const S = await import('../dist/core/sync-inbound.js');
const W = await import('../dist/core/sync-wire.js');
const M = await import('../dist/core/sync-mailbox.js');
const { keyFingerprint } = await import('../dist/core/pair-check.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const SECRET = 'bi-mat-ket-noi-khong-duoc-lo-0001';
const hong = new Set();
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => { raw += d; });
  req.on('end', () => {
    const peer = req.url.slice(1);
    if (hong.has(peer)) { res.writeHead(503); res.end(); return; }
    const env = JSON.parse(raw);
    res.writeHead(202, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ contract: 'bizcity_sync@1', kind: 'delivery', eventId: env.event.id, source: env.event.source.instance, target: env.target, bodyHash: W.bodyHash(env.event), receivedAt: new Date().toISOString(), inbox: 'received' }));
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const LANE = { baseDelayMs: 10, maxDelayMs: 20, breakerAfter: 2, breakerBaseMs: 60_000, breakerMaxMs: 60_000 };
P.registerPeer({ instance: 'ke-toan', url: `${base}/ke-toan`, on: ['thu.don.da-tao'], lane: LANE, key: async () => ({ keyId: 'kg1', secret: SECRET }) });
P.registerPeer({ instance: 'kho-hong', url: `${base}/kho-hong`, on: ['thu.kho.da-tao'], lane: LANE, key: async () => { throw new Error('kho bí mật tắt: vault://x'); } });
S.registerPeerSource({ instance: 'ke-toan', on: ['bizcity.sync.receipt.issued'], keys: async () => ({ active: { kn1: 'khoa-nhan-0001' } }) });
S.registerPeerSource({ instance: 'pos-1', on: ['pos.ban.da-tao'], keys: async () => ({ active: { kp: 'khoa-pos-0001' } }) });
P.registerPeer({ instance: 'kho-tat', url: `${base}/kho-tat`, on: ['thu.kho.da-tao'], lane: LANE, key: async () => ({ keyId: 'kt1', secret: 'khoa-kho-tat-0001' }) });
hong.add('kho-tat');

let c, t1, t2;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'cong-ty'); t2 = await themDonVi(url, 'cong-ty-khac');
  c = new pg.Client({ connectionString: url }); await c.connect();
});
after(async () => { await c?.end(); await db.destroy(); await new Promise((ok) => server.close(ok)); });

const phat = (t, type, i) => db.transaction().execute((trx) => emitEvent(trx, { tenantId: t, type, subject: `thu.doc:${type}:${i}`, source: 'thu', data: { i }, actor: { kind: 'system', id: 'thu' } }));
let k = 0;
const goi = (auth, via) => runAction(M.syncPeersListAction, {}, { auth, requestId: `r-peers-${++k}`, ...(via ? { via } : {}) });
const dong = (r, inst) => r.data.peers.find((p) => p.instance === inst);

test('khai action: sync:manage, đọc, không mở cho trợ lý; nằm trong nhóm Hộp thư kết nối', () => {
  assert.deepEqual([M.syncPeersListAction.id, M.syncPeersListAction.permission, M.syncPeersListAction.effect, M.syncPeersListAction.expose.mcp, M.syncPeersListAction.expose.ai], ['core.sync.peers.list', 'sync:manage', 'read', false, 'deny']);
  assert.ok(M.SYNC_MAILBOX_ACTIONS.includes(M.syncPeersListAction));
});

test('một dòng mỗi bản cài; khoá chỉ vân tay; số gói / biên nhận / ngắt mạch / thông số đúng sổ giao thật', { skip }, async () => {
  for (let i = 0; i < 2; i++) await phat(t1, 'thu.don.da-tao', i);
  for (let i = 0; i < 3; i++) await phat(t1, 'thu.kho.da-tao', i);
  await phat(t2, 'thu.don.da-tao', 9); // đơn vị khác
  const truoc = await goi(nguoi(t1, 1, 'sync:manage'));
  assert.deepEqual(truoc.data.peers.map((p) => p.instance), ['ke-toan', 'kho-hong', 'kho-tat', 'pos-1'], 'gửi + nhận gộp một dòng, sắp theo tên');
  assert.deepEqual(dong(truoc, 'ke-toan').deliveries.pending, 2, 'đơn vị khác không tính');
  assert.ok(dong(truoc, 'ke-toan').deliveries.oldestPendingAt);

  for (let n = 0; n < 4; n++) { await c.query("UPDATE event_deliveries SET next_at = now() WHERE status = 'pending'"); await P.dispatchPeersOnce(); }
  const r = await goi(nguoi(t1, 1, 'sync:manage'));
  const kt = dong(r, 'ke-toan');
  assert.deepEqual([kt.url, kt.sends, kt.receives], [new URL(base).host, ['thu.don.da-tao'], ['bizcity.sync.receipt.issued']], 'địa chỉ chỉ tên máy (không đường dẫn)');
  assert.deepEqual(kt.keys, [{ keyId: 'kg1', direction: 'gui', fingerprint: keyFingerprint(SECRET) }, { keyId: 'kn1', direction: 'nhan', fingerprint: keyFingerprint('khoa-nhan-0001') }]);
  assert.equal(kt.keysError, null);
  assert.deepEqual([kt.deliveries.pending, kt.deliveries.retry, kt.deliveries.dead, kt.deliveries.oldestPendingAt], [0, 0, 0, null]);
  assert.ok(kt.lastReceiptAt && kt.lastSentAt, 'đã có biên nhận khớp');
  assert.deepEqual([kt.circuit.state, kt.paused], ['closed', null]);
  assert.deepEqual(kt.lane, { baseDelayMs: 10, maxDelayMs: 20, timeoutMs: 10_000, maxAttempts: 12, breakerAfter: 2, breakerBaseMs: 60_000, breakerMaxMs: 60_000 }, 'gộp mặc định');

  const kt2 = dong(r, 'kho-tat');
  assert.equal(kt2.circuit.state, 'open', 'đích trả 503 liên tiếp ⇒ ngắt mạch');
  assert.ok(kt2.circuit.fails >= 2 && kt2.circuit.openUntil);
  assert.equal(kt2.deliveries.pending + kt2.deliveries.retry, 3);
  assert.ok(kt2.deliveries.retry >= 1 && kt2.lastReceiptAt === null);
  const kh = dong(r, 'kho-hong');
  assert.deepEqual([kh.keys, kh.keysError], [[], 'Không đọc được khoá kết nối ở kho bí mật'], 'kho bí mật lỗi ⇒ báo một dòng, không lộ chi tiết, danh sách vẫn trả');

  const pos = dong(r, 'pos-1');
  assert.deepEqual([pos.url, pos.sends, pos.receives, pos.circuit, pos.lane, pos.deliveries.pending], [null, [], ['pos.ban.da-tao'], null, null, 0], 'chỉ nhận ⇒ không địa chỉ / mạch / thông số');

  const raw = JSON.stringify(r.data);
  for (const bi of [SECRET, 'khoa-nhan-0001', 'khoa-pos-0001', 'vault://']) assert.ok(!raw.includes(bi), `không lộ ${bi}`);
});

test('không có sync:manage ⇒ FORBIDDEN; đơn vị khác thấy số gói của mình; trợ lý không gọi được', { skip }, async () => {
  assert.equal(await ma(goi(nguoi(t1, 2, 'documents:read'))), 'FORBIDDEN');
  const r2 = await goi(nguoi(t2, 3, 'sync:manage'));
  assert.deepEqual(dong(r2, 'kho-tat').deliveries, { pending: 0, retry: 0, dead: 0, oldestPendingAt: null }, 'ba gói chờ của đơn vị kia không tính');
  assert.ok(dong(r2, 'ke-toan').lastReceiptAt, 'gói của chính đơn vị này đã có biên nhận');
  assert.equal(await ma(goi(nguoi(t1, 1, 'sync:manage'), 'mcp:thu')), 'FORBIDDEN', 'quyền rủi ro cao: trợ lý không làm thay');
});

// [2026-12-02 01:59 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k1 tạm dừng — chủ duyệt 2026-12-02, lưu ở setting_values: tạm dừng ⇒ gói mới vẫn vào hàng đợi, vòng gửi
//   bỏ qua (không tốn lần thử), đơn vị khác vẫn gửi; peers.list thấy ai / lúc nào / lý do; gọi lại không ghi phiên bản mới; chạy lại ⇒ gói đi hết.
let kk = 0;
const ghi = (def, input, auth, via) => runAction(def, input, { auth, requestId: `r-pause-${++kk}`, idempotencyKey: `khoa-pause-${String(kk).padStart(4, '0')}`, ...(via ? { via } : {}) });
const choGui = async () => { for (let n = 0; n < 3; n++) { await c.query("UPDATE event_deliveries SET next_at = now() WHERE status = 'pending' AND consumer = 'peer.ke-toan'"); await P.dispatchPeersOnce({ instances: ['ke-toan'] }); } };
const viec = async (t, type) => (await c.query(`SELECT d.status, d.attempts FROM event_deliveries d JOIN event_outbox o ON o.id = d.event_id WHERE d.consumer = 'peer.ke-toan' AND o.tenant_id = $1 AND o.type = $2`, [t, type])).rows;

test('tạm dừng / chạy lại: gói ở lại hàng đợi, không tốn lần thử; đơn vị khác vẫn gửi; ai / lúc nào / lý do; gọi lại không ghi thêm', { skip }, async () => {
  const ql = nguoi(t1, 7, 'sync:manage');
  const p = await ghi(M.syncPeersPauseAction, { peer: 'ke-toan', reason: 'kế toán bảo trì máy chủ' }, ql);
  assert.deepEqual([p.data.changed, p.data.paused.reason, p.data.paused.by], [true, 'kế toán bảo trì máy chủ', 'user:7']);
  assert.equal((await ghi(M.syncPeersPauseAction, { peer: 'ke-toan', reason: 'bấm lại lần nữa' }, ql)).data.changed, false, 'đã dừng ⇒ không ghi phiên bản mới');
  assert.equal((await c.query("SELECT count(*)::int n FROM setting_values WHERE tenant_id = $1 AND key = 'bizcity.sync.peers_paused'", [t1])).rows[0].n, 1);

  await phat(t1, 'thu.don.da-tao', 50); await phat(t2, 'thu.don.da-tao', 51);
  await choGui();
  const dung = await viec(t1, 'thu.don.da-tao');
  assert.ok(dung.some((x) => x.status === 'pending' && x.attempts === 0), `gói mới của đơn vị đang dừng ở lại, chưa thử lần nào: ${JSON.stringify(dung)}`);
  assert.ok((await viec(t2, 'thu.don.da-tao')).every((x) => x.status === 'done'), 'đơn vị khác không bị dừng');
  const l = dong(await goi(ql), 'ke-toan');
  assert.deepEqual([l.paused?.reason, l.paused?.by, l.deliveries.pending >= 1], ['kế toán bảo trì máy chủ', 'user:7', true]);
  assert.equal(dong(await goi(nguoi(t2, 3, 'sync:manage')), 'ke-toan').paused, null, 'tạm dừng theo đơn vị');

  const r = await ghi(M.syncPeersResumeAction, { peer: 'ke-toan' }, ql);
  assert.deepEqual([r.data.changed, r.data.paused], [true, null]);
  assert.equal((await ghi(M.syncPeersResumeAction, { peer: 'ke-toan' }, ql)).data.changed, false);
  await choGui();
  assert.ok((await viec(t1, 'thu.don.da-tao')).every((x) => x.status === 'done'), 'chạy lại ⇒ gói đi hết');
  assert.deepEqual((await c.query("SELECT value, reason, created_by FROM setting_values WHERE tenant_id = $1 AND key = 'bizcity.sync.peers_paused' ORDER BY version", [t1])).rows,
    [{ value: ['ke-toan'], reason: 'kế toán bảo trì máy chủ', created_by: 'user:7' }, { value: [], reason: 'chạy lại', created_by: 'user:7' }], 'lịch sử có phiên bản');
});

test('tạm dừng: lỗi rõ — bản cài không có kênh gửi ⇒ NOT_FOUND; lý do ngắn ⇒ ZOD; thiếu quyền ⇒ FORBIDDEN; trợ lý ⇒ FORBIDDEN', { skip }, async () => {
  const ql = nguoi(t1, 7, 'sync:manage');
  assert.equal(await ma(ghi(M.syncPeersPauseAction, { peer: 'pos-1', reason: 'chỉ nhận thôi' }, ql)), 'NOT_FOUND', 'chỉ nhận ⇒ không có gì để dừng');
  assert.equal(await ma(ghi(M.syncPeersPauseAction, { peer: 'ke-toan', reason: 'x' }, ql)), 'ZOD');
  assert.equal(await ma(ghi(M.syncPeersPauseAction, { peer: 'ke-toan', reason: 'không có quyền' }, nguoi(t1, 2, 'documents:read'))), 'FORBIDDEN');
  assert.equal(await ma(ghi(M.syncPeersPauseAction, { peer: 'ke-toan', reason: 'trợ lý làm thay' }, ql, 'mcp:thu')), 'FORBIDDEN');
  assert.deepEqual([M.syncPeersPauseAction, M.syncPeersResumeAction].map((a) => [a.id, a.effect, a.expose.ai]), [['core.sync.peers.pause', 'write', 'deny'], ['core.sync.peers.resume', 'write', 'deny']]);
});
