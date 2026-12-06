// [2026-12-07 06:20 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 — tiến trình con: một app thật trên lõi đã build, có ĐỦ các đường gửi ra ngoài thật
//   (mọi đường đều mở kết nối HTTP tới "dịch vụ ngoài" giả của cha — AT21_EXT), rồi chạy từng đường một lần và in kết quả:
//   thư giao dịch (bộ gửi thư của app dùng fetch) · kênh thông báo zalo (bộ gửi dùng fetch) · giao tới bản cài khác (peer-delivery) tới đích ngoài
//   và tới đích sandbox (AT21_SANDBOX) · mã module gọi fetch (cổng thanh toán) · http.request (hoá đơn điện tử) · `import { request } from 'node:http'`.
//   Cấu hình staging / live do cha đặt qua env (OPENSILK_ENV, OPENSILK_EGRESS, OPENSILK_EGRESS_ALLOW).
process.env.OTEL_SDK_DISABLED = 'true';
import http, { request as namedRequest } from 'node:http';
import { createRequire } from 'node:module';
const pg = createRequire(new URL('../../../platform/package.json', import.meta.url))('pg');

const EXT = process.env.AT21_EXT;
const SANDBOX = process.env.AT21_SANDBOX;
const out = {};
const errCode = (e) => e?.code ?? e?.name ?? String(e);

const S = await import('../../dist/index.js').catch((e) => { process.stderr.write(`IMPORT ${e.stack}\n`); process.exit(3); });
const P = (m) => import(`../../../platform/dist/core/${m}.js`);
const { emitEvent, registerSubscribers, dispatchOnce } = await P('events');
const Pd = await P('peer-delivery');
const N = await P('notify-rules');
const M = await P('mailer');
const { db } = await import('../../../platform/dist/db/client.js');

const post = async (path, body) => { const r = await fetch(`${EXT}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); await r.text(); };
// bộ gửi thư THẬT của app (gửi qua HTTP tới "dịch vụ thư")
M.registerMailer({ configured: async () => true, send: async (_trx, m) => post('/mail', { to: m.to, link: m.link }) });
// kênh zalo THẬT (gửi qua HTTP tới "Zalo OA")
N.registerNotificationChannel({ channel: 'zalo', configured: async () => true, send: async (_trx, m) => post('/zalo', { user: m.userId, title: m.title }) });
registerSubscribers(N.defineNotificationRule({ id: 'at21.don-moi', module: 'at21', on: 'at21.don.da-tao', to: { userId: '1' }, title: 'Đơn mới', channels: ['zalo'] }));
const KEY = async () => ({ keyId: 'k1', secret: 'thu-khoa-at21-0001' });
Pd.registerPeer({ instance: 'p-ngoai', from: 'oc-at21', url: `${EXT}/peer`, on: ['at21.don.da-tao'], key: KEY });
Pd.registerPeer({ instance: 'p-sandbox', from: 'oc-at21', url: `${SANDBOX}/peer`, on: ['at21.don.da-tao'], key: KEY });

let server;
try {
  server = await S.createServer({ profile: 'dev', tracing: false, observability: false });
} catch (e) {
  process.stdout.write(`BOOT_FAILED ${errCode(e)}\n`);
  process.stderr.write(`${e.message}\n`);
  await db.destroy().catch(() => {});
  process.exitCode = 2;
  process.exit();
}
const r = await server.readiness();
out.status = server.status().egress;
out.readyEgress = r.checks.egress ?? null;

// đơn vị + người nhận
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
const t = (await c.query("INSERT INTO tenants (id, code, name) VALUES ((SELECT coalesce(max(id), 0) + 1 FROM tenants), 'at21', 'AT21') RETURNING id::text AS id")).rows[0].id;
await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, is_active) VALUES (1, $1, 'nhan-that@khach.vn', 'Khách', 'x', 'owner', true)", [t]);

// ① thư giao dịch
try {
  await M.currentMailer().send(db, { tenantId: t, userId: '1', to: 'nhan-that@khach.vn', kind: 'password_reset', locale: 'vi', fromName: 'AT21', subject: 'Đặt lại', text: 'x', link: 'https://app/#ma-bi-mat-at21', idempotencyKey: 'password_reset:1' });
  out.mail = 'ok';
} catch (e) { out.mail = errCode(e); }

// ② + ③ một sự kiện ⇒ kênh zalo (subscriber) + hai peer
const ev = await db.transaction().execute((trx) => emitEvent(trx, { tenantId: t, type: 'at21.don.da-tao', subject: 'at21.don:1', source: 'at21', data: { id: 1 }, actor: { kind: 'system', id: 'at21' } }));
await dispatchOnce();
out.notifyRows = (await c.query("SELECT count(*)::int AS n FROM notification_deliveries WHERE rule_id = 'at21.don-moi'")).rows[0].n;
out.peerOut = await Pd.dispatchPeersOnce({ instances: ['p-ngoai'] });
out.peerSandbox = await Pd.dispatchPeersOnce({ instances: ['p-sandbox'] });
const evId = ev ?? (await c.query("SELECT id::text FROM event_outbox WHERE type = 'at21.don.da-tao'")).rows[0].id;
out.peerRow = (await c.query(
  "SELECT status, attempts, started_attempts, (next_at > now() + interval '5 minutes') AS held FROM event_deliveries WHERE event_id = $1 AND consumer LIKE '%p-ngoai%'", [evId])).rows[0] ?? null;

// ④ mã module gọi thẳng mạng
try { const res = await fetch(`${EXT}/pay`, { method: 'POST', body: '{"amount":100000}' }); await res.text(); out.pay = 'sent'; } catch (e) { out.pay = errCode(e); }
const viaRequest = (fn, path) => new Promise((ok) => {
  try {
    const u = new URL(`${EXT}${path}`);
    const req = fn({ hostname: u.hostname, port: u.port, path, method: 'POST' }, (res) => { res.resume(); res.on('end', () => ok('sent')); });
    req.on('error', (e) => ok(errCode(e)));
    req.end('{"invoice":1}');
  } catch (e) { ok(errCode(e)); }
});
out.invoice = await viaRequest(http.request, '/invoice');
out.named = await viaRequest(namedRequest, '/named');
out.stats = S.egressStats().neutralized;

await c.end();
await server.close();
process.stdout.write(`RESULT ${JSON.stringify(out)}\n`);
