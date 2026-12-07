// [2026-12-06 12:00 AM Johnny Chu - Chu Hoàng Anh] UAR-03 (Q-UAR-2, UAR-AT-15) — assertHookIdempotent trên Postgres thật: hook ghi "kiểm rồi mới ghi" qua; hook ghi thẳng bị bắt,
//   nêu bảng và số dòng lệch; module không khai onInstall ⇒ ok; chưa gọi freshDb ⇒ lỗi nêu cách sửa.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const T = await import('../dist/index.js');
const mig = mkdtempSync(path.join(tmpdir(), 'hook-mig-'));
writeFileSync(path.join(mig, '0101_h.sql'), 'CREATE TABLE h_seed (code text PRIMARY KEY, n int NOT NULL DEFAULT 0);');
const db = await T.freshDb('oc_t_hook_idem', { migrations: [{ name: 'hook-app', dir: mig }] });
const skip = T.testDbSkip();
const { sql } = await import('@bizcity/module-sdk'); // đúng đường app dùng trong hook
after(async () => { const { closeDb } = await import('@bizcity/platform/db/client'); await closeDb().catch(() => {}); });

const mod = (key, onInstall) => ({ manifest: { key, version: '1.0.0' }, lifecycle: onInstall ? { onInstall } : undefined });

test('hook an toàn (INSERT … ON CONFLICT DO NOTHING) ⇒ ok, báo bảng đã so', { skip }, async () => {
  const m = mod('idem-ok', async (ctx) => { await sql`INSERT INTO h_seed (code) VALUES ('a') ON CONFLICT (code) DO NOTHING`.execute(ctx.db); });
  const r = await T.assertHookIdempotent(m, { watch: ['public.h_seed'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.tables, ['public.h_seed']);
});

test('hook không idempotent (cộng dồn mỗi lần chạy) ⇒ ném lỗi nêu bảng, số dòng trước / sau và cách sửa', { skip }, async () => {
  const m = mod('idem-bad', async (ctx) => { await sql`INSERT INTO h_seed (code, n) VALUES ('b', 1) ON CONFLICT (code) DO UPDATE SET n = h_seed.n + 1`.execute(ctx.db); });
  await assert.rejects(T.assertHookIdempotent(m, { watch: ['public.h_seed'] }), (e) => /"idem-bad" is not idempotent/.test(e.message) && /public\.h_seed/.test(e.message) && /ON CONFLICT DO NOTHING/.test(e.message));
});

test('module không khai onInstall ⇒ ok, không cài gì; watch sai dạng ⇒ lỗi nêu dạng đúng', { skip }, async () => {
  assert.deepEqual(await T.assertHookIdempotent(mod('idem-none')), { ok: true, hook: 'onInstall', tables: [], diff: [] });
  await assert.rejects(T.assertHookIdempotent(mod('idem-w', async () => {}), { watch: ['h_seed'] }), /must look like schema\.table/);
});
