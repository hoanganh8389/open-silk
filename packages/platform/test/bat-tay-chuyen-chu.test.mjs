// [2026-12-01 06:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — bắt tay chuyển chủ chạy thật trên CSDL: hai bản cài A (cake-1, bên giao) và K (ketoan-1, bên nhận)
//   là hai đơn vị; thông điệp đi đúng đường thật event_outbox (bên gửi) ⇒ event_inbox (bên nhận) ⇒ processInboxOnce ⇒ handler đã đăng ký (chỉ bỏ qua mạng + chữ ký —
//   khung hai bản cài #151 đã chứng minh phần đó). Ca: trọn chuỗi có một lần sai mã · từ chối rồi huỷ · năm lần sai ⇒ khoá ⇒ cấp mã mới · gói giả nguồn ·
//   lời mời cũ tới trễ (L-100) · mã KHÔNG xuất hiện ngoài offer.pin của bên giao (sự kiện, sổ nhận, history).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_bat_tay');
const { handover, HANDOVER_EVENTS, offerDelivery } = await import('../dist/core/handover.js');
const { dataAuthority } = await import('../dist/core/master-data.js');
const { processInboxOnce } = await import('../dist/core/sync-inbox.js');
const { configureInstance } = await import('../dist/core/instance.js');
const { db } = await import('../dist/db/client.js');

const A = 'cake-1', K = 'ketoan-1';
let tA, tK, c;
const tx = (fn) => db.transaction().execute(fn);
before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'ban-a'); tK = await themDonVi(url, 'ban-k');
  c = new pg.Client({ connectionString: url }); await c.connect();
  configureInstance(K); // handler sổ nhận của bên nhận đọc mã bản cài của tiến trình; thao tác bên giao truyền `instance` tường minh
  for (const axis of ['item', 'partner', 'warehouse', 'org_unit', 'uom']) await tx((trx) => dataAuthority.ensureLocal(trx, tA, axis, A));
});
after(async () => { await c?.end(); await db.destroy(); });

const relayed = new Set();
/** Chuyển các sự kiện bizcity.authority.* CHƯA chuyển từ `from` sang sổ nhận của `to` (đúng khuôn SyncEvent), rồi xử lý sổ nhận bên `to`. */
async function relay(from, to, { source, only = () => true, keep = false } = {}) {
  const fromI = from === tA ? A : K;
  const rows = (await c.query(`SELECT id::text, type, version, subject, data, occurred_at FROM event_outbox WHERE tenant_id = $1 AND type LIKE 'bizcity.authority.%' ORDER BY seq`, [from])).rows;
  for (const r of rows) {
    if (relayed.has(r.id) || !only(r)) continue;
    if (!keep) relayed.add(r.id);
    const ev = { id: r.id, type: r.type, version: r.version, tenant: 'x', occurredAt: new Date(r.occurred_at).toISOString(), source: { module: 'bizcity.platform', instance: source ?? fromI }, subject: r.subject, actor: { kind: 'system', id: 'bizcity.handover' }, data: r.data };
    const h = `sha256:${createHash('sha256').update(JSON.stringify(ev)).digest('hex')}`;
    await c.query(`INSERT INTO event_inbox (tenant_id, source_instance, event_id, type, version, subject, body_hash, event, key_id, receipt) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'k', '{}') ON CONFLICT DO NOTHING`,
      [to, source ?? fromI, r.id, r.type, r.version, r.subject, h, JSON.stringify(ev)]);
  }
  // processInboxOnce xử lý một gói mỗi subject mỗi lượt (giữ thứ tự) ⇒ chạy tới khi hết gói chờ, như vòng xử lý thật
  for (let i = 0; i < 20; i++) { const r = await processInboxOnce({ tenantId: to }); if (!r.processed && !r.failed && !r.retry) break; }
}
const row = async (t, axis) => (await c.query('SELECT owner_instance o, state s, epoch e, offer, history FROM data_authority WHERE tenant_id = $1 AND axis = $2', [t, axis])).rows[0];
const oops = (p) => p.then(() => 'OK', (e) => e?.details?.reason ?? e?.code ?? e?.message);
const wrongPin = (p) => String((Number(p) + 1) % 10_000).padStart(4, '0');

test('trọn chuỗi: mời ⇒ sai mã một lần ⇒ đúng mã ⇒ bên nhận nhận chủ ⇒ bên giao kích hoạt đúng epoch; mã không lọt ra ngoài', { skip }, async () => {
  const { pin, offer } = await tx((trx) => handover.offer(trx, tA, 'item', { instance: A, to: K, actor: 'user:1', reason: 'nối kế toán' }));
  assert.match(pin, /^\d{4}$/);
  assert.deepEqual([offer.role, offer.status, offer.to, offer.attemptsLeft], ['giver', 'open', K, 5]);
  assert.equal(await oops(tx((trx) => handover.activate(trx, tA, 'item', { instance: A, actor: 'user:1', eventPrefix: null, mapping: { entityType: 'item', pairs: [] } }))), 'NOT_CONFIRMED', 'chưa ai đồng ý ⇒ không gắn');

  await relay(tA, tK);
  let k = await row(tK, 'item');
  assert.deepEqual([k.offer.role, k.offer.status, k.offer.from, k.s, k.e], ['receiver', 'offered', A, 'local', 1], 'bên nhận thấy lời mời, trục chưa đổi');

  await tx((trx) => handover.consent(trx, tK, 'item', { instance: K, pin: wrongPin(pin), actor: 'user:9' }));
  assert.equal((await row(tK, 'item')).offer.status, 'consent_sent');
  assert.equal(await oops(tx((trx) => handover.consent(trx, tK, 'item', { instance: K, pin, actor: 'user:9' }))), 'WAITING_CONFIRMATION');
  await relay(tK, tA); await relay(tA, tK);
  assert.deepEqual([(await row(tA, 'item')).offer.code.attempts, (await row(tK, 'item')).offer.status, (await row(tK, 'item')).offer.attemptsLeft], [1, 'offered', 4], 'sai mã ⇒ còn 4 lần, gõ lại được');
  assert.equal((await row(tK, 'item')).e, 1, 'sai mã ⇒ bên nhận KHÔNG nhận chủ');

  await tx((trx) => handover.consent(trx, tK, 'item', { instance: K, pin, actor: 'user:9' }));
  await relay(tK, tA);
  assert.equal((await row(tA, 'item')).offer.status, 'confirmed');
  await relay(tA, tK); // confirmed ⇒ K nhận chủ, phát accepted
  k = await row(tK, 'item');
  assert.deepEqual([k.offer.status, k.o, k.s, k.e], ['accepted', K, 'local', 2], 'chỉ sau khi bên giao xác nhận mã đúng mới nhận chủ (epoch vượt bên giao)');
  await relay(tK, tA);
  assert.equal((await row(tA, 'item')).offer.peerEpoch, 2);
  assert.equal(await oops(tx((trx) => handover.activate(trx, tA, 'item', { instance: A, actor: 'user:1', ownerEpoch: 3, eventPrefix: null, mapping: { entityType: 'item', pairs: [] } }))), 'EPOCH_MISMATCH');
  const a = await tx((trx) => handover.activate(trx, tA, 'item', { instance: A, actor: 'user:1', eventPrefix: null, mapping: { entityType: 'item', pairs: [] } }));
  assert.deepEqual([a.ownerInstance, a.state, a.epoch], [K, 'replica', 2], 'kích hoạt với epoch bên nhận công bố');
  assert.equal((await row(tA, 'item')).offer.status, 'activated');

  // mã chỉ nằm ở offer.pin của bên giao
  const leak = (await c.query(`SELECT
      (SELECT count(*) FROM event_outbox WHERE data::text LIKE '%' || $1 || '%')::int AS outbox,
      (SELECT count(*) FROM event_inbox WHERE event::text LIKE '%' || $1 || '%')::int AS inbox,
      (SELECT count(*) FROM data_authority WHERE history::text LIKE '%' || $1 || '%')::int AS history`, [`"${pin}"`])).rows[0];
  assert.deepEqual(leak, { outbox: 0, inbox: 0, history: 0 }, 'mã không vào sự kiện, sổ nhận, lịch sử');
  assert.ok((await row(tK, 'item')).offer.salt && !('pin' in (await row(tK, 'item')).offer), 'bên nhận không giữ mã');
});

test('từ chối: bên giao thấy lý do, không kích hoạt được; tự bấm Huỷ ⇒ bên nhận thấy lời mời đã rút', { skip }, async () => {
  await tx((trx) => handover.offer(trx, tA, 'partner', { instance: A, to: K, actor: 'user:1' }));
  await relay(tA, tK);
  await tx((trx) => handover.decline(trx, tK, 'partner', { instance: K, reason: 'chưa đối chiếu xong danh mục', actor: 'user:9' }));
  await relay(tK, tA);
  const a = await row(tA, 'partner');
  assert.deepEqual([a.offer.status, a.offer.declineReason, a.s], ['declined', 'chưa đối chiếu xong danh mục', 'transferring'], 'bên giao KHÔNG tự huỷ');
  assert.equal(await oops(tx((trx) => handover.activate(trx, tA, 'partner', { instance: A, actor: 'user:1', eventPrefix: null, mapping: { entityType: 'partner', pairs: [] } }))), 'NOT_CONFIRMED');
  assert.ok(a.history.some((h) => h.op === 'peer_declined' && h.reason === 'chưa đối chiếu xong danh mục'));
  await tx((trx) => handover.withdraw(trx, tA, 'partner', { instance: A, actor: 'user:1' }));
  await relay(tA, tK);
  assert.equal((await row(tA, 'partner')).s, 'local');
  assert.equal((await row(tK, 'partner')).offer.status, 'declined', 'đã từ chối ⇒ lời rút không đổi trạng thái bên nhận');
  assert.equal(await oops(tx((trx) => handover.consent(trx, tK, 'partner', { instance: K, pin: '0000', actor: 'user:9' }))), 'OFFER_CLOSED');
});

test('năm lần sai ⇒ khoá ở cả hai bên; cấp mã mới ⇒ gõ lại được với salt mới; mã cũ không còn dùng được', { skip }, async () => {
  const { pin } = await tx((trx) => handover.offer(trx, tA, 'warehouse', { instance: A, to: K, actor: 'user:1' }));
  await relay(tA, tK);
  for (let i = 0; i < 5; i++) {
    await tx((trx) => handover.consent(trx, tK, 'warehouse', { instance: K, pin: wrongPin(pin), actor: 'user:9' }));
    await relay(tK, tA); await relay(tA, tK);
  }
  assert.deepEqual([(await row(tA, 'warehouse')).offer.status, (await row(tK, 'warehouse')).offer.status], ['locked', 'code_dead']);
  assert.equal(await oops(tx((trx) => handover.consent(trx, tK, 'warehouse', { instance: K, pin, actor: 'user:9' }))), 'PAIRING_CODE_DEAD');
  const oldSalt = (await row(tK, 'warehouse')).offer.salt;
  const re = await tx((trx) => handover.reissue(trx, tA, 'warehouse', { actor: 'user:1' }));
  await relay(tA, tK);
  const k = (await row(tK, 'warehouse')).offer;
  assert.deepEqual([k.status, k.salt !== oldSalt, re.offer.attemptsLeft], ['offered', true, 5]);
  if (re.pin !== pin) {
    await tx((trx) => handover.consent(trx, tK, 'warehouse', { instance: K, pin, actor: 'user:9' })); // mã CŨ
    await relay(tK, tA);
    assert.equal((await row(tA, 'warehouse')).offer.code.attempts, 1, 'mã cũ sau khi cấp mới bị tính là sai');
    await relay(tA, tK);
  }
  await tx((trx) => handover.consent(trx, tK, 'warehouse', { instance: K, pin: re.pin, actor: 'user:9' }));
  await relay(tK, tA);
  assert.equal((await row(tA, 'warehouse')).offer.status, 'confirmed');
});

test('gói giả nguồn: lời đồng ý ký bởi bản cài khác bị từ chối, không đếm lần thử; lời mời cho bản cài khác bị bỏ qua', { skip }, async () => {
  const { pin } = await tx((trx) => handover.offer(trx, tA, 'org_unit', { instance: A, to: K, actor: 'user:1' }));
  await relay(tA, tK);
  await tx((trx) => handover.consent(trx, tK, 'org_unit', { instance: K, pin, actor: 'user:9' }));
  await relay(tK, tA, { source: 'kiot-1', keep: true }); // cùng gói nhưng do kiot-1 ký
  assert.deepEqual([(await row(tA, 'org_unit')).offer.status, (await row(tA, 'org_unit')).offer.code.attempts], ['open', 0], 'không xác nhận, không đếm');
  const r = (await c.query(`SELECT reason FROM event_inbox WHERE tenant_id = $1 AND source_instance = 'kiot-1' ORDER BY id DESC LIMIT 1`, [tA])).rows[0];
  assert.equal(r.reason, 'SOURCE_MISMATCH');
  await relay(tK, tA); // đúng nguồn
  assert.equal((await row(tA, 'org_unit')).offer.status, 'confirmed');
  // lời mời gửi cho bản cài khác: bên nhận này bỏ qua
  await tx((trx) => handover.offer(trx, tA, 'uom', { instance: A, to: 'kiot-1', actor: 'user:1' }));
  await relay(tA, tK);
  assert.equal((await row(tK, 'uom'))?.offer ?? null, null);
  // [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — không có kênh tới kiot-1 (không registerPeer) ⇒ màn phải thấy 'lời mời không có đường tới bên kia'
  assert.equal(await tx((trx) => offerDelivery(trx, tA, 'uom', null)), null, 'không có lời mời ⇒ null');
  const dd = await tx(async (trx) => offerDelivery(trx, tA, 'uom', (await row(tA, 'uom')).offer));
  assert.deepEqual([dd.kind, dd.state, dd.attempts, dd.lastError, dd.deliveredAt], ['offered', 'no_route', 0, null, null]);
  // bên nhận: thông điệp mới nhất của K trong lời mời org_unit là accepted (relay ở trên đã chuyển confirmed của A; khung này chuyển tay, không kênh) ⇒ no_route
  const dk = await tx(async (trx) => offerDelivery(trx, tK, 'org_unit', (await row(tK, 'org_unit')).offer));
  assert.deepEqual([dk.kind, dk.state], ['accepted', 'no_route']);
});

test('L-100 trên CSDL thật: lời mời cũ tới trễ không ghi đè lời mời mới ở bên nhận', { skip }, async () => {
  await tx((trx) => dataAuthority.ensureLocal(trx, tA, 'price_list', A));
  await tx((trx) => handover.offer(trx, tA, 'price_list', { instance: A, to: K, actor: 'user:1' }));
  const first = (await c.query(`SELECT id::text FROM event_outbox WHERE tenant_id = $1 AND type = 'bizcity.authority.offered' AND data->>'axis' = 'price_list' ORDER BY seq`, [tA])).rows[0].id;
  await tx((trx) => handover.withdraw(trx, tA, 'price_list', { instance: A, actor: 'user:1' }));
  const { pin } = await tx((trx) => handover.offer(trx, tA, 'price_list', { instance: A, to: K, actor: 'user:1' }));
  await relay(tA, tK, { only: (r) => r.id !== first }); // lời mời mới tới trước, lời rút của lời cũ bị bỏ qua
  await tx((trx) => handover.consent(trx, tK, 'price_list', { instance: K, pin, actor: 'user:9' }));
  const before = (await row(tK, 'price_list')).offer;
  await relay(tA, tK); // lời mời CŨ tới trễ
  const after = (await row(tK, 'price_list')).offer;
  assert.deepEqual([after.id, after.seq, after.status], [before.id, 2, 'consent_sent']);
});

test('HANDOVER_EVENTS: chín loại sự kiện đúng khuôn để app khai vào peer / peer source', () => {
  assert.deepEqual(HANDOVER_EVENTS.toReceiver, ['bizcity.authority.offered', 'bizcity.authority.reissued', 'bizcity.authority.wrong', 'bizcity.authority.code-dead', 'bizcity.authority.confirmed', 'bizcity.authority.withdrawn']);
  assert.deepEqual(HANDOVER_EVENTS.toGiver, ['bizcity.authority.consent', 'bizcity.authority.declined', 'bizcity.authority.accepted']);
});
