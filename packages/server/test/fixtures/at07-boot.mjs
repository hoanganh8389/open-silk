// [2026-12-06 03:30 PM Johnny Chu - Chu Hoàng Anh] UAR AT-07 — tiến trình con: tiêm lỗi ở MỘT bước khởi động của createServer (AT07_MODE), in kết quả rồi
//   KẾT THÚC TỰ NHIÊN (không process.exit): tiến trình chỉ thoát khi không còn tài nguyên nào giữ vòng sự kiện (pool, socket, bộ hẹn giờ). Cha đo: thoát trong
//   thời hạn = đã dọn sạch; treo = rò tài nguyên.
//   In: `CODE <mã lỗi | ok>`, `STATE <trạng thái>` (nếu có server), `CONN <số kết nối của tiến trình này còn mở tới CSDL thử>`.
process.env.OTEL_SDK_DISABLED = 'true';
const { createRequire } = await import('node:module');
const net = await import('node:net');
const S = await import('../../dist/index.js');
const mode = process.env.AT07_MODE;
const out = (s) => process.stdout.write(`${s}\n`);

async function openConnections() {
  // đếm kết nối CỦA TIẾN TRÌNH NÀY tới CSDL thử: application_name của pool lõi không đặt ⇒ đếm theo client_port của chính pg (không có) ⇒ dùng pool của lõi
  const { pool } = await import('@bizcity/platform/db/client');
  return pool.totalCount;
}

let server;
try {
  if (mode === 'config') {
    delete process.env.DATABASE_URL;
    server = await S.createServer({ profile: 'dev' });
  } else if (mode === 'plan') {
    server = await S.createServer({ profile: 'dev', modules: [{ manifest: { key: 'at07-a', version: '1.0.0' }, requires: { modules: { 'khong-co': '^1' } } }] });
  } else if (mode === 'not-installed') {
    server = await S.createServer({ profile: 'production', modules: [{ manifest: { key: 'at07-chua-cai', version: '1.0.0' } }] });
  } else if (mode === 'lock-drift') {
    const lock = await S.computeLock({ app: { id: 'at07', version: '1.0.0' } });
    const bad = { ...lock, core: { version: '0.0.1' } }; bad.digest = S.lockDigest(bad);
    server = await S.createServer({ profile: 'production', lock: bad });
  } else if (mode === 'registry-drift') {
    const lock = await S.computeLock({ app: { id: 'at07', version: '1.0.0' }, registry: `sha256:${'0'.repeat(64)}` });
    server = await S.createServer({ profile: 'production', lock });
  } else if (mode === 'assembly') {
    const req = createRequire(new URL('../../../platform/package.json', import.meta.url));
    const { z } = req('zod');
    const { defineAction } = await import('@bizcity/platform/core/actions');
    const mk = () => defineAction({ id: 'at07.thu.doc', title: 't', permission: 'public', effect: 'read', idempotency: 'natural', input: z.object({}), output: z.object({}), expose: { http: { method: 'GET', path: '/at07' } }, async handler() { return {}; } });
    server = await S.createServer({ profile: 'dev', actions: [mk(), mk()] }); // hai đối tượng khác nhau cùng mã ⇒ registerActions ném
  } else if (mode === 'extend') {
    server = await S.createServer({ profile: 'dev', extend: () => { throw new Error('extend hỏng (có chủ ý)'); } });
  } else if (mode === 'listen') {
    const busy = net.createServer(); await new Promise((r) => busy.listen(0, '127.0.0.1', r));
    const port = busy.address().port;
    server = await S.createServer({ profile: 'dev' });
    try { await server.start({ port, host: '127.0.0.1' }); out('CODE ok'); } catch (e) { out(`CODE ${e.code ?? e.message}`); }
    out(`STATE ${server.status().state}`);
    await server.close();
    out(`STATE ${server.status().state}`);
    await new Promise((r) => busy.close(r));
  } else if (mode === 'restart') {
    // module ĐÃ cài ở tiến trình cha (installModules); hook ghi một dòng — start KHÔNG được chạy nó
    const req = createRequire(new URL('../../../platform/package.json', import.meta.url));
    const pg = req('pg');
    const mod = { manifest: { key: 'at07-mod', version: '1.0.0' }, lifecycle: { async onInstall() {
      const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
      try { await c.query('INSERT INTO at07_hook VALUES (2)'); } finally { await c.end(); }
    } } };
    server = await S.createServer({ profile: 'production', modules: [mod] });
    await server.start({ port: 0, host: '127.0.0.1' });
    out(`MODULES ${JSON.stringify(server.status().modules)}`);
    await server.close();
    out('CODE ok');
  } else if (mode === 'ok') {
    server = await S.createServer({ profile: 'dev' });
    await server.start({ port: 0, host: '127.0.0.1' });
    await server.close();
    out('CODE ok');
    out(`STATE ${server.status().state}`);
  } else throw new Error(`mode lạ: ${mode}`);
  if (mode !== 'listen' && mode !== 'ok' && mode !== 'restart') out('CODE ok');
} catch (e) {
  out(`CODE ${e.code ?? e.name ?? 'ERR'}`);
  out(`MSG ${String(e.message).slice(0, 200)}`);
}
if (mode !== 'config') out(`CONN ${await openConnections().catch(() => 'n/a')}`);
out('END');
// KHÔNG process.exit: tiến trình phải tự thoát nếu không còn gì giữ vòng sự kiện
