// [2026-11-30 11:13 PM Johnny Chu - Chu Hoàng Anh] S002-4d — bản cài B của khung thử hai bản cài / hai CSDL (fixture, KHÔNG phải app thật): tiến trình riêng,
//   CSDL riêng (DATABASE_URL), mã bản cài riêng (BIZCITY_INSTANCE), điểm nhận + vòng xử lý sổ nhận + vòng gửi biên nhận về A. In một dòng JSON {port} khi sẵn sàng.
//   Tiêm lỗi: FAULT_DROP_SUBJECT=<subject> ⇒ lần đầu nhận gói subject đó, ghi sổ nhận XONG rồi cắt kết nối trước khi trả lời (T03).
// Biến: DATABASE_URL, BIZCITY_INSTANCE (oc-b), PEER_A_URL (điểm nhận của A), SYNC_KEY, FAULT_DROP_SUBJECT, PORT (bật lại ở đúng cổng cũ).
import Fastify from 'fastify';
import { sql } from 'kysely';

const S = await import('../../dist/core/sync-inbound.js');
const X = await import('../../dist/core/sync-inbox.js');
const P = await import('../../dist/core/peer-delivery.js');
const W = await import('../../dist/core/sync-wire.js');
const { registerErrorHandler } = await import('../../dist/core/http.js');
const { db } = await import('../../dist/db/client.js');

const KEY = process.env.SYNC_KEY;
S.registerPeerSource({ instance: 'oc-a', on: ['thu.don.da-gui'], keys: async () => ({ active: { k: KEY } }) });
// [2026-12-01 09:32 PM Johnny Chu - Chu Hoàng Anh] L-101 — khung viết trước ngắt mạch (S002-4b, mặc định 5 lỗi ⇒ ngắt 30 s): nhịp thử 200 ms đủ 5 lỗi trước khi bên gửi kịp phát hết gói ⇒ gói sau không được thử trong 30 s ⇒ hết giờ trên máy chậm. Ngắt mạch ngắn cho khung (vẫn dùng thật).
P.registerPeer({ instance: 'oc-a', url: process.env.PEER_A_URL, on: [W.RECEIPT_EVENT_TYPE], key: async () => ({ keyId: 'k', secret: KEY }), lane: { breakerBaseMs: 500, breakerMaxMs: 2_000, baseDelayMs: 200, maxDelayMs: 1000 } });
// Nghiệp vụ của B: ghi phiếu vào bảng của B (b_don do test tạo), trả "đã ghi sổ" kèm chứng từ tạo ra.
X.registerInboxHandler({ type: 'thu.don.da-gui', module: 'thu', async handle(ctx, e) {
  const r = await sql`INSERT INTO b_don (goi, doc_ref, tong) VALUES (${e.id}::uuid, ${String(e.data.docRef ?? '')}, ${String(e.data.tong)}) RETURNING id::text`.execute(ctx.tx);
  return { outcome: 'posted', produced: [`b.phieu:${r.rows[0].id}`] };
} });

const app = Fastify();
registerErrorHandler(app);
const drop = process.env.FAULT_DROP_SUBJECT;
let dropped = false;
app.addHook('onSend', async (req, reply, payload) => {
  // Sổ nhận đã commit (receiveDelivery trả lời SAU commit) ⇒ cắt kết nối = "bên nhận ghi xong rồi mất phản hồi".
  if (drop && !dropped && req.url.endsWith('/inbound') && typeof req.body === 'string' && req.body.includes(`"subject":"${drop}"`)) { dropped = true; req.raw.socket.destroy(); }
  return payload;
});
await S.mountSyncInbound(app);
await app.listen({ port: Number(process.env.PORT ?? 0), host: '127.0.0.1' });

let stopped = false;
const loop = async () => {
  while (!stopped) {
    try { await X.processInboxOnce(); await P.dispatchPeersOnce(); } catch (err) { process.stderr.write(`nut-b: ${err?.message ?? err}\n`); }
    await new Promise((ok) => setTimeout(ok, 100));
  }
};
void loop();
process.on('SIGTERM', async () => { stopped = true; await app.close(); await db.destroy(); process.exit(0); });
process.stdout.write(`${JSON.stringify({ port: app.server.address().port })}\n`);
