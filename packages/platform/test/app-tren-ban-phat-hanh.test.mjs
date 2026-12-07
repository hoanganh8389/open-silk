// [2026-12-05 03:08 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 9 (Trust A04) — tools/app-tren-ban-phat-hanh.mjs: các đường dừng sớm nói rõ lý do và KHÔNG BAO GIỜ đạt
//   (app không có core.mjs ⇒ không chạy được trên lõi khác; thiếu CSDL thử; thẻ không có). Lần chạy thật (worktree + cài + test trên thẻ) nằm trong bảng điểm Trust
//   (A04.matrix), không chạy trong pnpm test vì cần cài cả lõi phát hành (vài phút).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/app-tren-ban-phat-hanh.mjs', import.meta.url));
const run = (args, env = {}) => spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60_000 });

test('dừng sớm: app không có core.mjs · thiếu TEST_DATABASE_URL · thẻ không có ⇒ thoát 1, KẾT LUẬN: KHÔNG ĐẠT, nói lý do', () => {
  const app = mkdtempSync(path.join(tmpdir(), 'app-khong-core-')); mkdirSync(path.join(app, 'test'));
  const a = run(['--app', app, '--ref', 'v0.8.0-beta.2'], { TEST_DATABASE_URL: 'postgres://x@localhost/x' });
  assert.equal(a.status, 1); assert.match(a.stdout, /không có core\.mjs \(TPL-5\).*KẾT LUẬN: KHÔNG ĐẠT/s);
  const b = run(['--app', 'examples/personal-assets', '--ref', 'v0.8.0-beta.2'], { TEST_DATABASE_URL: '' });
  assert.equal(b.status, 1); assert.match(b.stdout, /Cần TEST_DATABASE_URL — KẾT LUẬN: KHÔNG ĐẠT/);
  const c = run(['--app', 'examples/personal-assets', '--ref', 'v9.9.9-khong-co'], { TEST_DATABASE_URL: 'postgres://x@localhost/x' });
  assert.equal(c.status, 1); assert.match(c.stdout, /Không có thẻ v9\.9\.9-khong-co trong repo .*KẾT LUẬN: KHÔNG ĐẠT/);
});
