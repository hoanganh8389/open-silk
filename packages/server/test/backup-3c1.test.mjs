// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 — sao lưu dùng chung trên instance export / restore, Postgres thật, công cụ PostgreSQL
//   trong container máy thử. Mỗi thao tác một TIẾN TRÌNH THẬT (fixtures/backup-op.mjs). Không có docker / container ⇒ SKIP (không phải PASS).
//   Ca: tên theo giờ + giữ N bản (bản cũ xoá cả manifest) · kiểm không cần CSDL, tệp bị cắt ⇒ UAR_BACKUP_INVALID · kiểm khôi phục vào CSDL TẠM:
//   móc verify chạy trên đúng CSDL tạm (DATABASE_URL), mã thoát báo lại, CSDL tạm bị xoá · đối soát hỏng ⇒ lỗi và CSDL tạm vẫn bị xoá.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { base, csdlMoi } from '../../platform/test/_csdl.mjs';

const CT = process.env.TEST_PG_CONTAINER || 'oc-test-pg';
const coDocker = !!base && spawnSync('docker', ['exec', CT, 'pg_dump', '--version'], { encoding: 'utf8' }).status === 0;
const skip = !base ? 'không có TEST_DATABASE_URL' : !coDocker ? `không có container ${CT} có pg_dump (đặt TEST_PG_CONTAINER)` : false;
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const OP = fileURLToPath(new URL('./fixtures/backup-op.mjs', import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'bk3c1-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const q = async (url, sql, args = []) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, args)).rows; } finally { await c.end(); } };
const op = (url, arg) => {
  const env = { ...process.env, DATABASE_URL: url ?? base, NODE_ENV: 'test', OTEL_SDK_DISABLED: 'true' };
  delete env.DB_SET_ROLE;
  const r = spawnSync(process.execPath, [OP, JSON.stringify(arg)], { env, encoding: 'utf8', timeout: 240_000 });
  try { return JSON.parse(r.stdout); } catch { throw new Error(`tiến trình thao tác không trả JSON (mã ${r.status}): ${(r.stderr || r.stdout).slice(-800)}`); }
};
const scratchLeft = async () => (await q(base, "SELECT datname FROM pg_database WHERE datname LIKE 'bizcity_kiem_%'")).map((r) => r.datname);
const LOCK = { digest: 'a'.repeat(64), core: { version: '0.8.0-test' }, coreDigest: 'c'.repeat(64), app: { id: 'bk-app', version: '1.0.0' } };

let A;
test('tạo bản sao lưu: tên theo giờ UTC, giữ N bản mới nhất (bản cũ xoá cả manifest)', { skip, timeout: 600_000 }, async () => {
  A = await csdlMoi('oc_t_bk3c1');
  await q(A, "CREATE TABLE bk_hang (id serial PRIMARY KEY, ten text NOT NULL); INSERT INTO bk_hang (ten) SELECT 'hang ' || g FROM generate_series(1, 12) g");
  const kho = path.join(dir, 'backups');
  for (const now of ['2026-12-01T01:30:00Z', '2026-12-02T01:30:00Z', '2026-12-03T01:30:00Z']) {
    const r = op(A, { op: 'create', dir: kho, keep: 2, prefix: '@open/Ke Toan', lock: LOCK, now });
    assert.equal(r.ok, true, JSON.stringify(r.error));
  }
  const names = readdirSync(kho).sort();
  assert.deepEqual(names, ['ke-toan-20261202-013000.dump', 'ke-toan-20261202-013000.dump.manifest.json', 'ke-toan-20261203-013000.dump', 'ke-toan-20261203-013000.dump.manifest.json']);
  const m = JSON.parse(readFileSync(path.join(kho, 'ke-toan-20261203-013000.dump.manifest.json'), 'utf8'));
  assert.equal(m.rows['public.bk_hang'], 12);
  const bad = op(A, { op: 'create', dir: kho, keep: 0, prefix: 'x', lock: LOCK });
  assert.equal(bad.ok, false); assert.equal(bad.error.code, 'UAR_STATE');
});

test('kiểm không cần CSDL: đúng ⇒ số bảng / dòng; tệp bị cắt ⇒ UAR_BACKUP_INVALID', { skip, timeout: 120_000 }, async () => {
  const file = path.join(dir, 'backups', 'ke-toan-20261203-013000.dump');
  const ok = op('postgres://khong-dung:x@127.0.0.1:1/khong', { op: 'check', file }); // không đụng CSDL
  assert.equal(ok.ok, true, JSON.stringify(ok.error));
  assert.ok(ok.data.tables >= 1); assert.ok(ok.data.rows >= 12);
  const cut = path.join(dir, 'cat.dump');
  copyFileSync(file, cut); copyFileSync(`${file}.manifest.json`, `${cut}.manifest.json`);
  truncateSync(cut, 100);
  const bad = op(null, { op: 'check', file: cut });
  assert.equal(bad.ok, false); assert.equal(bad.error.code, 'UAR_BACKUP_INVALID');
});

test('kiểm khôi phục: CSDL tạm mới, móc verify chạy trên đúng CSDL tạm, mã thoát báo lại, CSDL tạm bị xoá; CSDL nguồn không bị chạm', { skip, timeout: 600_000 }, async () => {
  const file = path.join(dir, 'backups', 'ke-toan-20261203-013000.dump');
  const before = await scratchLeft();
  const hook = (exit) => ({ command: `node -e "const pg=require(process.argv[1]);const c=new pg.Client({connectionString:process.env.DATABASE_URL});c.connect().then(()=>c.query('SELECT count(*)::int n, current_database() d FROM bk_hang')).then(r=>{console.log('kiem', r.rows[0].n, r.rows[0].d.startsWith('bizcity_kiem_'));return c.end()}).then(()=>process.exit(${exit}))" "${createRequire(new URL('../../platform/package.json', import.meta.url)).resolve('pg').replace(/\\/g, '/')}"` });
  const r = op(null, { op: 'verify', file, adminUrl: base, verify: hook(0), lock: LOCK });
  assert.equal(r.ok, true, JSON.stringify(r.error));
  assert.equal(r.data.restoredRows >= 12, true);
  assert.deepEqual(r.data.artifactDiff, []);
  assert.equal(r.data.verify.ran, true); assert.equal(r.data.verify.exitCode, 0);
  assert.ok(r.data.verify.tail.includes('kiem 12 true'), r.data.verify.tail.join(' | '));
  assert.equal(r.data.dropped, true);
  assert.deepEqual(await scratchLeft(), before, 'CSDL tạm đã xoá');
  assert.deepEqual(await q(A, 'SELECT count(*)::int n FROM bk_hang'), [{ n: 12 }], 'CSDL nguồn nguyên vẹn');

  const f3 = op(null, { op: 'verify', file, adminUrl: base, verify: hook(3), lock: LOCK });
  assert.equal(f3.ok, true, JSON.stringify(f3.error));
  assert.equal(f3.data.verify.exitCode, 3, 'mã thoát của móc báo lại (CLI coi là KHÔNG ĐẠT)');
  assert.deepEqual(await scratchLeft(), before);
});

test('đối soát hỏng (manifest nói 99 dòng) ⇒ UAR_BACKUP_INVALID, CSDL tạm vẫn bị xoá', { skip, timeout: 600_000 }, async () => {
  const src = path.join(dir, 'backups', 'ke-toan-20261203-013000.dump');
  const file = path.join(dir, 'sai-so-dong.dump');
  copyFileSync(src, file);
  const m = JSON.parse(readFileSync(`${src}.manifest.json`, 'utf8'));
  m.rows['public.bk_hang'] = 99;
  writeFileSync(`${file}.manifest.json`, JSON.stringify(m));
  const before = await scratchLeft();
  const r = op(null, { op: 'verify', file, adminUrl: base, lock: LOCK });
  assert.equal(r.ok, false); assert.equal(r.error.code, 'UAR_BACKUP_INVALID');
  assert.match(r.error.message + r.error.details.join(' '), /bk_hang/);
  assert.deepEqual(await scratchLeft(), before, 'CSDL tạm đã xoá dù lỗi');
  assert.ok(existsSync(file));
});
