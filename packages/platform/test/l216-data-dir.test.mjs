// [2026-12-19 05:36 PM Johnny Chu - Chu Hoàng Anh] L-216 (lặp L-07) — test ghi run-log không được để lại tệp trong repo:
//   tiến trình nạp test/_csdl.mjs (như mọi tệp test dùng CSDL) mà không đặt DATA_DIR ⇒ run-log ghi vào thư mục tạm, không vào packages/platform/data;
//   và packages/*/data/ bị git bỏ qua (lưới an toàn).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PKG = fileURLToPath(new URL('..', import.meta.url));
const ROOT = path.resolve(PKG, '../..');

test('L-216: nạp _csdl.mjs không có DATA_DIR ⇒ run-log ghi vào thư mục tạm, không vào packages/platform/data', () => {
  const stream = 'l216-kiem';
  const local = path.join(PKG, 'data', 'nhat-ky', stream);
  const code = "await import('./test/_csdl.mjs'); const { appendRunLog } = await import('./dist/core/run-log.js');"
    + " await appendRunLog('" + stream + "', '1', { ok: true }); console.log(process.env.DATA_DIR);";
  const env = { ...process.env }; delete env.DATA_DIR;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: PKG, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const dir = r.stdout.trim();
  try {
    assert.ok(!path.resolve(dir).startsWith(ROOT), `DATA_DIR phải ngoài repo: ${dir}`);
    assert.ok(existsSync(path.join(dir, 'nhat-ky', stream)), 'run-log đã ghi vào DATA_DIR tạm');
    assert.equal(existsSync(local), false, 'không có tệp trong packages/platform/data');
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(local, { recursive: true, force: true }); }
});

test('L-216: packages/*/data/ bị git bỏ qua', () => {
  const r = spawnSync('git', ['check-ignore', '-q', 'packages/platform/data/nhat-ky/x/1/2026-12.jsonl'], { cwd: ROOT });
  assert.equal(r.status, 0);
});
