// [2026-12-01 07:05 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.3 — bắt tay chuyển chủ qua HAI tiến trình, HAI CSDL thật, nối nhau CHỈ bằng HTTP + bizcity_sync@1 có chữ ký
//   (khung #151/#161): A (oc-a) = tiến trình test; K (oc-k) = tiến trình con bat-tay/nut-nhan.mjs. Test đọc CSDL K chỉ để KIỂM.
//   Ca: trọn chuỗi (mời ⇒ sai mã ⇒ đúng mã ⇒ K nhận chủ ⇒ A kích hoạt đúng epoch) · từ chối kèm lý do về tới A · mã không có ở bất kỳ bảng nào của HAI CSDL
//   ngoài offer.pin bên A · mọi thông điệp đi qua việc giao có biên nhận (event_deliveries done) và sổ nhận ghi đúng bản cài đã ký.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

const KEY = 'khoa-bat-tay-a-k-0001';
process.env.BIZCITY_INSTANCE = 'oc-a'; // đặt TRƯỚC khi lõi nạp cấu hình
const urlA = await csdlMoi('oc_t_bt2_a');
const urlK = await csdlMoi('oc_t_bt2_k');
if (urlA) process.env.DATABASE_URL = urlA;
const S = await import('../dist/core/sync-inbound.js');
const X = await import('../dist/core/sync-inbox.js');
const P = await import('../dist/core/peer-delivery.js');
const { handover, HANDOVER_EVENTS, offerDelivery } = await import('../dist/core/handover.js');
const { dataAuthority } = await import('../dist/core/master-data.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { db } = await import('../dist/db/client.js');

// ── A: nhận lời đồng ý / từ chối / đã nhận từ K ──
S.registerPeerSource({ instance: 'oc-k', on: [...HANDOVER_EVENTS.toGiver, 'bizcity.sync.receipt.issued'], keys: async () => ({ active: { k: KEY } }) });
const appA = Fastify();
registerErrorHandler(appA);
await S.mountSyncInbound(appA);
await appA.listen({ port: 0, host: '127.0.0.1' });

const NUT = fileURLToPath(new URL('./bat-tay/nut-nhan.mjs', import.meta.url));
let k = null, portK = 0;
async function batK() {
  const child = spawn(process.execPath, [NUT], { env: { ...process.env, DATABASE_URL: urlK, BIZCITY_INSTANCE: 'oc-k', PEER_A: 'oc-a', TENANT: 'cong-ty',
    PEER_A_URL: `http://127.0.0.1:${appA.server.address().port}/api/v1/sync/inbound`, SYNC_KEY: KEY, PORT: String(portK) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  portK = await new Promise((ok, no) => {
    let buf = '';
    child.stdout.on('data', (d) => { buf += d; const m = /\{"port":(\d+)\}/.exec(buf); if (m) ok(Number(m[1])); });
    child.once('exit', (code) => no(new Error(`nut-nhan thoát ${code}: ${err}`)));
  });
  k = child;
}
const dieuKhien = async (path, body) => {
  const r = await fetch(`http://127.0.0.1:${portK}/_dieu-khien/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};

let cA, cK, tA;
before(async () => {
  if (!urlA) return;
  for (const u of [urlA, urlK]) await themDonVi(u, 'cong-ty');
  cA = new pg.Client({ connectionString: urlA }); await cA.connect();
  cK = new pg.Client({ connectionString: urlK }); await cK.connect();
  tA = (await cA.query("SELECT id::text FROM tenants WHERE code = 'cong-ty'")).rows[0].id;
  for (const axis of ['item', 'partner', 'warehouse']) await db.transaction().execute((trx) => dataAuthority.ensureLocal(trx, tA, axis, 'oc-a'));
  await batK();
  // [2026-12-01 09:32 PM Johnny Chu - Chu Hoàng Anh] L-101 — khung viết trước ngắt mạch (S002-4b, mặc định 5 lỗi ⇒ ngắt 30 s): nhịp thử 200 ms đủ 5 lỗi trước khi bên gửi kịp phát hết gói ⇒ gói sau không được thử trong 30 s ⇒ hết giờ trên máy chậm. Ngắt mạch ngắn cho khung (vẫn dùng thật).
  P.registerPeer({ instance: 'oc-k', url: `http://127.0.0.1:${portK}/api/v1/sync/inbound`, on: [...HANDOVER_EVENTS.toReceiver], key: async () => ({ keyId: 'k', secret: KEY }),
    lane: { breakerBaseMs: 500, breakerMaxMs: 2_000, baseDelayMs: 200, maxDelayMs: 800, timeoutMs: 3000, leaseMs: 10_000 } });
});
after(async () => { if (k) { const ch = k; const done = new Promise((ok) => ch.once('exit', ok)); ch.kill(); await done; } await cA?.end(); await cK?.end(); await appA.close(); await db.destroy(); });

/** Vòng của A (gửi + sổ nhận) tới khi `xong()` đúng; K tự chạy vòng của nó. */
async function cho(xong, ms = 20_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    await cA.query(`UPDATE event_deliveries SET next_at = now() WHERE status = 'pending' AND consumer = 'peer.oc-k'`);
    await P.dispatchPeersOnce({ instances: ['oc-k'] });
    await X.processInboxOnce();
    if (await xong()) return;
    await new Promise((ok) => setTimeout(ok, 150));
  }
  throw new Error('hết giờ chờ hai bản cài khớp nhau');
}
const offerA = async (axis) => (await cA.query('SELECT offer, state, epoch, owner_instance FROM data_authority WHERE tenant_id = $1 AND axis = $2', [tA, axis])).rows[0];
const offerK = async (axis) => (await cK.query("SELECT d.offer, d.state, d.epoch, d.owner_instance FROM data_authority d JOIN tenants t ON t.id = d.tenant_id WHERE t.code = 'cong-ty' AND d.axis = $1", [axis])).rows[0];
const wrong = (p) => String((Number(p) + 1) % 10_000).padStart(4, '0');

test('hai tiến trình, hai CSDL: mời ⇒ sai mã ⇒ đúng mã ⇒ K nhận chủ ⇒ A kích hoạt đúng epoch; mọi bước qua việc giao có biên nhận', { skip }, async () => {
  const { pin } = await db.transaction().execute((trx) => handover.offer(trx, tA, 'item', { instance: 'oc-a', to: 'oc-k', actor: 'user:a', reason: 'nối kế toán' }));
  await cho(async () => (await offerK('item'))?.offer?.status === 'offered');
  assert.equal((await offerK('item')).epoch, 1, 'lời mời tới K, trục K chưa đổi');

  const w = await dieuKhien('consent', { axis: 'item', pin: wrong(pin) });
  assert.equal(w.status, 200);
  await cho(async () => (await offerK('item'))?.offer?.attemptsLeft === 4);
  assert.deepEqual([(await offerA('item')).offer.code.attempts, (await offerK('item')).epoch], [1, 1], 'sai mã: A đếm một lần sai, K không nhận chủ');

  assert.equal((await dieuKhien('consent', { axis: 'item', pin })).status, 200);
  await cho(async () => (await offerA('item'))?.offer?.peerEpoch === 2);
  const kk = await offerK('item');
  assert.deepEqual([kk.offer.status, kk.owner_instance, kk.state, kk.epoch], ['accepted', 'oc-k', 'local', 2], 'K nhận chủ chỉ sau khi A xác nhận mã đúng');

  const a = await db.transaction().execute((trx) => handover.activate(trx, tA, 'item', { instance: 'oc-a', actor: 'user:a', eventPrefix: null, mapping: { entityType: 'item', pairs: [] } }));
  assert.deepEqual([a.ownerInstance, a.state, a.epoch], ['oc-k', 'replica', 2]);

  // đường đi thật: việc giao của A tới K đều xong có biên nhận; sổ nhận K ghi nguồn oc-a, sổ nhận A ghi nguồn oc-k
  const del = (await cA.query(`SELECT o.type, d.status, d.receipt IS NOT NULL AS bien_nhan FROM event_deliveries d JOIN event_outbox o ON o.id = d.event_id
    WHERE d.consumer = 'peer.oc-k' AND o.data->>'axis' = 'item' ORDER BY o.seq`)).rows;
  assert.deepEqual(del, ['offered', 'wrong', 'confirmed'].map((x) => ({ type: `bizcity.authority.${x}`, status: 'done', bien_nhan: true })), 'A⇒K: đúng ba thông điệp, đều giao xong có biên nhận');
  assert.deepEqual((await cK.query("SELECT DISTINCT source_instance s FROM event_inbox WHERE type LIKE 'bizcity.authority.%'")).rows, [{ s: 'oc-a' }]);
  assert.deepEqual((await cA.query("SELECT DISTINCT source_instance s FROM event_inbox WHERE type LIKE 'bizcity.authority.%'")).rows, [{ s: 'oc-k' }]);

  // mã chỉ có ở offer.pin của A — không ở bảng nào khác của HAI CSDL
  const q = `SELECT (SELECT count(*) FROM event_outbox WHERE data::text LIKE $1)::int AS outbox, (SELECT count(*) FROM event_inbox WHERE event::text LIKE $1)::int AS inbox,
    (SELECT count(*) FROM event_deliveries WHERE coalesce(receipt::text, '') || coalesce(business_receipt::text, '') LIKE $1)::int AS deliveries,
    (SELECT count(*) FROM data_authority WHERE history::text LIKE $1)::int AS history`;
  for (const c of [cA, cK]) assert.deepEqual((await c.query(q, [`%"${pin}"%`])).rows[0], { outbox: 0, inbox: 0, deliveries: 0, history: 0 });
  assert.ok(!(await offerK('item')).offer.pin, 'K không giữ mã');
});

test('hai tiến trình: K từ chối kèm lý do ⇒ A thấy lý do, vẫn đang chuyển (không tự huỷ), không kích hoạt được', { skip }, async () => {
  await db.transaction().execute((trx) => handover.offer(trx, tA, 'partner', { instance: 'oc-a', to: 'oc-k', actor: 'user:a' }));
  await cho(async () => (await offerK('partner'))?.offer?.status === 'offered');
  assert.equal((await dieuKhien('decline', { axis: 'partner', reason: 'chưa đối chiếu danh mục' })).status, 200);
  await cho(async () => (await offerA('partner'))?.offer?.status === 'declined');
  const a = await offerA('partner');
  assert.deepEqual([a.offer.declineReason, a.state], ['chưa đối chiếu danh mục', 'transferring']);
  const e = await db.transaction().execute((trx) => handover.activate(trx, tA, 'partner', { instance: 'oc-a', actor: 'user:a', eventPrefix: null, mapping: { entityType: 'partner', pairs: [] } })).catch((x) => x);
  assert.equal(e.details?.reason, 'NOT_CONFIRMED');
});

// [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — "lời mời chưa tới bên kia" đọc từ sổ giao thật: K tắt ⇒ đang thử lại (kèm lỗi, lần sau);
//   K bật lại ⇒ đã tới. Chạy CUỐI file (tắt / bật lại tiến trình K).
test('hai tiến trình: K tắt ⇒ lời mời retrying kèm lỗi; K bật lại ⇒ delivered (đọc thẳng event_deliveries)', { skip }, async () => {
  const dA = async (axis) => db.transaction().execute(async (trx) => offerDelivery(trx, tA, axis, (await offerA(axis)).offer));
  const item = await dA('item');
  assert.deepEqual([item.kind, item.state], ['confirmed', 'delivered'], 'thông điệp mới nhất của lời mời item đã tới K');
  assert.ok(item.deliveredAt && !item.lastError && !item.nextAt);

  const ch = k; const exited = new Promise((ok) => ch.once('exit', ok)); ch.kill(); await exited; k = null;
  await db.transaction().execute((trx) => handover.offer(trx, tA, 'warehouse', { instance: 'oc-a', to: 'oc-k', actor: 'user:a' }));
  assert.equal((await dA('warehouse')).state, 'sending', 'mới phát, chưa thử lần nào');
  await cho(async () => (await dA('warehouse')).state === 'retrying', 10_000);
  const w = await dA('warehouse');
  assert.ok(w.attempts >= 1 && w.lastError && w.nextAt && !w.deliveredAt, JSON.stringify(w));

  await batK();
  await cho(async () => (await offerK('warehouse'))?.offer?.status === 'offered');
  const w2 = await dA('warehouse');
  assert.deepEqual([w2.kind, w2.state, w2.lastError, w2.nextAt], ['offered', 'delivered', null, null]);
});
