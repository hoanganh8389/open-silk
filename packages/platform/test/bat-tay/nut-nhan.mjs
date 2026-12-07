// [2026-12-01 07:05 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.3 — bản cài NHẬN (K) của thử bắt tay chuyển chủ hai tiến trình / hai CSDL (fixture, KHÔNG phải app thật).
//   Tiến trình riêng, CSDL riêng (DATABASE_URL), mã bản cài riêng (BIZCITY_INSTANCE). Nhận HANDOVER_EVENTS.toReceiver từ A qua điểm nhận có chữ ký,
//   gửi HANDOVER_EVENTS.toGiver về A qua peer-delivery; handler bắt tay do lõi đăng ký (core/handover.js). Thao tác của NGƯỜI ở K (gõ mã, từ chối)
//   qua route điều khiển CHỈ có trong tệp thử này: POST /_dieu-khien/consent {axis, pin} · /_dieu-khien/decline {axis, reason}.
//   Biến: PEER_A (mã bản cài A), PEER_A_URL, SYNC_KEY, PORT, TENANT (slug). In một dòng JSON {port} khi sẵn sàng.
import Fastify from 'fastify';

const S = await import('../../dist/core/sync-inbound.js');
const X = await import('../../dist/core/sync-inbox.js');
const P = await import('../../dist/core/peer-delivery.js');
const { handover, HANDOVER_EVENTS } = await import('../../dist/core/handover.js');
const { registerErrorHandler } = await import('../../dist/core/http.js');
const { db } = await import('../../dist/db/client.js');

const KEY = process.env.SYNC_KEY;
const A = process.env.PEER_A;
const ME = process.env.BIZCITY_INSTANCE;
S.registerPeerSource({ instance: A, on: [...HANDOVER_EVENTS.toReceiver, 'bizcity.sync.receipt.issued'], keys: async () => ({ active: { k: KEY } }) });
// [2026-12-01 09:32 PM Johnny Chu - Chu Hoàng Anh] L-101 — khung viết trước ngắt mạch (S002-4b, mặc định 5 lỗi ⇒ ngắt 30 s): nhịp thử 200 ms đủ 5 lỗi trước khi bên gửi kịp phát hết gói ⇒ gói sau không được thử trong 30 s ⇒ hết giờ trên máy chậm. Ngắt mạch ngắn cho khung (vẫn dùng thật).
P.registerPeer({ instance: A, url: process.env.PEER_A_URL, on: [...HANDOVER_EVENTS.toGiver], key: async () => ({ keyId: 'k', secret: KEY }), lane: { breakerBaseMs: 500, breakerMaxMs: 2_000, baseDelayMs: 200, maxDelayMs: 800, timeoutMs: 3000 } });

const tenantId = async () => String((await db.selectFrom('tenants').select('id').where('code', '=', process.env.TENANT).executeTakeFirstOrThrow()).id);
const app = Fastify();
registerErrorHandler(app);
await S.mountSyncInbound(app);
app.post('/_dieu-khien/consent', async (req) => {
  const { axis, pin } = req.body;
  const t = await tenantId();
  return db.transaction().execute((trx) => handover.consent(trx, t, axis, { instance: ME, pin, actor: 'user:k' }));
});
app.post('/_dieu-khien/decline', async (req) => {
  const { axis, reason } = req.body;
  const t = await tenantId();
  return db.transaction().execute((trx) => handover.decline(trx, t, axis, { instance: ME, reason, actor: 'user:k' }));
});
await app.listen({ port: Number(process.env.PORT ?? 0), host: '127.0.0.1' });

let stopped = false;
const loop = async () => {
  while (!stopped) {
    try { await X.processInboxOnce(); await P.dispatchPeersOnce(); } catch (err) { process.stderr.write(`nut-nhan: ${err?.message ?? err}\n`); }
    await new Promise((ok) => setTimeout(ok, 100));
  }
};
void loop();
process.on('SIGTERM', async () => { stopped = true; await app.close(); await db.destroy(); process.exit(0); });
process.stdout.write(`${JSON.stringify({ port: app.server.address().port })}\n`);
