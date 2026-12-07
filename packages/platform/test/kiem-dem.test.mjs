// [2026-12-02 09:51 PM Johnny Chu - Chu Hoàng Anh] S006-C2 bước 4 — máy kiểm tools/kiem-dem.mjs chạy thật trên repo giả: bắt đệm Map tự viết (tên cache / memo, hoặc giá trị có
//   mốc thời gian `at: number`), in tệp:dòng + cách sửa; KHÔNG bắt sổ đăng ký, Map trong hàm, chỗ miễn có lý do, tệp test, defineCache.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/kiem-dem.mjs', import.meta.url));
const run = (dir) => spawnSync(process.execPath, [TOOL, '--goc', dir, '--check'], { encoding: 'utf8' });
function repo(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'kiem-dem-'));
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
  return dir;
}

test('bắt đệm Map tự viết theo tên và theo mốc thời gian; in tệp:dòng + cách sửa; --check ⇒ thoát 1', () => {
  const r = run(repo({ 'packages/x/src/a.ts': [
    'const userCache = new Map<string, User>();',
    'export let memoTotals = new Map();',
    'const byHost = new Map<string, { at: number; site: Site | null }>();',
    'const seen: Map<string, { at: number }> = new Map();',
  ].join('\n') }));
  assert.equal(r.status, 1);
  for (const [line, name] of [[1, 'userCache'], [2, 'memoTotals'], [3, 'byHost'], [4, 'seen']]) assert.match(r.stdout, new RegExp(`CACHE-1\\.map-dem ✗ MỚI packages/x/src/a\\.ts:${line} ${name}`), name);
  assert.match(r.stdout, /dùng defineCache/);
  assert.match(r.stdout, /mới 4 — KHÔNG ĐẠT/);
});

test('không báo nhầm: sổ đăng ký, Map trong hàm, chỗ miễn có lý do, tệp test, defineCache', () => {
  const r = run(repo({
    'packages/x/src/b.ts': [
      'const registry = new Map<string, ActionDef>();',
      'const handlers = new Map<string, (e: Ev) => void>();',
      'function f() { const cache = new Map(); return cache; }',
      '  const cache = new Map<string, number>();',
      'const patternCache = new Map<string, RegExp>(); // kiem-dem: miễn — chỉ nhớ biểu thức dịch từ mẫu khai trong mã',
      "const roles = defineCache<Role[]>({ name: 'x.roles', invalidatedBy: ['đổi vai trò'] });",
    ].join('\n'),
    'packages/x/test/c.test.ts': 'const cache = new Map();',
    'packages/x/src/d.test.ts': 'const cache = new Map();',
  }));
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /0 đệm Map tự viết · sổ nợ 0 · mới 0 — ĐẠT/);
});

test('miễn phải có lý do: chú thích trống không được tính', () => {
  const r = run(repo({ 'packages/x/src/e.ts': 'const memo = new Map(); // kiem-dem: miễn — ' }));
  assert.equal(r.status, 1);
});
