// [2026-12-06 08:30 PM Johnny Chu - Chu Hoàng Anh] UAR AT-08 — tiến trình con: một kiểu trùng khoá (AT08_MODE), createServer (AT08_PROFILE), in kết quả rồi KẾT THÚC TỰ NHIÊN.
//   Registry là của cả tiến trình (portOverrides / diagnosticOverrides cộng dồn) ⇒ mỗi kịch bản một tiến trình.
//   In: `CODE <mã lỗi | ok>`, `MSG <thông báo>`, `DETAIL <chi tiết UarError, JSON>`, `REGISTRY <checks.registry | none>`, `READY <ok>`, `CONN <kết nối pool lõi còn mở>`.
process.env.OTEL_SDK_DISABLED = 'true';
const { createRequire } = await import('node:module');
const S = await import('../../dist/index.js');
const P = await import('@bizcity/platform/core/ports');
const D = await import('@bizcity/platform/system/diagnostics');
const out = (s) => process.stdout.write(`${s}\n`);
const mode = process.env.AT08_MODE;
const profile = process.env.AT08_PROFILE ?? 'production';

const PORT = P.definePort('at08.kho');
const check = (title, body) => ({ code: 'AT08_KIEM', layer: 'L1', level: 'warn', scoped: false, closeRef: 'none', title, fix: 'x', run: body });
const opts = { profile };
if (mode === 'port') { P.providePort(PORT, () => ({ ban: 'a' })); P.providePort(PORT, () => ({ ban: 'b' })); } // hai module cùng cấp một cổng
else if (mode === 'port-replaces') { P.providePort(PORT, () => ({ ban: 'a' })); P.providePort(PORT, () => ({ ban: 'b' }), { replaces: 'app thay cổng mặc định của module' }); }
else if (mode === 'port-reload') { for (let i = 0; i < 3; i += 1) P.providePort(PORT, () => ({ ban: 'a' })); } // buildApp chạy lại: cùng mã nguồn
else if (mode === 'diag') { D.registerDiagnostics([check('Kiểm A', async () => [])]); D.registerDiagnostics([check('Kiểm B', async () => [1])]); }
else if (mode === 'route') {
  const { z } = createRequire(new URL('../../../platform/package.json', import.meta.url))('zod');
  const { defineAction } = await import('@bizcity/platform/core/actions');
  const mk = (id) => defineAction({ id, title: 't', permission: 'public', effect: 'read', idempotency: 'natural', input: z.object({}), output: z.object({}), expose: { http: { method: 'GET', path: '/at08/cung' } }, async handler() { return {}; } });
  opts.actions = [mk('at08.thu.mot'), mk('at08.thu.hai')]; // hai action KHÁC mã, cùng đường HTTP
} else if (mode !== 'clean') throw new Error(`mode lạ: ${mode}`);

try {
  const server = await S.createServer(opts);
  const r = await server.readiness();
  out(`REGISTRY ${r.checks.registry ?? 'none'}`);
  out(`READY ${r.ok}`);
  await server.close();
  out('CODE ok');
} catch (e) {
  out(`CODE ${e.code ?? e.name ?? 'ERR'}`);
  out(`MSG ${String(e.message).slice(0, 300)}`);
  if (e.detail ?? e.details) out(`DETAIL ${JSON.stringify(e.detail ?? e.details)}`);
}
const { pool } = await import('@bizcity/platform/db/client');
out(`CONN ${pool.totalCount}`);
out('END');
