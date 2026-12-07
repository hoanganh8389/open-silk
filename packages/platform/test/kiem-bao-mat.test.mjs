// [2026-12-01 12:07 AM Johnny Chu - Chu Hoàng Anh] SEC-1 — máy kiểm bảo mật tĩnh tools/kiem-bao-mat.mjs chạy thật trên repo giả: bắt đủ sáu luật, in tệp:dòng + cách sửa,
// che bí mật khi in; không bắt chỗ đúng (sql`` có tham số, chú thích, dòng có lý do bỏ qua, action ghi đã khai ai, tệp test); SEC-4 không bỏ qua được.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/kiem-bao-mat.mjs', import.meta.url));
const run = (dir) => spawnSync(process.execPath, [TOOL, '--goc', dir, '--check'], { encoding: 'utf8' });
function repo(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'kiem-bao-mat-'));
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
  return dir;
}
const FAKE_KEY = 'AKIA' + 'ABCDEFGHIJKLMNOP'; // ghép chuỗi để chính tệp test không chứa mẫu bí mật

test('bắt đủ sáu luật, in tệp:dòng + cách sửa, che bí mật; --check ⇒ thoát 1', () => {
  const r = run(repo({
    'packages/x/src/a.ts': [
      "const q = sql.raw(`SELECT * FROM t WHERE id = ${id}`);",
      'const f = new Function("return 1");',
      'const h = <div dangerouslySetInnerHTML={{ __html: s }} />;',
      'await client.query(`DELETE FROM t WHERE id = ${id}`);',
      "export const a = defineAction({ id: 'x.ghi', effect: 'write', expose: { mcp: true }, async handler() {} });",
    ].join('\n'),
    'docs/ghi-chu.md': `khoá thử ${FAKE_KEY} quên xoá`,
  }));
  assert.equal(r.status, 1);
  for (const [rule, where] of [['SEC-1.sql-raw', 'a.ts:1'], ['SEC-2.eval', 'a.ts:2'], ['SEC-3.html', 'a.ts:3'], ['SEC-5.query-concat', 'a.ts:4'], ['SEC-6.action-ai', 'a.ts:5'], ['SEC-4.secret', 'ghi-chu.md:1']]) {
    assert.match(r.stdout, new RegExp(`${rule.replace('.', '\\.')} ✗ \\S*${where.replace('.', '\\.')}`), rule);
  }
  assert.doesNotMatch(r.stdout, new RegExp(FAKE_KEY), 'không in nguyên bí mật');
  assert.match(r.stdout, /<đã che>/);
});

test('không báo nhầm: tham số sql``, chú thích, lý do bỏ qua, action đã khai ai, tệp test; bí mật thì không bỏ qua được', () => {
  const ok = run(repo({
    'packages/x/src/b.ts': [
      'const q = sql`SELECT * FROM t WHERE id = ${id}`;',
      '// sql.raw(`${x}`) trong chú thích',
      "const t = sql.raw(TABLE); // kiem-bao-mat: bỏ qua — TABLE là hằng đã kiểm khuôn",
      "export const a = defineAction({ id: 'x.ghi', effect: 'write', expose: { mcp: true, ai: 'propose' }, async handler() {} });",
      "export const b = defineAction({ id: 'x.doc', effect: 'read', expose: { mcp: true }, async handler() {} });",
    ].join('\n'),
    'packages/x/test/c.test.mjs': 'eval("1")',
  }));
  assert.equal(ok.status, 0, ok.stdout);
  const secret = run(repo({ 'cau-hinh.ts': `const k = '${FAKE_KEY}'; // kiem-bao-mat: bỏ qua — thử` }));
  assert.equal(secret.status, 1, 'bí mật không bỏ qua bằng chú thích');
});

// [2026-12-05 11:15 PM Johnny Chu - Chu Hoàng Anh] UAR-03 (LOI-DA-GAP L-168) — repo git: tệp MỚI chưa commit vẫn bị quét; tệp bị .gitignore thì không
test('repo git: tệp chưa theo dõi vẫn bị quét (--check thoát 1); tệp trong .gitignore không bị quét', () => {
  const dir = repo({ 'packages/x/src/sach.ts': 'export const a = 1;\n', '.gitignore': 'bo-qua/\n' });
  const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q'); git('add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'goc');
  const bad = 'await client.query(`DELETE FROM t WHERE id = ${id}`);\n';
  mkdirSync(path.join(dir, 'bo-qua'), { recursive: true });
  writeFileSync(path.join(dir, 'bo-qua', 'x.ts'), bad);
  assert.equal(run(dir).status, 0, 'tệp bị ignore không bị quét');
  writeFileSync(path.join(dir, 'packages/x/src/moi.ts'), bad);
  const r = run(dir);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /SEC-5\.query-concat ✗ \S*moi\.ts:1/);
});
