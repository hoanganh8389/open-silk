// [2026-12-06 10:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-19 — hai thao tác nâng cấp trên CÙNG CSDL được tuần tự hoá; sập giữa chừng rồi chạy lại KHÔNG nhân đôi thay đổi.
//   Bằng TIẾN TRÌNH THẬT (mỗi job migrate một tiến trình) trên Postgres thật. Lõi hứa (db/migrate.ts): khoá tư vấn 727001 bao việc áp; mỗi tệp một giao dịch
//   (SQL + dòng schema_migrations cùng commit).
//   Ca 1: CSDL đã có lõi — 3 job cùng lúc ⇒ mỗi tệp app áp ĐÚNG MỘT lần (tổng 2), mọi job thoát 0, dữ liệu tệp không nhân đôi.
//   Ca 2: CSDL TRỐNG — 3 job cùng lúc từ con số không ⇒ như ca 1, cho cả migration lõi.
//   Ca 3: job bị SIGKILL GIỮA tệp 0103 ⇒ tệp đó chưa ghi sổ; phiên mồ côi còn giữ khoá tới khi câu lệnh xong (Postgres chưa biết khách chết); job chạy lại NGAY phải CHỜ rồi áp đúng một lần.
//   Kiểm (2026-12-06): TRƯỚC khi sửa lõi (khoá sau DDL sổ migration) ca 2 đỏ 3/3 lần — "duplicate key value violates unique constraint pg_type_typname_nsp_index" (L-172);
//   đột biến bỏ hẳn pg_advisory_lock(727001) ⇒ ca 1 đỏ. Phát hiện kèm: Postgres không biết khách đã chết khi đang chạy câu lệnh dài (client_connection_check_interval = 0)
//   ⇒ phiên mồ côi giữ khoá tới khi câu lệnh xong; job chạy lại vẫn an toàn (chờ rồi áp một lần), chỉ chậm.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csdlMoi, csdlTrong, skip } from '../../platform/test/_csdl.mjs';

const urlCo = await csdlMoi('oc_t_at19');          // đã áp migration lõi
const urlTrong = await csdlTrong('oc_t_at19_trong'); // trống hoàn toàn
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const JOB = fileURLToPath(new URL('./fixtures/at19-migrator.mjs', import.meta.url));

const dir = mkdtempSync(path.join(tmpdir(), 'at19-'));
writeFileSync(path.join(dir, '0101_at19_a.sql'), 'CREATE TABLE IF NOT EXISTS at19_counter (n int NOT NULL); INSERT INTO at19_counter VALUES (1);');
writeFileSync(path.join(dir, '0102_at19_cham.sql'), 'SELECT pg_sleep(1.5); INSERT INTO at19_counter VALUES (2);'); // mở cửa sổ chồng lấn
// 0103: chỉ ngủ lâu khi có cờ at19_flag (cờ do test đặt trước lần "sập", gỡ trước lần chạy lại) — nội dung tệp không đổi giữa hai lần
writeFileSync(path.join(dir, '0103_at19_sap.sql'), "INSERT INTO at19_counter VALUES (3); SELECT pg_sleep(CASE WHEN to_regclass('public.at19_flag') IS NULL THEN 0 ELSE 30 END);");
const dir12 = mkdtempSync(path.join(tmpdir(), 'at19-12-'));
for (const f of ['0101_at19_a.sql', '0102_at19_cham.sql']) writeFileSync(path.join(dir12, f), (await import('node:fs')).readFileSync(path.join(dir, f), 'utf8'));

const children = new Set();
after(() => { for (const c of children) c.kill('SIGKILL'); });
async function q(url, text, values = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(text, values)).rows; } finally { await c.end(); }
}

function job(url, appDir) {
  const child = spawn(process.execPath, [JOB], { env: { ...process.env, DATABASE_URL: url, AT19_DIR: appDir }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let out = '';
  child.stdout.on('data', (b) => { out += b; });
  child.stderr.on('data', (b) => { out += b; });
  const done = new Promise((ok) => child.on('exit', (code, sig) => {
    children.delete(child);
    const r = /RESULT (.*)/.exec(out);
    ok({ code, sig, applied: r ? JSON.parse(r[1]).applied : null, out });
  }));
  return { child, done, out: () => out };
}

async function concurrent(url, appDir, n = 3) {
  const res = await Promise.all(Array.from({ length: n }, () => job(url, appDir).done));
  for (const r of res) assert.equal(r.code, 0, `mọi job thoát 0: ${r.out.slice(-600)}`);
  return res;
}
const appliedOf = (res, re) => res.flatMap((r) => r.applied).filter((f) => re.test(f));

test('AT-19 ca 1: CSDL đã có lõi — 3 job migrate cùng lúc ⇒ mỗi tệp app áp đúng một lần, dữ liệu không nhân đôi', { skip, timeout: 120_000 }, async () => {
  const res = await concurrent(urlCo, dir12);
  assert.deepEqual(appliedOf(res, /^01\d\d_at19/).sort(), ['0101_at19_a.sql', '0102_at19_cham.sql'], 'tổng cộng mỗi tệp một lần trên cả ba job');
  assert.deepEqual((await q(urlCo, 'SELECT n FROM at19_counter ORDER BY n')).map((r) => r.n), [1, 2]);
  assert.deepEqual((await q(urlCo, "SELECT name FROM schema_migrations WHERE name LIKE '01%_at19%' ORDER BY name")).map((r) => r.name), ['0101_at19_a.sql', '0102_at19_cham.sql']);
});

test('AT-19 ca 2: CSDL TRỐNG — 3 job migrate cùng lúc từ con số không ⇒ lõi + app áp đúng một lần, mọi job thoát 0', { skip, timeout: 180_000 }, async () => {
  const res = await concurrent(urlTrong, dir12);
  const all = res.flatMap((r) => r.applied);
  assert.equal(new Set(all).size, all.length, 'không tệp nào được hai job cùng áp');
  const rows = await q(urlTrong, 'SELECT name, count(*)::int AS c FROM schema_migrations GROUP BY name HAVING count(*) <> 1');
  assert.deepEqual(rows, []);
  assert.deepEqual((await q(urlTrong, 'SELECT n FROM at19_counter ORDER BY n')).map((r) => r.n), [1, 2]);
  assert.equal(all.length, (await q(urlTrong, 'SELECT count(*)::int AS c FROM schema_migrations'))[0].c, 'mọi tệp đã ghi sổ đều do đúng một job áp');
});

test('AT-19 ca 3: job bị SIGKILL GIỮA tệp 0103 ⇒ chưa ghi sổ; job chạy lại NGAY phải chờ phiên mồ côi rồi áp đúng một lần', { skip, timeout: 120_000 }, async () => {
  await q(urlCo, 'CREATE TABLE at19_flag (x int)');
  const j = job(urlCo, dir);
  const t0 = Date.now();
  while (!/Áp migration 0103_at19_sap\.sql/.test(j.out()) && Date.now() - t0 < 30_000) await new Promise((r) => setTimeout(r, 50));
  assert.match(j.out(), /Áp migration 0103_at19_sap\.sql/, 'job đã vào tệp 0103');
  await new Promise((r) => setTimeout(r, 300)); // đang ngủ trong giao dịch của 0103 (đã INSERT 3, chưa commit)
  j.child.kill('SIGKILL');
  const r = await j.done;
  assert.equal(r.applied, null, 'job chết, không có RESULT');
  const wait = async (cond) => { const s = Date.now(); while (Date.now() - s < 20_000) { if (await cond()) return true; await new Promise((x) => setTimeout(x, 100)); } return false; };
  // Postgres KHÔNG phát hiện khách đã chết khi đang chạy pg_sleep (client_connection_check_interval mặc định 0) ⇒ phiên mồ côi vẫn giữ khoá 727001 và giao dịch
  //   của 0103 tới khi câu lệnh xong (~30 s) rồi mới huỷ. Tính chất cần chứng minh: job chạy lại NGAY sau khi sập phải CHỜ, rồi áp 0103 ĐÚNG MỘT lần.
  //   (pg_locks là của cả máy chủ ⇒ lọc đúng CSDL này.)
  const held = await q(urlCo, "SELECT count(*)::int AS c FROM pg_locks WHERE locktype = 'advisory' AND objid = 727001 AND granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())");
  assert.equal(held[0].c, 1, 'ngay sau khi sập: phiên mồ côi vẫn giữ khoá (Postgres chưa biết khách đã chết)');
  assert.deepEqual((await q(urlCo, "SELECT name FROM schema_migrations WHERE name = '0103_at19_sap.sql'")), [], '0103 chưa ghi sổ');
  assert.deepEqual((await q(urlCo, 'SELECT n FROM at19_counter WHERE n = 3')), [], 'thay đổi của 0103 chưa commit nên không thấy');
  await q(urlCo, 'DROP TABLE at19_flag'); // lần chạy lại không ngủ
  const t1 = Date.now();
  const again = await job(urlCo, dir).done; // chạy lại NGAY — phải chờ khoá
  const waited = Date.now() - t1;
  assert.equal(again.code, 0, again.out.slice(-600));
  assert.deepEqual(again.applied, ['0103_at19_sap.sql'], 'chạy lại chỉ áp tệp còn thiếu');
  assert.ok(waited > 5_000, `job chạy lại đã CHỜ phiên mồ côi (${waited} ms), không chạy song song với nó`);
  assert.deepEqual((await q(urlCo, 'SELECT n FROM at19_counter ORDER BY n')).map((x) => x.n), [1, 2, 3], 'không nhân đôi: INSERT 3 của phiên mồ côi đã bị huỷ');
  assert.deepEqual((await q(urlCo, "SELECT count(*)::int AS c FROM schema_migrations WHERE name = '0103_at19_sap.sql'"))[0].c, 1);
});
