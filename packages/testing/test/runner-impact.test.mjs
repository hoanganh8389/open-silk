// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 06:10 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — vùng ảnh hưởng suy từ mã: cạnh import trực tiếp / gián tiếp, tệp toàn cục ⇒ đủ phạm vi, vùng không biết hết ⇒ luôn chạy
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diskScan, impactOf, impactRoots, reachOf, readTree, readWorkspace, scanText } from '../dist/runner/impact.js';
import { shadowSelect } from '../dist/runner/shadow.js';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'bizcity-test.mjs');
const TMP = mkdtempSync(path.join(tmpdir(), 'atm-impact-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
const git = (dir, ...args) => assert.equal(spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@test.invalid', ...args]).status, 0, args.join(' '));
function write(dir, files) {
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
}
const T = (imports) => imports.map((i) => `import '${i}';`).join('\n') + "\nimport { test } from 'node:test';\ntest('x', () => {});\n";

// Kho mẫu: test/a → src/a.ts → src/deep.ts; test/b → @fx/lib (gói workspace, điều kiện development) ; test/c độc lập;
// test/dyn import(biến) ⇒ broad; test/scan đọc thư mục mà không ghi gốc ⇒ broad; test/tagged đọc thư mục có thẻ khai.
const BASE = {
  'src/deep.ts': 'export const d = 1;\n',
  'src/a.ts': "import { d } from './deep.js';\nexport const a = d;\n",
  'src/c.ts': 'export const c = 1;\n',
  'packages/lib/package.json': JSON.stringify({ name: '@fx/lib', exports: { '.': { development: './src/index.ts', default: './dist/index.js' } } }),
  'packages/lib/src/index.ts': 'export const l = 1;\n',
  'data/seed.json': '{}\n',
  'test/a.test.mjs': T(['../src/a.js']),
  'test/b.test.mjs': T(['@fx/lib']),
  'test/c.test.mjs': T(['../src/c.js']),
  'test/dyn.test.mjs': "const n = process.env.X;\nawait import(n);\nimport { test } from 'node:test';\ntest('x', () => {});\n",
  'test/scan.test.mjs': "import { readdirSync } from 'node:fs';\nreaddirSync(process.cwd());\nimport { test } from 'node:test';\ntest('x', () => {});\n",
  'test/tagged.test.mjs': "// @bizcity-impact scans data\nimport { readdirSync } from 'node:fs';\nreaddirSync(process.cwd());\nimport { test } from 'node:test';\ntest('x', () => {});\n",
  'docs/readme.md': '# x\n',
};
const TESTS = Object.keys(BASE).filter((f) => f.endsWith('.test.mjs')).sort();
function fixture(extra = {}) {
  const dir = path.join(TMP, `repo-${++seq}`);
  write(dir, { ...BASE, ...extra });
  return dir;
}
const run = (dir, changed) => impactOf(reachOf(dir, TESTS, diskScan(dir)), changed);
const hit = (r) => [...r.impacted.keys()].sort();

test('ATM-4a cạnh: trực tiếp và gián tiếp có chuỗi lý do; test không chạm thì không bị kéo vào', () => {
  const dir = fixture();
  const r = run(dir, ['src/deep.ts']);
  assert.deepEqual(hit(r), ['test/a.test.mjs', 'test/dyn.test.mjs', 'test/scan.test.mjs']);
  assert.deepEqual(r.impacted.get('test/a.test.mjs'), ['import: src/deep.ts ← src/a.ts ← test/a.test.mjs']);
  assert.ok(r.reached.has('src/deep.ts'));
  assert.deepEqual(r.global, []);
});

test('ATM-4a gói workspace: import "@fx/lib" đi tới src theo điều kiện development, không tới dist', () => {
  const r = run(fixture(), ['packages/lib/src/index.ts']);
  assert.ok(r.impacted.get('test/b.test.mjs')?.[0]?.startsWith('import: packages/lib/src/index.ts'));
  assert.ok(!r.impacted.has('test/a.test.mjs'));
});

test('ATM-4a (AT-4a-3) vùng không biết hết: import(biến) và quét thư mục không ghi gốc ⇒ luôn chạy với mọi thay đổi', () => {
  const r = run(fixture(), ['src/c.ts']);
  for (const t of ['test/dyn.test.mjs', 'test/scan.test.mjs']) {
    assert.ok(r.broad.has(t), `${t} phải broad`);
    assert.match(r.impacted.get(t)[0], /^broad: /);
  }
  assert.ok(!r.broad.has('test/tagged.test.mjs'), 'thẻ @bizcity-impact khai gốc ⇒ không broad');
  assert.ok(!r.broad.has('test/a.test.mjs'));
});

test('ATM-4a thẻ khai thư mục: đổi tệp trong thư mục được khai ⇒ test chạy; tệp ngoài ⇒ không', () => {
  const dir = fixture();
  assert.ok(run(dir, ['data/seed.json']).impacted.has('test/tagged.test.mjs'));
  assert.ok(!run(dir, ['docs/readme.md']).impacted.has('test/tagged.test.mjs'));
});

test('ATM-4a thẻ trỏ thư mục chưa có: không broad; commit thêm tệp vào đó ⇒ cây sau thay đổi có ⇒ test chạy', () => {
  const tag = "// @bizcity-impact scans libraries/\nimport { readdirSync } from 'node:fs';\nreaddirSync(process.cwd());\nimport { test } from 'node:test';\ntest('x', () => {});\n";
  const dir = fixture({ 'test/lib.test.mjs': tag });
  const r0 = impactOf(reachOf(dir, ['test/lib.test.mjs'], diskScan(dir)), ['src/c.ts']);
  assert.ok(!r0.broad.has('test/lib.test.mjs'));
  write(dir, { 'libraries/x/library.json': '{}' });
  const r1 = impactOf(reachOf(dir, ['test/lib.test.mjs'], diskScan(dir)), ['libraries/x/library.json']);
  assert.ok(r1.impacted.has('test/lib.test.mjs'));
});

test('ATM-4a chú thích không phải cạnh; chữ thư mục chỉ tính khi tệp có liệt kê thư mục', () => {
  const s = scanText("// import x from './nope.js';\n * require('../../nope')\nconst root = '../../..';\n");
  assert.deepEqual(s.specs, []);
  assert.equal(s.lists, false);
  const dir = fixture({ 'test/loc.test.mjs': "const p = 'data/';\nimport { test } from 'node:test';\ntest('x', () => {});\n" });
  const r = impactOf(reachOf(dir, ['test/loc.test.mjs'], diskScan(dir)), ['data/seed.json']);
  assert.ok(!r.impacted.has('test/loc.test.mjs'), 'chữ "data/" ở tệp không liệt kê thư mục chỉ là vị trí');
});

test('ATM-4a (AT-4a-2) tệp toàn cục ⇒ shadowSelect đề xuất ĐỦ phạm vi, fallback full, vẫn tự tin', () => {
  const dir = fixture();
  for (const g of ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'db/migrations/0001.sql', 'packages/testing/src/runner/cli.ts']) {
    const r = run(dir, [g]);
    assert.equal(r.global.length, 1, g);
    const s = shadowSelect(TESTS, [], '', { since: 'main', commit: 'abc', files: [g], impact: r });
    assert.equal(s.fallback, 'full', g);
    assert.equal(s.impacted.length, TESTS.length, g);
    assert.equal(s.deferred, 0, g);
    assert.equal(s.basis, 'trust-silk+import');
  }
});

test('ATM-4a không tới được ⇒ unmapped, không tự tin; tới được ⇒ mapped; kết quả tất định', () => {
  const dir = fixture();
  const change = { since: 'main', commit: 'abc', files: ['src/c.ts', 'docs/readme.md'] };
  const r = run(dir, change.files);
  const s = shadowSelect(TESTS, [], '', { ...change, impact: r });
  assert.deepEqual(s.unmapped, ['docs/readme.md']);
  assert.equal(s.confident, false);
  assert.equal(s.fallback, null);
  assert.ok(s.impacted.some((i) => i.file === 'test/c.test.mjs'));
  assert.equal(shadowSelect(TESTS, [], '', { ...change, impact: run(dir, change.files) }).digest, s.digest);
  const plain = shadowSelect(TESTS, [], '', change);
  assert.equal(plain.basis, 'trust-silk');
  assert.equal(plain.analyzer, undefined, 'không --impact ⇒ hình dạng cũ, không trường mới');
});

// [2026-12-19 07:12 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b — cạnh Silk → verifier → import; tệp đề xuất nào cũng có lý do
const SV = { id: 'trust.v', version: '0.1.0', commit: '', path: 'docs/silk/trust.v.silk.md', digest: 'v', refs: ['test/c.test.mjs', 'tools/v.mjs'], failures: 0 };
const VERIFIER = { 'tools/v.mjs': "import '../src/deep.js';\n" };

test('ATM-4b Silk nêu verifier: thay đổi tới verifier qua import ⇒ test của Silk, lý do Silk ⇐ chuỗi import', () => {
  const dir = fixture(VERIFIER);
  const roots = impactRoots(TESTS, SV.refs, dir);
  assert.deepEqual(roots.slice(TESTS.length), ['tools/v.mjs'], 'verifier là gốc thêm, test không lặp');
  const change = { since: 'main', commit: 'abc', files: ['src/deep.ts'] };
  const s = shadowSelect(TESTS, [SV], '', { ...change, impact: impactOf(reachOf(dir, roots, diskScan(dir)), change.files) });
  const c = s.impacted.find((i) => i.file === 'test/c.test.mjs');
  assert.deepEqual(c?.reasons, ['trust.v@0.1.0 ⇐ import: src/deep.ts ← tools/v.mjs']);
  assert.equal(s.broad, 2, 'chỉ đếm tệp test trong kế hoạch (dyn, scan), không đếm verifier');
  // đối chứng: không có Silk thì test/c không bị kéo vào (nó không import deep)
  const plain = shadowSelect(TESTS, [], '', { ...change, impact: impactOf(reachOf(dir, roots, diskScan(dir)), change.files) });
  assert.ok(!plain.impacted.some((i) => i.file === 'test/c.test.mjs'));
});

test('ATM-4b (AT-4b) mọi tệp đề xuất có ít nhất một lý do, trong mọi tình huống', () => {
  const dir = fixture(VERIFIER);
  const roots = impactRoots(TESTS, SV.refs, dir);
  for (const files of [['src/deep.ts'], ['src/c.ts'], ['package.json'], ['docs/readme.md'], ['test/c.test.mjs'], [SV.path], ['tools/v.mjs']]) {
    const s = shadowSelect(TESTS, [SV], '', { since: 'main', commit: 'abc', files, impact: impactOf(reachOf(dir, roots, diskScan(dir)), files) });
    for (const i of s.impacted) assert.ok(i.reasons.length > 0 && i.reasons.every((r) => r.length > 0), `${files}: ${i.file}`);
  }
});

// [2026-12-19 07:22 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-5a — cây git trong bộ nhớ thay cho existsSync: cùng kết quả, tệp bị bỏ qua không phải cạnh
const shape = (reach) => JSON.stringify([...reach].map(([t, r]) => [t, [...r.files.keys()].sort(), [...r.dirs.keys()].sort(), r.broad]));

test('ATM-5a cây git và đĩa cho cùng vùng ảnh hưởng; tệp mới chưa commit vẫn thấy', () => {
  const dir = fixture(VERIFIER);
  git(dir, 'init', '-q'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'base');
  write(dir, { 'src/new.ts': 'export const n = 1;\n', 'test/a.test.mjs': T(['../src/a.js', '../src/new.js']) }); // chưa commit
  const ws = readWorkspace(dir);
  assert.ok(ws.tree?.files.has('src/new.ts'), 'tệp chưa commit (không bị bỏ qua) nằm trong cây');
  const viaGit = reachOf(dir, TESTS, diskScan(dir), ws);
  const viaDisk = reachOf(dir, TESTS, diskScan(dir), { ...ws, tree: null });
  assert.equal(shape(viaGit), shape(viaDisk));
  assert.ok(impactOf(viaGit, ['src/new.ts']).impacted.has('test/a.test.mjs'));
});

test('ATM-5a tệp git bỏ qua không phải cạnh: import tới nó mà không có bản src ⇒ broad (thận trọng); ngoài repo git ⇒ đọc đĩa', () => {
  const dir = fixture({ '.gitignore': 'gen/\n', 'gen/out.js': 'export const g = 1;\n', 'test/gen.test.mjs': T(['../gen/out.js']) });
  assert.equal(readTree(dir), null, 'chưa phải repo git');
  assert.deepEqual(reachOf(dir, ['test/gen.test.mjs'], diskScan(dir)).get('test/gen.test.mjs').broad, []);
  git(dir, 'init', '-q'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'base');
  assert.equal(readTree(dir).files.has('gen/out.js'), false);
  assert.match(reachOf(dir, ['test/gen.test.mjs'], diskScan(dir)).get('test/gen.test.mjs').broad[0], /cannot resolve \.\.\/gen\/out\.js/);
});

test('ATM-5a analysis_ms ghi vào đề xuất nhưng nằm ngoài digest', () => {
  const dir = fixture();
  const change = { since: 'main', commit: 'abc', files: ['src/deep.ts'], impact: run(dir, ['src/deep.ts']) };
  const a = shadowSelect(TESTS, [], '', { ...change, analysisMs: 5.4 });
  const b = shadowSelect(TESTS, [], '', { ...change, analysisMs: 999 });
  assert.equal(a.analysis_ms, 5);
  assert.equal(a.digest, b.digest);
  assert.equal(shadowSelect(TESTS, [], '', change).analysis_ms, undefined);
});

test('ATM-4a CLI: plan --shadow-since HEAD~1 --impact --json mang analyzer và lý do import; lượt không bị đổi', () => {
  const dir = fixture();
  writeFileSync(path.join(dir, 'bizcity.test.json'), JSON.stringify({ repo: 'fixture-app', runner: 'node-test', suffix: ['.test.mjs'] }));
  git(dir, 'init', '-q'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'base');
  write(dir, { 'src/deep.ts': 'export const d = 2;\n' }); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'change');
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const p = spawnSync(process.execPath, [BIN, 'plan', '--config', path.join(dir, 'bizcity.test.json'), '--shadow-since', 'HEAD~1', '--impact', '--json'], { env, encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
  const plan = JSON.parse(p.stdout);
  assert.equal(plan.shadow.analyzer, 'atm-impact@1');
  assert.ok(Number.isInteger(plan.shadow.analysis_ms) && plan.shadow.analysis_ms >= 0, 'Impact Analysis Duration được đo');
  assert.equal(plan.shadow.fallback, null);
  assert.equal(plan.shadow.confident, true);
  const a = plan.shadow.impacted.find((i) => i.file === 'test/a.test.mjs');
  assert.deepEqual(a.reasons, ['import: src/deep.ts ← src/a.ts ← test/a.test.mjs']);
  assert.equal(plan.files.length, TESTS.length, 'kế hoạch chạy vẫn đủ: chỉ là bóng');
});

// [2026-12-21 07:35 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — thẻ imports: import(biến) khai thư mục nạp ⇒ hết broad, và theo import tiếp trong thư mục đó
const LOADER = (tag) => `${tag}import { test } from 'node:test';\nconst n = process.env.X;\nawait import(n);\ntest('x', () => {});\n`;
const runOne = (dir, changed) => impactOf(reachOf(dir, ['test/ld.test.mjs'], diskScan(dir)), changed);

test('ATM-4a thẻ imports: hết broad; đổi tệp trong thư mục khai hoặc tệp nó import ⇒ chạy; tệp ngoài ⇒ không', () => {
  const dir = fixture({
    'test/ld.test.mjs': LOADER('// @bizcity-impact imports mods\n'),
    'mods/m1.ts': "import { u } from '../util/u.js';\nexport const m = u;\n",
    'util/u.ts': 'export const u = 1;\n',
    'other/o.ts': 'export const o = 1;\n',
  });
  const r = runOne(dir, ['mods/m1.ts']);
  assert.ok(!r.broad.has('test/ld.test.mjs'), 'có thẻ imports ⇒ không broad');
  assert.ok(r.impacted.has('test/ld.test.mjs'), 'đổi tệp trong thư mục khai ⇒ chạy');
  assert.ok(runOne(dir, ['util/u.ts']).impacted.has('test/ld.test.mjs'), 'import tiếp của tệp trong thư mục ⇒ chạy');
  assert.ok(!runOne(dir, ['other/o.ts']).impacted.has('test/ld.test.mjs'), 'tệp ngoài ⇒ không');
});

test('ATM-4a thẻ imports trỏ thư mục không có trong cây ⇒ vẫn broad (không biết ⇒ chạy đủ)', () => {
  const dir = fixture({ 'test/ld.test.mjs': LOADER('// @bizcity-impact imports nope\n') });
  assert.ok(runOne(dir, ['src/c.ts']).broad.has('test/ld.test.mjs'));
});

test('ATM-4a không có thẻ imports: import(biến) vẫn broad', () => {
  const dir = fixture({ 'test/ld.test.mjs': LOADER('') });
  assert.ok(runOne(dir, ['src/c.ts']).broad.has('test/ld.test.mjs'));
});

test('ATM-4a thẻ imports: lời giải thích sau " — " không bị đọc là đường dẫn', () => {
  const dir = fixture({ 'test/ld.test.mjs': LOADER('// @bizcity-impact imports mods — nạp mọi module theo tên\n'), 'mods/m1.ts': 'export const m = 1;\n' });
  const r = runOne(dir, ['mods/m1.ts']);
  assert.ok(!r.broad.has('test/ld.test.mjs'));
  assert.ok(r.impacted.has('test/ld.test.mjs'));
});

test('ATM-4a import có hậu tố bundler (?raw) trỏ tệp có thật ⇒ cạnh tệp, không broad', () => {
  const dir = fixture({ 'test/ld.test.mjs': "import t from '../docs/note.md?raw';\nimport { test } from 'node:test';\ntest('x', () => { void t; });\n", 'docs/note.md': '# n\n' });
  const r = runOne(dir, ['docs/note.md']);
  assert.ok(!r.broad.has('test/ld.test.mjs'));
  assert.ok(r.impacted.has('test/ld.test.mjs'));
});
