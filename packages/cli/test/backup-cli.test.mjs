// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 — lệnh instance backup | check | verify của CLI, phần KHÔNG cần CSDL:
//   kiểm một bản (manifest + kích thước + sha256), --latest trên thư mục chưa có bản nào, verify thiếu kết nối quản trị ⇒ lỗi cách dùng.
//   Phần có CSDL (tạo, khôi phục vào CSDL tạm, móc verify) ở packages/server/test/backup-3c1.test.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, 'fixtures', 'app');
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const dir = mkdtempSync(path.join(tmpdir(), 'bkcli-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env, DATABASE_URL: 'postgres://khong:dung@127.0.0.1:1/khong', JWT_SECRET: 'bkcli-'.padEnd(48, 's'), NODE_ENV: 'test' };
delete env.DB_SET_ROLE; delete env.BACKUP_ADMIN_URL;
const cli = (args, { json = true } = {}) => {
  const r = spawnSync(process.execPath, [BIN, ...args, ...(json ? ['--json'] : [])], { cwd: APP, env, encoding: 'utf8', timeout: 120_000 });
  let res = null;
  if (json) { try { res = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { res = null; } }
  return { status: r.status, res, out: r.stdout, err: r.stderr };
};

/** Một bản sao lưu hợp lệ về hình thức (không cần pg_dump): manifest khớp kích thước + sha256 của tệp. */
function fakeBackup(name, body = 'du-lieu-gia') {
  const file = path.join(dir, name);
  writeFileSync(file, body);
  const manifest = {
    format: 'bizcity-instance-export@1', createdAt: '2026-12-11T15:00:00.000Z',
    artifact: { lockDigest: null, coreVersion: '0.8.0-test', coreDigest: null, appId: null, appVersion: null },
    schemaVersion: null, schemas: {}, rows: { 'public.a': 3, 'public.b': 4 },
    dump: { file: name, bytes: Buffer.byteLength(body), sha256: createHash('sha256').update(body).digest('hex') },
  };
  writeFileSync(`${file}.manifest.json`, JSON.stringify(manifest));
  return file;
}

test('instance check: bản đúng ⇒ số bảng / dòng; tệp bị sửa ⇒ UAR_BACKUP_INVALID (thoát 1); in chữ có dấu ✓', () => {
  const file = fakeBackup('app-20261211-150000.dump');
  const ok = cli(['instance', 'check', file]);
  assert.equal(ok.status, 0, ok.out + ok.err);
  assert.equal(ok.res.ok, true);
  assert.deepEqual([ok.res.data.tables, ok.res.data.rows, ok.res.data.bytes], [2, 7, 11]);
  assert.match(cli(['instance', 'check', file], { json: false }).out, /✓ .*2 table\(s\), 7 row\(s\).*matches its manifest/);
  writeFileSync(file, 'du-lieu-sua');
  const bad = cli(['instance', 'check', file]);
  assert.equal(bad.status, 1); assert.equal(bad.res.error.code, 'UAR_BACKUP_INVALID');
});

test('instance check --latest: chọn bản mới nhất theo tên giờ của tiền tố; thư mục rỗng ⇒ UAR_STATE', () => {
  const kho = path.join(dir, 'kho');
  const empty = cli(['instance', 'check', '--latest', '--dir', kho, '--prefix', 'app']);
  assert.equal(empty.status, 1); assert.equal(empty.res.error.code, 'UAR_STATE');
  const k2 = path.join(dir, 'kho2');
  for (const t of ['20261201-013000', '20261203-013000', '20261202-013000']) {
    const sub = path.join('kho2', `app-${t}.dump`);
    mkdirSync(k2, { recursive: true }); fakeBackup(sub, `ban-${t}`);
  }
  const latest = cli(['instance', 'check', '--latest', '--dir', k2, '--prefix', 'app']);
  assert.equal(latest.status, 0, latest.out + latest.err);
  assert.match(latest.res.data.file, /app-20261203-013000\.dump$/);
});

test('instance verify thiếu kết nối quản trị ⇒ lỗi cách dùng (thoát 2), không tạo gì', () => {
  const file = fakeBackup('app-20261211-160000.dump');
  const r = cli(['instance', 'verify', file]);
  assert.equal(r.status, 2); assert.equal(r.res.error.code, 'CLI_USAGE');
  assert.match(r.res.error.remedy ?? '', /BACKUP_ADMIN_URL/);
});

