// [2026-12-01 02:30 PM Johnny Chu - Chu Hoàng Anh] T18 — một bản cài của khung thử BA bản cài / BA CSDL (fixture, KHÔNG phải app thật): tiến trình riêng,
//   CSDL riêng (DATABASE_URL), mã bản cài riêng (BIZCITY_INSTANCE), điểm nhận + vòng xử lý sổ nhận + vòng gửi. Cấu hình qua NUT_CFG (JSON):
//   { port, key, sources: [{ instance, on: [type] }], peers: [{ instance, url, on: [type] }], role: 'ke-toan' | 'kho' }.
//   role 'ke-toan' (B): nhận đơn của A ⇒ ghi phiếu vào b_don ⇒ PHÁT TIẾP 'ke.phieu.da-ghi' (cùng giao dịch) cho kho.
//   role 'kho' (C): nhận phiếu của B ⇒ ghi vào c_kho. In một dòng JSON {port} khi sẵn sàng.
import Fastify from 'fastify';
import { sql } from 'kysely';

const S = await import('../../dist/core/sync-inbound.js');
const X = await import('../../dist/core/sync-inbox.js');
const P = await import('../../dist/core/peer-delivery.js');
const { registerErrorHandler } = await import('../../dist/core/http.js');
const { db } = await import('../../dist/db/client.js');

const cfg = JSON.parse(process.env.NUT_CFG);
for (const s of cfg.sources) S.registerPeerSource({ instance: s.instance, on: s.on, keys: async () => ({ active: { k: cfg.key } }) });
// [2026-12-01 09:32 PM Johnny Chu - Chu Hoàng Anh] L-101 — khung viết trước ngắt mạch (S002-4b, mặc định 5 lỗi ⇒ ngắt 30 s): nhịp thử 200 ms đủ 5 lỗi trước khi bên gửi kịp phát hết gói ⇒ gói sau không được thử trong 30 s ⇒ hết giờ trên máy chậm. Ngắt mạch ngắn cho khung (vẫn dùng thật).
for (const p of cfg.peers) P.registerPeer({ instance: p.instance, url: p.url, on: p.on, key: async () => ({ keyId: 'k', secret: cfg.key }), lane: { breakerBaseMs: 500, breakerMaxMs: 2_000, baseDelayMs: 200, maxDelayMs: 800, timeoutMs: 3000, maxAttempts: 200, breakerBaseMs: 200, breakerMaxMs: 600 } });

if (cfg.role === 'ke-toan') {
  X.registerInboxHandler({ type: 'thu.don.da-gui', module: 'ke', async handle(ctx, e) {
    const r = await sql`INSERT INTO b_don (goi, doc_ref, tong) VALUES (${e.id}::uuid, ${String(e.data.docRef ?? '')}, ${String(e.data.tong)}) RETURNING id::text`.execute(ctx.tx);
    const phieu = `b.phieu:${r.rows[0].id}`;
    await ctx.emit('ke.phieu.da-ghi', { phieu, tong: String(e.data.tong), docRef: String(e.data.docRef ?? '') }, { subject: phieu });
    return { outcome: 'posted', produced: [phieu] };
  } });
}
if (cfg.role === 'kho') {
  X.registerInboxHandler({ type: 'ke.phieu.da-ghi', module: 'kho', async handle(ctx, e) {
    const r = await sql`INSERT INTO c_kho (goi, phieu, tong) VALUES (${e.id}::uuid, ${String(e.data.phieu)}, ${String(e.data.tong)}) RETURNING id::text`.execute(ctx.tx);
    return { outcome: 'posted', produced: [`c.xuat:${r.rows[0].id}`] };
  } });
}

const app = Fastify();
registerErrorHandler(app);
await S.mountSyncInbound(app);
await app.listen({ port: Number(cfg.port ?? 0), host: '127.0.0.1' });

let stopped = false;
const loop = async () => {
  while (!stopped) {
    try { await X.processInboxOnce(); await P.dispatchPeersOnce(); } catch (err) { process.stderr.write(`nut ${process.env.BIZCITY_INSTANCE}: ${err?.message ?? err}\n`); }
    await new Promise((ok) => setTimeout(ok, 100));
  }
};
void loop();
process.on('SIGTERM', async () => { stopped = true; await app.close(); await db.destroy(); process.exit(0); });
process.stdout.write(`${JSON.stringify({ port: app.server.address().port })}\n`);
