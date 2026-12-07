// [2026-12-05 07:38 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 12 (Trust T02 · LEAN-3, L-164) — migration 0023 phủ MỌI khoá ngoại của lõi bằng chỉ mục và chạy lại được.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { csdlTrong, skip } from './_csdl.mjs';

const url = await csdlTrong('oc_t_chi_muc_fk');
process.env.DATABASE_URL ??= url ?? 'postgres://x@localhost/x';
const { runMigrations } = await import('../dist/db/migrate.js');
const { PLATFORM_MIGRATIONS_DIR } = await import('../dist/db/paths.js');
const L = await import('../dist/db/lean-check.js');
let c;
after(async () => { await c?.end(); });

test('0023: sau mọi migration lõi không còn khoá ngoại thiếu chỉ mục; chạy lại 0023 không đổi gì; tên chỉ mục không đụng chỉ mục cũ', { skip }, async () => {
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'platform', dir: PLATFORM_MIGRATIONS_DIR }] });
  const lean3 = async () => (await L.leanCheck(c)).filter((f) => f.rule === 'LEAN-3.fk-khong-cm').map((f) => f.key);
  assert.deepEqual(await lean3(), [], 'mọi khoá ngoại có chỉ mục đúng cột đầu');
  const dem = async () => Number((await c.query("SELECT count(*) FROM pg_indexes WHERE schemaname = 'public'")).rows[0].count);
  const truoc = await dem();
  const sql = readFileSync(new URL('../db/migrations/0023_platform_chi_muc_khoa_ngoai.sql', import.meta.url), 'utf8');
  await c.query(sql);
  assert.equal(await dem(), truoc, 'chạy lại ⇒ không thêm chỉ mục (IF NOT EXISTS)');
  const moi = [...sql.matchAll(/EXISTS (\w+) ON/g)].map((m) => m[1]);
  assert.equal(moi.length, 14);
  const co = new Set((await c.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'")).rows.map((r) => r.indexname));
  for (const n of moi) assert.ok(co.has(n), `thiếu chỉ mục ${n} (tên có thể trùng chỉ mục cũ ⇒ IF NOT EXISTS bỏ qua lặng lẽ)`);
  const def = (await c.query("SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'user_sessions_user_fk_idx'")).rows[0]?.indexdef ?? '';
  assert.doesNotMatch(def, /WHERE/, 'chỉ mục khoá ngoại phải đầy đủ (không từng phần)');
});
