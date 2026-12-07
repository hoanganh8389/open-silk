// [2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k2 thử kết nối — core.sync.peers.test trên Postgres thật; điểm nhận THẬT (receiveDelivery)
//   sau một máy chủ HTTP cục bộ (*fixture*): gói thử qua đúng các bước kiểm chữ ký / phong bì / đích rồi trả biên nhận gói thử — không ghi sổ nhận,
//   không vào hàng đợi gửi, không đụng ngắt mạch, vẫn thử được khi kênh tạm dừng. Mỗi chỗ hỏng trả đúng stage + reason + câu hướng dẫn:
//   khoá (kho bí mật), mạng (từ chối), chữ ký (khoá hai bên lệch), đích (bản cài / đơn vị sai), bản cũ (403 PEER_NOT_ALLOWED), biên nhận không khớp.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-thu-ping';
const url = await csdlMoi('oc_t_sync_ping');
const P = await import('../dist/core/peer-delivery.js');
const S = await import('../dist/core/sync-inbound.js');
const W = await import('../dist/core/sync-wire.js');
const M = await import('../dist/core/sync-mailbox.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const KHOA = 'khoa-cap-ban-cai-0001';
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => { raw += d; });
  req.on('end', async () => {
    const tra = (st, body) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.url === '/ban-cu') return tra(403, { ok: false, error: { code: 'FORBIDDEN', message: 'x', details: { reason: 'SYNC_PEER_NOT_ALLOWED' } } });
    if (req.url === '/bien-nhan-giao') { const e = JSON.parse(raw); return tra(202, { contract: 'bizcity_sync@1', kind: 'delivery', eventId: e.event.id, source: e.event.source.instance, target: e.target, bodyHash: W.bodyHash(e.event), receivedAt: new Date().toISOString(), inbox: 'received' }); }
    try { const r = await S.receiveDelivery({ headers: req.headers, rawBody: raw }); tra(r.status, r.body); }
    catch (err) { tra(err.httpStatus ?? 500, { ok: false, error: { code: err.code, message: err.message, details: err.details } }); }
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const LANE = { timeoutMs: 3000, breakerAfter: 1, breakerBaseMs: 60_000, breakerMaxMs: 60_000 };
// gửi tới chính bản cài này qua điểm nhận thật (đích = BIZCITY_INSTANCE, nguồn = chính nó, cùng khoá hai chiều)
P.registerPeer({ instance: 'oc-thu-ping', url: `${base}/that`, on: ['thu.ping.da-tao'], lane: LANE, key: async () => ({ keyId: 'kp1', secret: KHOA }) });
S.registerPeerSource({ instance: 'oc-thu-ping', on: ['thu.ping.da-tao'], keys: async () => ({ active: { kp1: KHOA } }) });
// nguồn khai ở bên nhận với khoá KHÁC ⇒ chữ ký sai
P.registerPeer({ instance: 'lech-khoa', from: 'nguon-lech', url: `${base}/that`, on: ['thu.ping.da-tao'], lane: LANE, key: async () => ({ keyId: 'kl1', secret: 'khoa-ben-gui-0001' }) });
S.registerPeerSource({ instance: 'nguon-lech', on: [], keys: async () => ({ active: { kl1: 'khoa-ben-nhan-0002' } }) });
// khoá khớp nhưng đích là bản cài khác ⇒ SYNC_TARGET_UNKNOWN
P.registerPeer({ instance: 'sai-dich', from: 'nguon-dung', url: `${base}/that`, on: ['thu.ping.da-tao'], lane: LANE, key: async () => ({ keyId: 'kd1', secret: 'khoa-dung-0001' }) });
S.registerPeerSource({ instance: 'nguon-dung', on: [], keys: async () => ({ active: { kd1: 'khoa-dung-0001' } }) });
P.registerPeer({ instance: 'ban-cu', url: `${base}/ban-cu`, on: ['thu.ping.da-tao'], lane: LANE, key: async () => ({ keyId: 'kc', secret: 'khoa-cu-0001' }) });
P.registerPeer({ instance: 'giao-thuong', url: `${base}/bien-nhan-giao`, on: ['thu.ping.da-tao'], lane: LANE, key: async () => ({ keyId: 'kg', secret: 'khoa-g-0001' }) });
P.registerPeer({ instance: 'kho-khoa-hong', url: `${base}/that`, on: ['thu.ping.da-tao'], lane: LANE, key: async () => { throw new Error('vault://bi-mat tắt'); } });
// cổng không ai nghe ⇒ từ chối kết nối
const dong = http.createServer(); await new Promise((ok) => dong.listen(0, '127.0.0.1', ok)); const cong = dong.address().port; await new Promise((ok) => dong.close(ok));
P.registerPeer({ instance: 'may-tat', url: `http://127.0.0.1:${cong}/x`, on: ['thu.ping.da-tao'], lane: LANE, key: async () => ({ keyId: 'kt', secret: 'khoa-t-0001' }) });

let c, t1;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'cong-ty'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); await new Promise((ok) => server.close(ok)); });

let k = 0;
const thu = (peer, auth = nguoi(t1, 1, 'sync:manage'), via) => runAction(M.syncPeersTestAction, { peer }, { auth, requestId: `r-ping-${++k}`, ...(via ? { via } : {}) });
const dem = async () => (await c.query(`SELECT (SELECT count(*) FROM event_inbox)::int AS inbox, (SELECT count(*) FROM event_outbox)::int AS outbox, (SELECT count(*) FROM event_deliveries)::int AS deliveries`)).rows[0];

test('khai action: sync:manage, ghi ra ngoài, không mở cho trợ lý; nằm trong nhóm Hộp thư kết nối', () => {
  const a = M.syncPeersTestAction;
  assert.deepEqual([a.id, a.permission, a.effect, a.sideEffects, a.expose.http, a.expose.mcp, a.expose.ai], ['core.sync.peers.test', 'sync:manage', 'write', ['external'], { method: 'POST', path: '/api/v1/sync/peers/:peer/test' }, false, 'deny']);
  assert.ok(M.SYNC_MAILBOX_ACTIONS.includes(a));
  assert.equal(W.PING_EVENT_TYPE, 'bizcity.sync.ping.sent');
});

test('thử tới điểm nhận thật: biên nhận gói thử khớp; bên nhận không ghi sổ nhận; không vào hàng đợi; không đụng ngắt mạch', { skip }, async () => {
  const truoc = await dem();
  const r = await thu('oc-thu-ping');
  assert.deepEqual([r.data.ok, r.data.stage, r.data.httpStatus, r.data.reason], [true, 'ok', 200, null], JSON.stringify(r.data));
  assert.ok(r.data.receivedAt && r.data.latencyMs >= 0 && /^[0-9a-f-]{36}$/.test(r.data.eventId));
  assert.deepEqual(await dem(), truoc, 'không ghi sổ nhận, không tạo gói / việc giao');
  assert.deepEqual(P.peerCircuits().find((x) => x.consumer === 'peer.oc-thu-ping'), { consumer: 'peer.oc-thu-ping', state: 'closed', failures: 0, openUntil: null }, 'không đụng ngắt mạch');
  assert.ok(r.meta?.receipt?.evidenceId, 'có bằng chứng của lần thử');
  const ev = (await c.query(`SELECT count(*)::int n FROM audit_logs WHERE object_type = 'sync-peer' AND object_id = 'oc-thu-ping'`)).rows[0].n;
  assert.equal(ev, 1);
});

test('mỗi chỗ hỏng trả đúng stage + reason + câu hướng dẫn (lỗi kết nối không phải lỗi action)', { skip }, async () => {
  const xem = async (peer) => { const d = (await thu(peer)).data; return [d.ok, d.stage, d.httpStatus, d.reason]; };
  assert.deepEqual(await xem('lech-khoa'), [false, 'http', 401, 'SYNC_SIGNATURE_INVALID']);
  assert.match((await thu('lech-khoa')).data.message, /khoá/);
  assert.deepEqual(await xem('sai-dich'), [false, 'http', 404, 'SYNC_TARGET_UNKNOWN']);
  assert.deepEqual(await xem('ban-cu'), [false, 'http', 403, 'SYNC_PEER_NOT_ALLOWED']);
  assert.match((await thu('ban-cu')).data.message, /bản cũ/);
  assert.deepEqual(await xem('giao-thuong'), [false, 'receipt', 202, 'SYNC_RECEIPT_MISMATCH'], 'biên nhận giao thường không phải biên nhận gói thử');
  assert.deepEqual(await xem('may-tat'), [false, 'network', null, 'network:refused']);
  const kh = (await thu('kho-khoa-hong')).data;
  assert.deepEqual([kh.ok, kh.stage, kh.reason, kh.message], [false, 'key', 'SYNC_KEY_UNAVAILABLE', 'Không đọc được khoá kết nối ở kho bí mật']);
  assert.ok(!JSON.stringify(kh).includes('vault://'), 'không lộ chi tiết kho bí mật');
  assert.deepEqual(P.peerCircuits().find((x) => x.consumer === 'peer.may-tat'), { consumer: 'peer.may-tat', state: 'closed', failures: 0, openUntil: null }, 'thử hỏng (breakerAfter 1) không mở ngắt mạch');
});

test('kênh đang tạm dừng vẫn thử được (thử trước khi chạy lại); tạm dừng giữ nguyên', { skip }, async () => {
  const ql = nguoi(t1, 7, 'sync:manage');
  await runAction(M.syncPeersPauseAction, { peer: 'oc-thu-ping', reason: 'đang bảo trì' }, { auth: ql, requestId: 'r-ping-p', idempotencyKey: 'khoa-ping-pause-0001' });
  const r = await thu('oc-thu-ping', ql);
  assert.equal(r.data.ok, true);
  const l = (await runAction(M.syncPeersListAction, {}, { auth: ql, requestId: 'r-ping-l' })).data.peers.find((p) => p.instance === 'oc-thu-ping');
  assert.equal(l.paused?.reason, 'đang bảo trì');
});

test('lỗi rõ: bản cài chưa khai gửi ⇒ NOT_FOUND; thiếu quyền ⇒ FORBIDDEN; trợ lý ⇒ FORBIDDEN', { skip }, async () => {
  assert.equal(await ma(thu('khong-co')), 'NOT_FOUND');
  // [2026-12-02 08:31 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-NOT-FOUND — câu không lặp "Không tìm thấy Không có …"
  await assert.rejects(thu('khong-co'), (e) => e.message === 'Không tìm thấy kết nối gửi tới bản cài khong-co');
  assert.equal(await ma(thu('oc-thu-ping', nguoi(t1, 2, 'documents:read'))), 'FORBIDDEN');
  assert.equal(await ma(thu('oc-thu-ping', nguoi(t1, 1, 'sync:manage'), 'mcp:thu')), 'FORBIDDEN');
});
