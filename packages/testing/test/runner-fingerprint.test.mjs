// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 07:33 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a — vân tay theo mẻ: cùng đầu vào ⇒ cùng giá trị ở hai chỗ; đổi trong vùng ⇒ khác; ngoài vùng ⇒ như cũ; không biết hết ⇒ không có
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { areaDigest, diskScan, fileHasher, reachOf, readBlobIds, readWorkspace } from '../dist/runner/impact.js';
import { listRuns, recordCommand, verifyRun } from '../dist/evidence/index.js';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'bizcity-test.mjs');
const TMP = mkdtempSync(path.join(tmpdir(), 'atm-fp-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
const T = (imports) => imports.map((i) => `import '${i}';`).join('\n') + "\nimport { test } from 'node:test';\ntest('x', () => {});\n";
const BASE = {
  'src/deep.ts': 'export const d = 1;\n', 'src/a.mjs': "import './deep.ts';\nexport const a = 1;\n", 'src/other.mjs': 'export const o = 1;\n',
  'data/seed.json': '{}\n', 'docs/x.md': '# x\n',
  'test/a.test.mjs': T(['../src/a.mjs']), 'test/o.test.mjs': T(['../src/other.mjs']),
  'test/tag.test.mjs': "// @bizcity-impact scans data\nimport { readdirSync } from 'node:fs';\nreaddirSync('.');\nimport { test } from 'node:test';\ntest('x', () => {});\n",
  'test/dyn.test.mjs': "await import(process.env.X ?? './none.mjs').catch(() => {});\nimport { test } from 'node:test';\ntest('x', () => {});\n",
};
const git = (dir, ...a) => assert.equal(spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@test.invalid', ...a]).status, 0, a.join(' '));
function repo(files = BASE, { init = true } = {}) {
  const dir = path.join(TMP, `repo-${++seq}`);
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
  if (init) { git(dir, 'init', '-q'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'base'); }
  return dir;
}
// mặc định băm như CLI (blob id của git cho tệp chưa sửa); blobs=false ⇒ chỉ băm byte trên đĩa
const digest = (dir, tests, blobs = true) => {
  const ws = readWorkspace(dir);
  const reach = reachOf(dir, tests, diskScan(dir), ws);
  return areaDigest(tests.map((t) => reach.get(t)), ws.tree ?? null, fileHasher(dir, blobs ? readBlobIds(dir) : null));
};

test('ATM-6a (AT-6a) cùng vùng ở hai thư mục khác nhau ⇒ cùng vân tay (không có đường dẫn máy)', () => {
  const a = repo();
  const b = path.join(TMP, `copy-${++seq}`);
  cpSync(a, b, { recursive: true });
  assert.match(digest(a, ['test/a.test.mjs']).digest, /^sha256:[0-9a-f]{64}$/);
  assert.equal(digest(a, ['test/a.test.mjs']).digest, digest(b, ['test/a.test.mjs']).digest);
  assert.equal(digest(a, ['test/a.test.mjs', 'test/o.test.mjs']).digest, digest(a, ['test/o.test.mjs', 'test/a.test.mjs']).digest, 'không phụ thuộc thứ tự');
});

test('ATM-6a vector: đổi / xoá tệp trong vùng (kể cả gián tiếp) ⇒ khác; đổi ngoài vùng ⇒ như cũ', () => {
  const dir = repo();
  const base = digest(dir, ['test/a.test.mjs']).digest;
  writeFileSync(path.join(dir, 'docs/x.md'), '# đổi\n');
  writeFileSync(path.join(dir, 'src/other.mjs'), 'export const o = 2;\n');
  assert.equal(digest(dir, ['test/a.test.mjs']).digest, base, 'ngoài vùng');
  writeFileSync(path.join(dir, 'src/deep.ts'), 'export const d = 2;\n');
  const changed = digest(dir, ['test/a.test.mjs']).digest;
  assert.notEqual(changed, base, 'tệp gián tiếp đổi');
  writeFileSync(path.join(dir, 'src/deep.ts'), 'export const d = 1;\n');
  assert.equal(digest(dir, ['test/a.test.mjs']).digest, base, 'trả lại nội dung ⇒ trả lại vân tay');
  writeFileSync(path.join(dir, 'test/a.test.mjs'), T(['../src/a.mjs']) + '// sửa\n');
  assert.notEqual(digest(dir, ['test/a.test.mjs']).digest, base, 'chính tệp test đổi');
});

test('ATM-6a blob id của git: tệp chưa sửa dùng id của git, tệp sửa / chưa commit thì băm nội dung; hai cách đều bắt thay đổi', () => {
  const dir = repo();
  const blobs = readBlobIds(dir);
  assert.match(blobs.get('src/deep.ts'), /^git:[0-9a-f]{40,64}$/);
  assert.equal(readBlobIds(repo(BASE, { init: false })), null);
  writeFileSync(path.join(dir, 'src/deep.ts'), 'export const d = 9;\n');
  writeFileSync(path.join(dir, 'src/fresh.ts'), 'x\n');
  const after = readBlobIds(dir);
  assert.equal(after.has('src/deep.ts'), false, 'đã sửa ⇒ không dùng id cũ của index');
  assert.equal(after.has('src/fresh.ts'), false, 'chưa commit ⇒ không có id');
  assert.match(fileHasher(dir, after)('src/deep.ts'), /^sha256:/);
  for (const mode of [true, false]) {
    const before = digest(dir, ['test/a.test.mjs'], mode).digest;
    writeFileSync(path.join(dir, 'src/deep.ts'), `export const d = ${mode ? 10 : 11};\n`);
    assert.notEqual(digest(dir, ['test/a.test.mjs'], mode).digest, before, `blobs=${mode}`);
  }
});

test('ATM-6a thư mục khai bằng thẻ: thêm tệp vào thư mục ⇒ khác; broad ⇒ không có; ngoài git ⇒ không có', () => {
  const dir = repo();
  const base = digest(dir, ['test/tag.test.mjs']).digest;
  assert.ok(base);
  writeFileSync(path.join(dir, 'data/new.json'), '{}\n');
  assert.notEqual(digest(dir, ['test/tag.test.mjs']).digest, base, 'tệp mới chưa commit trong thư mục được đọc');
  const dyn = digest(dir, ['test/a.test.mjs', 'test/dyn.test.mjs']);
  assert.equal(dyn.digest, null);
  assert.match(dyn.why, /^broad: /);
  const plain = repo(BASE, { init: false });
  assert.match(digest(plain, ['test/tag.test.mjs']).why, /tree is unknown/);
  // [2026-12-19 09:08 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — trước đây vẫn có vân tay; nay không: ngoài git không liệt kê được tệp toàn cục (package.json, SQL) nên không biết hết đầu vào
  assert.equal(digest(plain, ['test/a.test.mjs']).digest, null, 'ngoài git ⇒ không biết tệp toàn cục ⇒ không có vân tay');
});

test('ATM-6a recordCommand ghi digest vào trường có sẵn của chuẩn; thiếu thì nằm trong missing; manifest hợp chuẩn', async () => {
  const dir = repo({ 'test/a.test.mjs': T([]) });
  const root = path.join(TMP, `ev-${++seq}`);
  const h = (c) => `sha256:${c.repeat(64)}`;
  const base = { argv: [process.execPath, '--test', 'test/a.test.mjs'], root, cwd: dir, repo: 'fx', kind: 'test', toolVersion: '0', echo: false, report: 'off' };
  const full = await recordCommand({ ...base, digests: { config: h('a'), test: h('b'), source: h('c') } });
  const none = await recordCommand({ ...base, digests: { config: h('a'), test: h('b'), source: null } });
  const old = await recordCommand(base);
  const m = (r) => JSON.parse(readFileSync(r.manifestPath, 'utf8'));
  assert.deepEqual([m(full).recipe.config_digest, m(full).recipe.test_digest, m(full).source.source_digest, m(full).recipe.missing], [h('a'), h('b'), h('c'), ['fixture_digest']]);
  assert.equal(m(none).source.source_digest, undefined);
  assert.deepEqual(m(none).recipe.missing, ['fixture_digest', 'source_digest']);
  assert.deepEqual(m(old).recipe.missing, ['config_digest', 'test_digest', 'fixture_digest', 'source_digest'], 'không --fingerprint ⇒ như cũ');
  for (const r of [full, none, old]) assert.equal(verifyRun(root, r.run_id).ok, true, JSON.stringify(verifyRun(root, r.run_id).problems));
});

test('ATM-6a CLI run --fingerprint: lượt con có test_digest, config_digest, source_digest (broad ⇒ không có); không cờ ⇒ như cũ', () => {
  const dir = repo({ ...BASE, 'bizcity.test.json': JSON.stringify({ repo: 'fx', runner: 'node-test', suffix: ['.test.mjs'] }), 'package-lock.json': '{}' });
  const root = path.join(TMP, `ev-${++seq}`);
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const run = (extra) => spawnSync(process.execPath, [BIN, 'run', '--workers', '2', ...extra, '--config', path.join(dir, 'bizcity.test.json'), '--root', root], { env, encoding: 'utf8', timeout: 150_000 });
  const p = run(['--fingerprint']);
  assert.equal(p.status, 0, p.stdout + p.stderr);
  assert.match(p.stdout, /fingerprint: 3\/4 batch\(es\) have a source digest/);
  const parent = /run_id (\S+)/.exec(p.stdout)[1];
  const kids = listRuns(root).filter((x) => x.manifest?.relations?.parent_run_id === parent).map((x) => x.manifest);
  assert.equal(kids.length, 4);
  const byName = Object.fromEntries(kids.map((k) => [k.recipe.command.at(-1), k]));
  assert.ok(byName['test/a.test.mjs'].source.source_digest);
  assert.equal(byName['test/dyn.test.mjs'].source.source_digest, undefined);
  assert.ok(kids.every((k) => k.recipe.test_digest && k.recipe.config_digest));
  assert.notEqual(byName['test/a.test.mjs'].source.source_digest, byName['test/o.test.mjs'].source.source_digest);
  const q = run([]);
  const plain = listRuns(root).filter((x) => x.manifest?.relations?.parent_run_id === /run_id (\S+)/.exec(q.stdout)[1]);
  assert.ok(plain.every((x) => x.manifest.source.source_digest === undefined && x.manifest.recipe.test_digest === undefined));
});
