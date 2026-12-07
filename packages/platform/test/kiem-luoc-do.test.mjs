// [2026-12-03 10:51 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 3 (Trust Engine DB Doctor DB-02, TE0-3 / TE0-4, TE-AT-08) — tools/kiem-luoc-do.mjs chạy thật trên Postgres:
//   app sạch (chỉ thêm bảng riêng) ⇒ ĐẠT; app đổi MẶC ĐỊNH của cột lõi + thêm chỉ mục lên bảng lõi ⇒ KHÔNG ĐẠT, nêu đúng mục, thoát 1; CSDL thử theo worktree (không tên cố định).
//   Trước TE-1 công cụ không so mặc định / chỉ mục và không có test (TE0-4) — lần chạy thật trên open-ketoan cho thấy nó đã mục: xem L-153.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { skip } from './_csdl.mjs';

const TOOL = fileURLToPath(new URL('../../../tools/kiem-luoc-do.mjs', import.meta.url));
const app = (files) => { const d = mkdtempSync(path.join(tmpdir(), 'luoc-do-')); for (const [n, s] of Object.entries(files)) writeFileSync(path.join(d, n), s); return d; };
const run = (dir) => spawnSync(process.execPath, [TOOL, '--app-migrations', dir, '--hooks', 'none', '--json'], { encoding: 'utf8', env: { ...process.env }, timeout: 240_000 });

test('app sạch ⇒ ĐẠT (bảng riêng của app không so); app đổi mặc định cột lõi + thêm chỉ mục lên bảng lõi ⇒ KHÔNG ĐẠT, nêu đúng mục', { skip }, () => {
  const sach = run(app({ '0901_rieng.sql': 'CREATE TABLE app_rieng (id int);' }));
  assert.equal(sach.status, 0, sach.stderr || sach.stdout);
  const a = JSON.parse(sach.stdout);
  assert.deepEqual(a.unexpected, []);
  assert.equal(a.fingerprint.coreMinusDeferred, a.fingerprint.app, 'cùng dấu vân lược đồ lõi');

  const lech = run(app({ '0901_lech.sql': "ALTER TABLE tenants ALTER COLUMN name SET DEFAULT 'chua-dat-ten'; CREATE INDEX tenants_ten_app ON tenants (name);" }));
  assert.equal(lech.status, 1, lech.stderr);
  const b = JSON.parse(lech.stdout);
  assert.deepEqual(b.unexpected.map((u) => `${u.key} | ${u.how}`).sort(), ['okt column tenants name | khác định nghĩa', 'okt index tenants tenants_ten_app | chỉ okt']);
  assert.match(b.unexpected.find((u) => u.how === 'khác định nghĩa').def, /default 'chua-dat-ten'/);
  assert.match(b.unexpected[0].fp, /^[0-9a-f]{12}$/, 'dấu vân để chấp nhận có chủ ý đúng định nghĩa');
});

test('thiếu tham số ⇒ thoát 2, không chạm CSDL', () => {
  const r = spawnSync(process.execPath, [TOOL], { encoding: 'utf8', env: { ...process.env, TEST_DATABASE_URL: '' } });
  assert.equal(r.status, 2); assert.match(r.stderr, /Cần TEST_DATABASE_URL và --app-migrations/);
});
