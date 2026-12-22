// [2026-12-22 09:36 PM Johnny Chu - Chu Hoàng Anh] MIG-AFTER (L-236, lặp L-203) — tệp khai `after` trong migrations.meta.json hoãn theo khi tệp nó cần bị app hoãn,
//   bắc cầu; runMigrations và pendingMigrations cùng một luật; app bỏ hoãn ⇒ lần sau áp đủ theo thứ tự. Ca đối chứng: KHÔNG khai `after` ⇒ vỡ đúng như 0.9.10.
//   Chạy: TEST_DATABASE_URL=… node --test packages/platform/test/mig-after.test.mjs (cần dist: pnpm --filter @bizcity/platform build)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';

const { csdlTrong } = await import('./_csdl.mjs');
const url = await csdlTrong('oc_t_mig_after');
process.env.DATABASE_URL ??= url ?? 'postgres://x@localhost/x';
const { runMigrations, pendingMigrations } = await import('../dist/db/migrate.js');
const skip = !url && 'không có TEST_DATABASE_URL';
const TMP = mkdtempSync(path.join(tmpdir(), 'mig-after-'));
after(() => rmSync(TMP, { recursive: true, force: true }));

const FILES = {
  '0001_bang_goc.sql': 'CREATE TABLE goc (id int);',
  '0002_doc_lap.sql': 'CREATE TABLE doc_lap (id int);',
  '0003_them_cot.sql': 'ALTER TABLE goc ADD COLUMN them int;',
  '0004_them_nua.sql': 'ALTER TABLE goc ADD COLUMN nua int;',
};
let n = 0;
/** Thư mục migration mới; `afters` = { tệp: [tệp cần] } ghi vào migrations.meta.json (null ⇒ không có meta). */
function dir(afters) {
  const d = path.join(TMP, `d${++n}`); rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  for (const [f, s] of Object.entries(FILES)) writeFileSync(path.join(d, f), s);
  if (afters) writeFileSync(path.join(d, 'migrations.meta.json'), JSON.stringify({ format: 'bizcity_migrations@0', files: Object.keys(FILES).map((f) => ({ file: f, since: '1.0.0', reversible: false, ...(afters[f] ? { after: afters[f] } : {}) })) }));
  return d;
}
const fresh = async () => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'); } finally { await c.end(); } };
const hoan = (...files) => ({ deferred: (f) => (files.includes(f) ? 'app chưa dùng bảng gốc' : null) });
const run = (d, hooks, logs = []) => runMigrations((m) => logs.push(m), { connectionString: url, sources: [{ name: 'loi', dir: d }], ...(hooks ? { hooks } : {}) });
const pending = (d, hooks) => pendingMigrations(undefined, { connectionString: url, sources: [{ name: 'loi', dir: d }], ...(hooks ? { hooks } : {}) });

test('đối chứng: không khai `after` ⇒ app hoãn 0001 thì 0003 vỡ trên CSDL mới (đúng lỗi 0.9.10)', { skip }, async () => {
  await fresh();
  await assert.rejects(run(dir(null), hoan('0001_bang_goc.sql')), /0003_them_cot\.sql lỗi: relation "goc" does not exist/);
});

test('khai `after` ⇒ 0003 và 0004 (bắc cầu) hoãn theo 0001, nêu lý do; tệp độc lập vẫn áp; pendingMigrations không báo tệp đang hoãn', { skip }, async () => {
  await fresh();
  const d = dir({ '0003_them_cot.sql': ['0001_bang_goc.sql'], '0004_them_nua.sql': ['0003_them_cot.sql'] });
  const logs = [];
  assert.deepEqual(await run(d, hoan('0001_bang_goc.sql'), logs), ['0002_doc_lap.sql']);
  assert.ok(logs.some((l) => /0003_them_cot\.sql \(loi\) hoãn: theo 0001_bang_goc\.sql đang hoãn \(app chưa dùng bảng gốc\)/.test(l)), logs.join('\n'));
  assert.ok(logs.some((l) => /0004_them_nua\.sql \(loi\) hoãn: theo 0003_them_cot\.sql đang hoãn/.test(l)), logs.join('\n'));
  assert.deepEqual(await pending(d, hoan('0001_bang_goc.sql')), []);
  // app bỏ hoãn ⇒ lần sau áp đủ, theo thứ tự tên
  assert.deepEqual(await pending(d), ['0001_bang_goc.sql', '0003_them_cot.sql', '0004_them_nua.sql']);
  assert.deepEqual(await run(d), ['0001_bang_goc.sql', '0003_them_cot.sql', '0004_them_nua.sql']);
  assert.deepEqual(await pending(d), []);
});

test('tệp cần đã áp thì không hoãn theo, kể cả khi app (sai) vẫn khai hoãn tệp đó', { skip }, async () => {
  await fresh();
  const d = dir({ '0003_them_cot.sql': ['0001_bang_goc.sql'] });
  assert.deepEqual(await run(d, hoan('0003_them_cot.sql', '0004_them_nua.sql')), ['0001_bang_goc.sql', '0002_doc_lap.sql']);
  assert.deepEqual(await run(d, hoan('0001_bang_goc.sql')), ['0003_them_cot.sql', '0004_them_nua.sql']);
});

test('meta hỏng hoặc không có ⇒ như cũ (không khai gì), không ném', { skip }, async () => {
  await fresh();
  const d = dir(null); writeFileSync(path.join(d, 'migrations.meta.json'), '{ hỏng');
  assert.deepEqual(await run(d), Object.keys(FILES));
});
