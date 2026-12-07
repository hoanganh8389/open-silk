// [2026-12-01 05:45 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-CLOCK — hạn thử lại tính bằng đồng hồ CSDL: giả máy app NHANH hơn CSDL 60 giây (vá Date.now);
//   việc "thử lại ngay" (khoảng chờ 0 / 1 ms) phải đến hạn ngay ở lượt sau. Mã cũ ghi next_at bằng giờ Node ⇒ việc treo 60 giây (T06 đỏ chập chờn có cùng gốc).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.BIZCITY_INSTANCE = 'oc-dong-ho';
const url = await csdlMoi('oc_t_dong_ho');
const { emitEvent, defineSubscriber, registerSubscribers, dispatchOnce } = await import('../dist/core/events.js');
const P = await import('../dist/core/peer-delivery.js');
const { db } = await import('../dist/db/client.js');

const server = http.createServer((req, res) => { req.resume(); req.on('end', () => { res.writeHead(500); res.end(); }); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
P.registerPeer({ instance: 'dh-hong', url: `http://127.0.0.1:${server.address().port}/`, on: ['thu.dh-peer.da-tao'], lane: { baseDelayMs: 1, maxDelayMs: 1 }, key: async () => ({ keyId: 'k', secret: 'khoa-dong-ho-0001' }) });
let hong = true;
registerSubscribers([defineSubscriber({ id: 'thu.dh', module: 'thu', on: ['thu.dh.da-tao'], retry: { maxAttempts: 3, baseDelayMs: 0, maxDelayMs: 0 },
  async handle() { if (hong) { hong = false; throw new Error('lần đầu hỏng (có chủ ý)'); } } })]);

let c, t1;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'cong-ty'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); await new Promise((ok) => server.close(ok)); });

const phat = (type) => db.transaction().execute((trx) => emitEvent(trx, { tenantId: t1, type, subject: `thu.doc:${type}`, source: 'thu', data: {}, actor: { kind: 'system', id: 'thu' } }));
/** Chạy `fn` với đồng hồ máy app nhanh hơn thật `ms`. */
async function nhanh(ms, fn) { const that = Date.now; Date.now = () => that() + ms; try { return await fn(); } finally { Date.now = that; } }
const conLai = async (consumer) => Number((await c.query(`SELECT extract(epoch FROM next_at - clock_timestamp()) * 1000 AS ms FROM event_deliveries WHERE consumer = $1`, [consumer])).rows[0].ms);

test('subscriber nội bộ: máy app nhanh 60 s, khoảng chờ 0 ⇒ lượt sau vẫn giao được ngay', { skip }, async () => {
  await phat('thu.dh.da-tao');
  const r1 = await nhanh(60_000, () => dispatchOnce({ tenantId: t1, consumers: ['thu.dh'] }));
  assert.equal(r1.failed, 1);
  assert.ok(await conLai('thu.dh') <= 0, `next_at không được ở tương lai (còn ${await conLai('thu.dh')} ms)`);
  const r2 = await dispatchOnce({ tenantId: t1, consumers: ['thu.dh'] });
  assert.equal(r2.done, 1, 'đến hạn ngay theo đồng hồ CSDL');
});

test('gửi ra ngoài: máy app nhanh 60 s, khoảng chờ ~1 ms ⇒ hạn không lệch theo giờ máy app', { skip }, async () => {
  await phat('thu.dh-peer.da-tao');
  const r = await nhanh(60_000, () => P.dispatchPeersOnce({ instances: ['dh-hong'] }));
  assert.equal(r.retry, 1);
  assert.ok(await conLai('peer.dh-hong') < 1000, `next_at phải ~ngay (còn ${await conLai('peer.dh-hong')} ms)`);
});
