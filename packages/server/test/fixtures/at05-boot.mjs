// [2026-12-07 10:20 AM Johnny Chu - Chu Hoàng Anh] UAR AT-05 — tiến trình con: AT05_OP = install | boot. Module `esc5` khai `dir` = AT05_DIR.
//   boot: createServer(AT05_PROFILE, root = AT05_ROOT nếu có), in `JSON {state}` hoặc `JSON {error, details}`. Mỗi bước một tiến trình (server.close() huỷ pool).
process.env.OTEL_SDK_DISABLED = 'true';
const S = await import('../../dist/index.js');
const L = await import('@bizcity/platform/core/module-lifecycle');
const { closeDb } = await import('@bizcity/platform/db/client');
const out = (s) => process.stdout.write(`${s}\n`);

const esc5 = { manifest: { key: 'esc5', version: '1.0.0' }, dir: process.env.AT05_DIR };
const op = process.env.AT05_OP;
if (op === 'install') {
  out(`JSON ${JSON.stringify(await L.installModules([esc5], { by: 'test', connectionString: process.env.DATABASE_URL }))}`);
  await closeDb();
} else if (op === 'boot') {
  try {
    const s = await S.createServer({ profile: process.env.AT05_PROFILE, modules: [esc5], root: process.env.AT05_ROOT || undefined, tracing: false, observability: false });
    out(`JSON ${JSON.stringify({ state: s.status().modules.esc5 })}`);
    await s.close();
  } catch (e) { out(`JSON ${JSON.stringify({ error: e.code ?? e.message, details: e.details ?? [] })}`); }
} else throw new Error(`AT05_OP lạ: ${op}`);
out('END');
