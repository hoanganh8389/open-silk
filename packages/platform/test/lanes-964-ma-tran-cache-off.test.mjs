// [2026-12-26 09:09 PM Johnny Chu - Chu Hoàng Anh] LANES 964 — (2) ma-tran-app: thư mục tạm mặc định riêng cho từng worktree; --work vẫn thắng.
//   (1) pnpm test:cache-off: chạy node --test với CACHE=off, trả đúng mã thoát của bộ test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const node = (args, cwd = ROOT) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
const banSao = () => { const d = mkdtempSync(path.join(tmpdir(), 'mt-wt-')); mkdirSync(path.join(d, 'tools')); copyFileSync(path.join(ROOT, 'tools/ma-tran-app.mjs'), path.join(d, 'tools/ma-tran-app.mjs')); return path.join(d, 'tools/ma-tran-app.mjs'); };

test('ma-tran-app --in-work: hai worktree ⇒ hai thư mục tạm; cùng worktree ⇒ cùng thư mục; --work thắng', () => {
  const a = banSao(), b = banSao();
  const wa = node([a, '--in-work']).stdout.trim(), wb = node([b, '--in-work']).stdout.trim();
  assert.match(wa, /open-core-ma-tran-[0-9a-f]{6}$/);
  assert.notEqual(wa, wb, 'hai worktree không dùng chung thư mục tạm');
  assert.equal(node([a, '--in-work']).stdout.trim(), wa, 'cùng worktree ⇒ ổn định');
  const rieng = path.join(tmpdir(), 'mt-rieng');
  assert.equal(node([a, '--in-work', '--work', rieng]).stdout.trim(), path.resolve(rieng));
});

test('test:cache-off: bộ test thấy CACHE=off; bộ test đỏ ⇒ mã thoát khác 0', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'cache-off-'));
  const xanh = path.join(d, 'xanh.test.mjs'), do_ = path.join(d, 'do.test.mjs');
  writeFileSync(xanh, "import test from 'node:test'; import assert from 'node:assert'; test('x', () => assert.equal(process.env.CACHE, 'off'));\n");
  writeFileSync(do_, "import test from 'node:test'; import assert from 'node:assert'; test('y', () => assert.equal(process.env.CACHE, 'on'));\n");
  assert.equal(node(['tools/test-cache-off.mjs', xanh]).status, 0);
  assert.notEqual(node(['tools/test-cache-off.mjs', do_]).status, 0);
  assert.equal(node(['tools/test-cache-off.mjs', path.join(d, 'khong-co-*.test.mjs')]).status, 2, 'không có tệp ⇒ lỗi, không phải xanh');
});
