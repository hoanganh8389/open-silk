// [2026-12-07 04:00 AM Johnny Chu - Chu Hoàng Anh] UAR AT-15 — tiến trình con: AT15_OP = install | uninstall | boot. `boot` = createServer production với module `unx`
//   (KHÔNG khai `dir`), gọi route của nó, in `JSON {state, route, modules}`. server.close() huỷ pool CSDL của tiến trình ⇒ mỗi bước một tiến trình.
process.env.OTEL_SDK_DISABLED = 'true';
const { createRequire } = await import('node:module');
const { z } = createRequire(new URL('../../../platform/package.json', import.meta.url))('zod');
const S = await import('../../dist/index.js');
const L = await import('@bizcity/platform/core/module-lifecycle');
const { defineAction } = await import('@bizcity/platform/core/actions');
const { closeDb } = await import('@bizcity/platform/db/client');
const out = (s) => process.stdout.write(`${s}\n`);

const xem = defineAction({ id: 'unx.thu.xem', title: 'xem', permission: 'public', effect: 'read', idempotency: 'natural', input: z.object({}), output: z.object({ ok: z.boolean() }),
  expose: { http: { method: 'GET', path: '/api/v1/unx/xem' } }, async handler() { return { ok: true }; } });
const unx = { manifest: { key: 'unx', version: '1.0.0' }, actions: [xem] };
const op = process.env.AT15_OP;
if (op === 'install') {
  out(`JSON ${JSON.stringify(await L.installModules([unx], { by: 'test', hashOf: L.hashOfIdentity, connectionString: process.env.DATABASE_URL }))}`);
  await closeDb();
} else if (op === 'uninstall') {
  out(`JSON ${JSON.stringify(await L.uninstallModules([unx], ['unx'], { by: 'test' }))}`);
  await closeDb();
} else if (op === 'boot') {
  const s = await S.createServer({ profile: 'production', modules: [unx], tracing: false, observability: false });
  const r = await s.app.inject({ method: 'GET', url: '/api/v1/unx/xem' });
  const ready = await s.readiness();
  // ready.ok không so: vai đăng nhập của CSDL thử là superuser (production báo fail — AT-17)
  out(`JSON ${JSON.stringify({ state: s.status().modules.unx, mounted: s.app.hasRoute({ method: 'GET', url: '/api/v1/unx/xem' }), route: r.statusCode, modules: ready.checks.modules })}`);
  await s.close();
} else throw new Error(`AT15_OP lạ: ${op}`);
out('END');
