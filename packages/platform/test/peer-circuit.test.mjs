// [2026-12-01 05:22 PM Johnny Chu - Chu Hoàng Anh] S002-4b ngắt mạch — ADR-0003 §5 "đích lỗi liên tiếp thì tạm ngắt, đích khác không bị ảnh hưởng",
//   trên Postgres thật + máy chủ HTTP cục bộ đóng vai đích (*fixture*). Ca: đủ ngưỡng thì mở · đang mở không gửi, việc chưa nhận giữ nguyên số lần thử ·
//   đích khác cùng lượt vẫn giao · nửa mở dò đúng một việc, hỏng ⇒ mở lại · đích hồi ⇒ dò xong ⇒ đóng, chạy đủ song song · Retry-After kéo dài lần mở ·
//   lỗi vĩnh viễn (4xx) không mở mạch · cấu hình sai bị chặn lúc khai.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-thu-mach';
const url = await csdlMoi('oc_t_peer_mach');
const { emitEvent } = await import('../dist/core/events.js');
const P = await import('../dist/core/peer-delivery.js');
const W = await import('../dist/core/sync-wire.js');
const { db } = await import('../dist/db/client.js');

const KEY = 'thu-khoa-ngat-mach-0001';
const calls = [];
const behave = new Map();
const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => { raw += d; });
  req.on('end', () => {
    const peer = req.url.slice(1);
    const env = JSON.parse(raw);
    calls.push({ peer, id: env.event.id });
    const r = (behave.get(peer) ?? (() => ({ status: 202 })))();
    const body = r.status < 300 ? { contract: 'bizcity_sync@1', kind: 'delivery', eventId: env.event.id, source: env.event.source.instance, target: env.target, bodyHash: W.bodyHash(env.event), receivedAt: new Date().toISOString(), inbox: 'received' } : undefined;
    res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers ?? {}) });
    res.end(body ? JSON.stringify(body) : '');
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const LANE = { concurrency: 4, baseDelayMs: 10, maxDelayMs: 20, breakerAfter: 3, breakerBaseMs: 300, breakerMaxMs: 600 };
const peer = (instance, on, lane = LANE) => P.registerPeer({ instance, url: `${base}/${instance}`, on, lane, key: async () => ({ keyId: 'k1', secret: KEY }) });
peer('m-sap', ['thu.mach.da-tao']);
peer('m-khoe', ['thu.mach.da-tao']);
peer('m-ban', ['thu.ban.da-tao']);
peer('m-sai', ['thu.sai.da-tao']);

let c, t1;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 'cong-ty');
  c = new pg.Client({ connectionString: url }); await c.connect();
});
after(async () => { await c?.end(); await db.destroy(); await new Promise((ok) => server.close(ok)); });

const phat = async (type, n) => {
  const ids = [];
  for (let i = 0; i < n; i += 1) ids.push(await db.transaction().execute((trx) => emitEvent(trx, { tenantId: t1, type, subject: `thu.doc:${type}:${i}`, source: 'thu', data: { i }, actor: { kind: 'system', id: 'thu' } })));
  return ids;
};
const denHan = (consumer) => c.query(`UPDATE event_deliveries SET next_at = now() WHERE consumer = $1 AND status = 'pending'`, [`peer.${consumer}`]);
const mach = (consumer) => P.peerCircuits().find((x) => x.consumer === `peer.${consumer}`);
const goi = (peer) => calls.filter((x) => x.peer === peer).length;
const sau = (ms) => new Promise((ok) => setTimeout(ok, ms));
const attempts = async (consumer) => (await c.query(`SELECT attempts FROM event_deliveries WHERE consumer = $1 ORDER BY event_id`, [`peer.${consumer}`])).rows.map((r) => r.attempts);

test('giá trị thuần: thời gian mở nhân đôi, có trần, jitter trong [d/2, d]; cấu hình sai bị chặn lúc khai', () => {
  const lane = { breakerBaseMs: 1000, breakerMaxMs: 5000 };
  assert.deepEqual([1, 2, 3, 4, 9].map((n) => P.breakerOpenMs(lane, n, () => 1)), [1000, 2000, 4000, 5000, 5000]);
  assert.equal(P.breakerOpenMs(lane, 1, () => 0), 500);
  for (const bad of [{ breakerAfter: 0 }, { breakerBaseMs: 0 }, { breakerBaseMs: 1000, breakerMaxMs: 10 }]) {
    assert.throws(() => P.registerPeer({ instance: `m-x${Object.values(bad).join('-')}`, url: `${base}/x`, on: ['thu.x.da-tao'], lane: bad, key: async () => ({ keyId: 'k', secret: KEY }) }), /ngắt mạch/);
  }
});

test('đích lỗi liên tiếp ⇒ mở mạch; đang mở KHÔNG gửi và việc chưa nhận giữ nguyên số lần thử; đích khác cùng lượt vẫn giao đủ', { skip }, async () => {
  behave.set('m-sap', () => ({ status: 500 }));
  await phat('thu.mach.da-tao', 10);
  const r1 = await P.dispatchPeersOnce({ instances: ['m-sap', 'm-khoe'] });
  assert.equal(goi('m-sap'), 4, 'lượt đầu gửi đủ song song (4)');
  assert.equal(mach('m-sap').state, 'open', '4 lỗi ≥ ngưỡng 3 ⇒ mở');
  assert.equal(r1.retry, 4);
  await denHan('m-sap');
  const r2 = await P.dispatchPeersOnce({ instances: ['m-sap', 'm-khoe'] });
  assert.equal(r2.paused, 1, 'một kênh đang ngắt');
  assert.equal(goi('m-sap'), 4, 'đang mở: không gửi thêm');
  assert.deepEqual((await attempts('m-sap')).sort(), [0, 0, 0, 0, 0, 0, 1, 1, 1, 1], 'sáu việc chưa nhận vẫn 0 lần thử');
  for (let i = 0; i < 3; i += 1) await P.dispatchPeersOnce({ instances: ['m-khoe'] });
  assert.equal((await c.query(`SELECT count(*)::int n FROM event_deliveries WHERE consumer = 'peer.m-khoe' AND status = 'done'`)).rows[0].n, 10, 'đích khỏe không bị ảnh hưởng');
  assert.equal(mach('m-khoe').state, 'closed');
});

test('nửa mở: dò đúng MỘT việc; dò hỏng ⇒ mở lại; đích hồi ⇒ dò xong ⇒ đóng, lượt sau chạy đủ song song tới hết', { skip }, async () => {
  await sau(Date.parse(mach('m-sap').openUntil) - Date.now() + 20);
  assert.equal(mach('m-sap').state, 'half-open');
  await denHan('m-sap');
  const truoc = goi('m-sap');
  await P.dispatchPeersOnce({ instances: ['m-sap'] });
  assert.equal(goi('m-sap') - truoc, 1, 'nửa mở: một lần dò');
  assert.equal(mach('m-sap').state, 'open', 'dò hỏng ⇒ mở lại');

  behave.set('m-sap', () => ({ status: 202 }));
  await sau(Date.parse(mach('m-sap').openUntil) - Date.now() + 20);
  await denHan('m-sap');
  const t0 = goi('m-sap');
  await P.dispatchPeersOnce({ instances: ['m-sap'] });
  assert.equal(goi('m-sap') - t0, 1, 'vẫn dò một việc');
  assert.equal(mach('m-sap').state, 'closed', 'dò xong ⇒ đóng');
  const t1c = goi('m-sap');
  await denHan('m-sap');
  await P.dispatchPeersOnce({ instances: ['m-sap'] });
  assert.equal(goi('m-sap') - t1c, 4, 'đóng: lại đủ song song');
  for (let i = 0; i < 5; i += 1) { await denHan('m-sap'); await P.dispatchPeersOnce({ instances: ['m-sap'] }); }
  assert.equal((await c.query(`SELECT count(*)::int n FROM event_deliveries WHERE consumer = 'peer.m-sap' AND status = 'done'`)).rows[0].n, 10, 'không mất việc nào');
  assert.equal((await c.query(`SELECT count(*)::int n FROM event_deliveries WHERE consumer = 'peer.m-sap' AND status = 'dead'`)).rows[0].n, 0);
});

test('503 + Retry-After kéo dài lần mở quá thời gian ngắt mặc định', { skip }, async () => {
  behave.set('m-ban', () => ({ status: 503, headers: { 'retry-after': '3' } }));
  await phat('thu.ban.da-tao', 3);
  const t0 = Date.now();
  await P.dispatchPeersOnce({ instances: ['m-ban'] });
  const m = mach('m-ban');
  assert.equal(m.state, 'open');
  assert.ok(Date.parse(m.openUntil) - t0 >= 2900, `mở ít nhất theo Retry-After (còn ${Date.parse(m.openUntil) - t0} ms)`);
});

test('lỗi vĩnh viễn (4xx) là lỗi của gói, không phải của đích ⇒ không mở mạch', { skip }, async () => {
  behave.set('m-sai', () => ({ status: 422 }));
  await phat('thu.sai.da-tao', 6);
  await P.dispatchPeersOnce({ instances: ['m-sai'] });
  await P.dispatchPeersOnce({ instances: ['m-sai'] });
  assert.equal(mach('m-sai').state, 'closed');
  assert.equal((await c.query(`SELECT count(*)::int n FROM event_deliveries WHERE consumer = 'peer.m-sai' AND status = 'dead' AND error_class = 'permanent'`)).rows[0].n, 6);
});
