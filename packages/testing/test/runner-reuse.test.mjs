// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 08:01 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b — dùng lại bằng chứng: chỉ từ lượt PASS, sạch, nguyên vẹn, chưa từng đỏ cùng vân tay; lượt có dùng lại không bao giờ full
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findReuse } from '../dist/runner/reuse.js';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'bizcity-test.mjs');
const TMP = mkdtempSync(path.join(tmpdir(), 'atm-reuse-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
const T = (imports, body = '') => imports.map((i) => `import '${i}';`).join('\n') + `\nimport { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('x', () => { ${body} });\n`;
const BASE = {
  'src/deep.ts': 'export const d = 1;\n', 'src/a.mjs': "import './deep.ts';\nexport const a = 1;\n", 'src/other.mjs': 'export const o = 1;\n', 'docs/x.md': '# x\n',
  'test/a.test.mjs': T(['../src/a.mjs']), 'test/o.test.mjs': T(['../src/other.mjs']),
  'test/flaky.test.mjs': T([], "assert.equal(process.env.ATM_FLAKY ?? '0', '0');"),
  'test/dyn.test.mjs': "await import(process.env.X ?? './none.mjs').catch(() => {});\n" + T([]),
  'bizcity.test.json': JSON.stringify({ repo: 'fx', runner: 'node-test', suffix: ['.test.mjs'] }), 'package-lock.json': '{}',
};
const git = (dir, ...a) => assert.equal(spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@test.invalid', ...a]).status, 0, a.join(' '));
function repo(extra = {}) {
  const dir = path.join(TMP, `repo-${++seq}`);
  for (const [f, body] of Object.entries({ ...BASE, ...extra })) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
  git(dir, 'init', '-q'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'base');
  return { dir, root: path.join(TMP, `ev-${seq}`) };
}
function cli(r, args, env = {}) {
  const e = { ...process.env, ...env }; delete e.NODE_TEST_CONTEXT;
  const p = spawnSync(process.execPath, [BIN, ...args, '--config', path.join(r.dir, 'bizcity.test.json'), '--root', r.root], { env: e, encoding: 'utf8', timeout: 150_000 });
  return { code: p.status, out: p.stdout + p.stderr, id: /run_id (\S+)/.exec(p.stdout)?.[1] };
}
const agg = (r, id) => JSON.parse(readFileSync(path.join(r.root, 'runs', id, 'artifacts', 'aggregate.json'), 'utf8'));
const man = (r, id) => JSON.parse(readFileSync(path.join(r.root, 'runs', id, 'manifest.json'), 'utf8'));
const statusOf = (r, id) => Object.fromEntries(agg(r, id).batches.map((b) => [b.files?.[0]?.file ?? b.batch, b.status]));

test('ATM-6b (AT-6b-2) dùng lại ⇒ REUSED_VERIFIED, lượt PASS nhưng KHÔNG full; inspect --require-full từ chối; mẻ broad luôn chạy', () => {
  const r = repo();
  const first = cli(r, ['run', '--fingerprint', '--workers', '2']);
  assert.equal(first.code, 0, first.out);
  const second = cli(r, ['run', '--reuse', '--workers', '2']);
  assert.equal(second.code, 0, second.out);
  assert.match(second.out, /reuse: 3\/4 batch\(es\) answered/);
  assert.match(second.out, /PASS \(not a full PASS\) · files 4\/4 \(3 REUSED_VERIFIED, not run\)/);
  assert.deepEqual(statusOf(r, second.id), { 'test/a.test.mjs': 'REUSED_VERIFIED', 'test/dyn.test.mjs': 'PASS', 'test/flaky.test.mjs': 'REUSED_VERIFIED', 'test/o.test.mjs': 'REUSED_VERIFIED' });
  const firstKids = new Set(agg(r, first.id).batches.map((b) => b.run_id));
  assert.ok(agg(r, second.id).batches.filter((b) => b.reused_from).every((b) => firstKids.has(b.reused_from) && b.run_id === b.reused_from), 'trỏ đúng lượt con nguồn');
  assert.equal(agg(r, second.id).full, false);
  const m = man(r, second.id);
  assert.ok(m.recipe.command.includes('--reuse'));
  assert.deepEqual(m.metrics.filter((x) => x.key.startsWith('reused_')).map((x) => [x.key, x.value]), [['reused_batches', 3], ['reused_files', 3]]);
  assert.equal(cli(r, ['inspect', '--run-id', second.id, '--require-full']).code, 1, 'cổng phát hành từ chối');
  assert.equal(cli(r, ['inspect', '--run-id', second.id]).code, 0, 'bằng chứng nguyên vẹn, kể cả lượt con nguồn');
  assert.equal(cli(r, ['inspect', '--run-id', first.id, '--require-full']).code, 0, 'lượt chạy đủ vẫn là full');
});

test('ATM-6b (AT-6b-3) sửa tệp nguồn trong vùng ⇒ mẻ đó chạy lại; mẻ khác vẫn dùng lại', () => {
  const r = repo();
  assert.equal(cli(r, ['run', '--fingerprint']).code, 0);
  writeFileSync(path.join(r.dir, 'src/deep.ts'), 'export const d = 2;\n');
  git(r.dir, 'commit', '-qam', 'đổi deep');
  const again = cli(r, ['run', '--reuse']);
  assert.equal(again.code, 0, again.out);
  const s = statusOf(r, again.id);
  assert.equal(s['test/a.test.mjs'], 'PASS', 'tới deep.ts gián tiếp ⇒ chạy thật');
  assert.equal(s['test/o.test.mjs'], 'REUSED_VERIFIED');
});

test('ATM-6b (AT-6b-1) không dùng lại từ lượt từng ĐỎ cùng vân tay (flaky), dù có lượt PASS sau đó', () => {
  const r = repo();
  assert.equal(cli(r, ['run', '--fingerprint'], { ATM_FLAKY: '1' }).code, 1);
  assert.equal(cli(r, ['run', '--fingerprint']).code, 0);
  const again = cli(r, ['run', '--reuse']);
  assert.equal(statusOf(r, again.id)['test/flaky.test.mjs'], 'PASS', 'chạy thật');
  assert.equal(statusOf(r, again.id)['test/a.test.mjs'], 'REUSED_VERIFIED');
});

test('ATM-6b (AT-6b-1) lượt cũ không ghi vân tay ⇒ không trúng; mẻ không có vân tay nguồn ⇒ lý do rõ', () => {
  const r = repo();
  assert.equal(cli(r, ['run']).code, 0);
  assert.match(cli(r, ['run', '--reuse']).out, /reuse: 0\/4 batch/);
  assert.match(findReuse(r.root, new Map([[99, null]])).get(99).why, /no source digest/);
});

test('ATM-6b (AT-6b-1) không dùng lại từ cây bẩn (dù tệp bẩn nằm ngoài vùng)', () => {
  const r = repo();
  writeFileSync(path.join(r.dir, 'docs/x.md'), '# bẩn\n');
  const dirty = cli(r, ['run', '--fingerprint']);
  assert.match(dirty.out, /not a full PASS/, 'cây bẩn ⇒ không full');
  writeFileSync(path.join(r.dir, 'docs/x.md'), '# x\n');
  const again = cli(r, ['run', '--reuse']);
  assert.match(again.out, /reuse: 0\/4 batch/, again.out);
});

test('ATM-6b (AT-6b-1) không dùng lại khi bằng chứng nguồn mất artifact', () => {
  const r = repo();
  const first = cli(r, ['run', '--fingerprint']);
  assert.equal(first.code, 0, first.out);
  const src = agg(r, first.id).batches.find((b) => b.files?.[0]?.file === 'test/o.test.mjs').run_id;
  unlinkSync(path.join(r.root, 'runs', src, 'artifacts', 'output.log'));
  const again = cli(r, ['run', '--reuse']);
  assert.equal(statusOf(r, again.id)['test/o.test.mjs'], 'PASS', 'nguồn thiếu artifact ⇒ chạy thật');
  assert.equal(statusOf(r, again.id)['test/a.test.mjs'], 'REUSED_VERIFIED');
});

test('ATM-6b (AT-6b-1) mẻ có ca skip không bao giờ được dùng lại', () => {
  const r = repo({ 'test/skip.test.mjs': "import { test } from 'node:test';\ntest('bỏ qua', { skip: true }, () => {});\ntest('chạy', () => {});\n", 'bizcity.test.json': JSON.stringify({ repo: 'fx', runner: 'node-test', suffix: ['.test.mjs'], allowSkips: [{ file: 'test/skip.test.mjs', max: 1, reason: 'ca mẫu' }] }) });
  const first = cli(r, ['run', '--fingerprint']);
  assert.equal(first.code, 0, first.out);
  const again = cli(r, ['run', '--reuse']);
  assert.equal(statusOf(r, again.id)['test/skip.test.mjs'], 'PASS', 'chạy thật');
  assert.equal(statusOf(r, again.id)['test/o.test.mjs'], 'REUSED_VERIFIED');
});

// [2026-12-19 08:58 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — số đo đệm, kiểm chéo trúng sai, tắt dùng lại khi có trúng sai
const metricsOf = (r, id) => Object.fromEntries(man(r, id).metrics.map((m) => [m.key, m.value]));

test('ATM-6c số đo: eligible / hits / lý do trượt đếm được, thời gian worker tránh được, ghi trong aggregate và manifest', () => {
  const r = repo();
  const first = cli(r, ['run', '--reuse']);
  assert.deepEqual(agg(r, first.id).reuse.misses, { no_source_digest: 1, no_earlier_run: 3 }, first.out);
  const second = cli(r, ['run', '--reuse']);
  const u = agg(r, second.id).reuse;
  assert.deepEqual([u.check, u.batches, u.eligible, u.hits, u.misses], [false, 4, 3, 3, { no_source_digest: 1 }]);
  const src = agg(r, first.id).batches.filter((b) => b.files[0].file !== 'test/dyn.test.mjs').reduce((n, b) => n + b.duration_ms, 0);
  assert.equal(u.avoided_worker_ms, src, 'đúng tổng thời gian các mẻ nguồn');
  const m = metricsOf(r, second.id);
  assert.deepEqual([m.reuse_eligible, m.reuse_hits, m.avoided_worker_ms], [3, 3, src]);
  assert.ok(m.reuse_lookup_ms > 0 && !('reuse_false_hits' in m), 'không kiểm chéo ⇒ không có số trúng sai (UNKNOWN, không phải 0)');
});

test('ATM-6c --reuse-check chạy thật mọi mẻ, so với nguồn: khớp ⇒ 0 trúng sai và lượt vẫn được full', () => {
  const r = repo();
  cli(r, ['run', '--fingerprint']);
  const c = cli(r, ['run', '--reuse-check']);
  assert.equal(c.code, 0, c.out);
  assert.ok(agg(r, c.id).batches.every((b) => b.status === 'PASS' && !b.reused_from), 'không mẻ nào bị bỏ chạy');
  const m = metricsOf(r, c.id);
  assert.deepEqual([m.reuse_checked, m.reuse_false_hits], [3, 0]);
  assert.equal(cli(r, ['inspect', '--run-id', c.id, '--require-full']).code, 0);
});

test('ATM-6c trúng sai (kết quả khác) ⇒ báo, tắt --reuse tới khi có lượt kiểm chéo sạch; vân tay đỏ vẫn không dùng lại', () => {
  const r = repo();
  cli(r, ['run', '--fingerprint']);
  const bad = cli(r, ['run', '--reuse-check'], { ATM_FLAKY: '1' });
  assert.equal(metricsOf(r, bad.id).reuse_false_hits, 1, bad.out);
  assert.deepEqual(agg(r, bad.id).reuse.false_hits.map((f) => f.files), [['test/flaky.test.mjs']]);
  const off = cli(r, ['run', '--reuse']);
  assert.match(off.out, /reuse: OFF/);
  assert.equal(agg(r, off.id).reuse.blocked_by, bad.id);
  assert.ok(agg(r, off.id).batches.every((b) => !b.reused_from));
  assert.equal(metricsOf(r, cli(r, ['run', '--reuse-check']).id).reuse_false_hits, 0);
  const on = cli(r, ['run', '--reuse']);
  assert.equal(statusOf(r, on.id)['test/a.test.mjs'], 'REUSED_VERIFIED');
  assert.equal(statusOf(r, on.id)['test/flaky.test.mjs'], 'PASS');
});

test('ATM-6c trúng sai cả khi vẫn PASS nhưng số ca khác', () => {
  const r = repo({ 'test/n.test.mjs': "import { test } from 'node:test';\ntest('1', () => {});\nif (process.env.ATM_MORE) test('2', () => {});\n" });
  cli(r, ['run', '--fingerprint']);
  const c = cli(r, ['run', '--reuse-check'], { ATM_MORE: '1' });
  assert.equal(statusOf(r, c.id)['test/n.test.mjs'], 'PASS');
  assert.equal(metricsOf(r, c.id).reuse_false_hits, 1, c.out);
});

test('ATM-6c commit đổi giữa lượt nguồn ⇒ vân tay chụp lúc đầu không còn đúng ⇒ không dùng lại từ lượt đó', () => {
  const r = repo({ 'test/b.test.mjs': "import { test } from 'node:test';\nimport { spawnSync } from 'node:child_process';\ntest('x', () => { if (process.env.ATM_COMMIT) spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@test.invalid', 'commit', '-q', '--allow-empty', '-m', 'x']); });\n" });
  const moved = cli(r, ['run', '--fingerprint'], { ATM_COMMIT: '1' });
  assert.match(moved.out, /SOURCE_CHANGED/);
  const again = cli(r, ['run', '--reuse']);
  assert.match(again.out, /reuse: 0\/5 batch/, again.out);
  assert.equal(agg(r, again.id).reuse.misses.outcome, 4);
});

test('ATM-6c --reuse và --reuse-check không đi cùng nhau', () => {
  assert.equal(cli(repo(), ['run', '--reuse', '--reuse-check']).code, 2);
});

// [2026-12-19 09:07 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c — lỗi của 6a/6b: tệp toàn cục đổi mà vân tay không đổi ⇒ dùng lại kết quả cũ
test('ATM-6c sửa tệp toàn cục (package.json, SQL) không test nào import ⇒ không mẻ nào được dùng lại', () => {
  const r = repo({ 'package.json': '{"type":"module"}', 'db/migrations/0001_a.sql': 'SELECT 1;\n' });
  cli(r, ['run', '--fingerprint']);
  for (const [f, body] of [['package.json', '{"type":"module","exports":{}}'], ['db/migrations/0001_a.sql', 'SELECT 2;\n']]) {
    writeFileSync(path.join(r.dir, f), body); git(r.dir, 'commit', '-qam', f);
    assert.match(cli(r, ['run', '--reuse']).out, /reuse: 0\/4 batch/, f);
  }
});
