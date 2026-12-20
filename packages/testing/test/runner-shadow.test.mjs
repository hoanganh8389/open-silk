// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-18 01:29 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-2 — chọn bóng: Trust Silk đề xuất tệp bị ảnh hưởng, lượt vẫn chạy đủ, đo tệp hỏng bị đề xuất hoãn (shadow_missed)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../dist/runner/config.js';
import { buildPlan } from '../dist/runner/plan.js';
import { readTrustSilks } from '../dist/runner/priority.js';
import { changedFiles, shadowOutcome, shadowPlan, shadowSelect } from '../dist/runner/shadow.js';
import { verifyRun } from '../dist/evidence/index.js';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'bizcity-test.mjs');
const TMP = mkdtempSync(path.join(tmpdir(), 'atr-shadow-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;

const silk = (id, refs) => [
  '---', 'silk: bizcity_silk_thread@1', 'kind: trust', `id: ${id}`, 'version: 0.1.0', 'commit: 0123456789abcdef0123456789abcdef01234567', '---', '',
  `# Silk — ${id}`, '', '## Tests', '', ...refs.map((r) => `- \`${r}\``), '',
].join('\n');
const ok = (name) => `import { test } from 'node:test';\ntest('${name}', () => {});\n`;
const bad = (name) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('${name}', () => { assert.equal(1, 2); });\n`;
const git = (dir, ...args) => assert.equal(spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@test.invalid', ...args]).status, 0, args.join(' '));

function write(dir, files) {
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
}
// hai commit: nền rồi thay đổi; --shadow-since HEAD~1 đo đúng thay đổi đó
function repo(base, change) {
  const dir = path.join(TMP, `repo-${++seq}`);
  write(dir, base);
  writeFileSync(path.join(dir, 'bizcity.test.json'), JSON.stringify({ repo: 'fixture-app', runner: 'node-test', suffix: ['.test.mjs'] }));
  writeFileSync(path.join(dir, 'package-lock.json'), '{}');
  git(dir, 'init', '-q'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'base');
  write(dir, change); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'change');
  return { dir, cfg: path.join(dir, 'bizcity.test.json'), root: path.join(TMP, `evidence-${seq}`) };
}
function cli(r, args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const p = spawnSync(process.execPath, [BIN, ...args, '--config', r.cfg, '--root', r.root], { env, encoding: 'utf8', timeout: 150_000 });
  return { code: p.status, out: p.stdout + p.stderr, id: /run_id (\S+)/.exec(p.stdout)?.[1] };
}
const S = (id, refs, p = `docs/silk/${id}.silk.md`) => ({ id, version: '0.1.0', commit: '', path: p, digest: id, refs, failures: 0 });

test('ATM-2 đề xuất: tệp test đổi, Silk nêu tệp đổi, Silk tự đổi ⇒ bị ảnh hưởng; còn lại hoãn; tất định', () => {
  const files = ['test/a.test.mjs', 'test/b.test.mjs', 'test/c.test.mjs', 'test/d.test.mjs'];
  const silks = [S('trust.a', ['src/a.mjs', 'test/a.test.mjs']), S('trust.b', ['src/b.mjs', 'test/b.test.mjs']), S('trust.c', ['test/c.test.mjs'])];
  const change = { since: 'main', commit: 'abc', files: ['docs/silk/trust.c.silk.md', 'src/a.mjs', 'test/d.test.mjs'] };
  const s = shadowSelect(files, silks, '', change);
  assert.deepEqual(s.impacted.map((i) => [i.file, i.reasons]), [
    ['test/a.test.mjs', ['trust.a@0.1.0 (src/a.mjs)']],
    ['test/c.test.mjs', ['trust.c@0.1.0 (Silk changed)']],
    ['test/d.test.mjs', ['changed']],
  ]);
  assert.equal(s.deferred, 1);
  assert.deepEqual([s.unmapped, s.confident], [[], true]);
  assert.match(s.digest, /^sha256:/);
  assert.equal(shadowSelect(files, silks, '', change).digest, s.digest, 'tất định');
});

test('ATM-2 âm: tệp đổi không Silk nào nêu ⇒ không tự tin; app trong thư mục con; kế hoạch một phần bị từ chối; sót được đếm', () => {
  const files = ['test/a.test.mjs', 'test/b.test.mjs'];
  const silks = [S('trust.a', ['apps/api/src/a.mjs', 'apps/api/test/a.test.mjs', 'apps/web/test/b.test.mjs'])];
  const s = shadowSelect(files, silks, 'apps/api', { since: 'main', commit: 'abc', files: ['apps/api/src/a.mjs', 'apps/api/src/new.mjs'] });
  assert.deepEqual(s.impacted.map((i) => i.file), ['test/a.test.mjs'], 'ref của app khác không chạm');
  assert.deepEqual([s.unmapped, s.confident], [['apps/api/src/new.mjs'], false]);
  const out = shadowOutcome(s, [{ file: 'test/a.test.mjs', failed: true }, { file: 'test/b.test.mjs', failed: true }]);
  assert.deepEqual([out.caught, out.missed], [['test/a.test.mjs'], ['test/b.test.mjs']]);
  const dir = path.join(TMP, 'plain'); write(dir, { 'test/a.test.mjs': ok('a') });
  writeFileSync(path.join(dir, 'bizcity.test.json'), JSON.stringify({ repo: 'plain-app', runner: 'node-test', suffix: ['.test.mjs'] }));
  const plan = buildPlan(dir, loadConfig(path.join(dir, 'bizcity.test.json')));
  assert.throws(() => shadowPlan({ ...plan, scope: 'partial' }, s), /only a full plan/);
  const sp = shadowPlan(plan, s);
  assert.deepEqual([sp.files, sp.batches, sp.test_digest], [plan.files, plan.batches, plan.test_digest], 'đề xuất không đổi tệp / mẻ');
  assert.notEqual(sp.plan_digest, plan.plan_digest);
});

test('ATM-2 git: thay đổi tính từ merge base, kể cả tệp chưa commit', () => {
  const r = repo({ 'src/a.mjs': 'a', 'test/a.test.mjs': ok('a') }, { 'src/a.mjs': 'a2' });
  writeFileSync(path.join(r.dir, 'src/new.mjs'), 'n');
  const c = changedFiles(r.dir, 'HEAD~1');
  assert.deepEqual(c.files, ['src/a.mjs', 'src/new.mjs']);
  assert.match(c.commit, /^[0-9a-f]{40}$/);
  assert.throws(() => changedFiles(r.dir, 'no-such-ref'), /shadow: git merge-base failed/);
});

test('ATM-2 chạy thật: lượt vẫn chạy đủ, cùng kết quả; đề xuất bắt tệp hỏng có Silk, đếm tệp hỏng bị hoãn là sót', () => {
  const base = {
    'docs/silk/trust.a.silk.md': silk('trust.a', ['src/a.mjs', 'test/a.test.mjs']),
    'docs/silk/trust.b.silk.md': silk('trust.b', ['src/b.mjs', 'test/b.test.mjs']),
    'src/a.mjs': 'export const a = 1;\n', 'src/b.mjs': 'export const b = 1;\n',
    'test/a.test.mjs': ok('a'), 'test/b.test.mjs': ok('b'), 'test/c.test.mjs': bad('c'),
  };
  // thay đổi chạm src/a.mjs làm a hỏng (bắt được); c hỏng sẵn, không tệp đổi nào nối tới nó (đề xuất hoãn ⇒ sót)
  const r = repo(base, { 'src/a.mjs': 'export const a = 2;\n', 'test/a.test.mjs': bad('a') });
  const plain = cli(r, ['run', '--workers', '1']);
  const shadow = cli(r, ['run', '--workers', '1', '--shadow-since', 'HEAD~1']);
  for (const x of [plain, shadow]) { assert.equal(x.code, 1, x.out); assert.match(x.out, /files 3\/3 · 1 passed, 2 failed/); }
  assert.match(shadow.out, /shadow: would run 1, defer 2 · 2 failing file\(s\): caught 1, missed 1 \(test\/c\.test\.mjs\)/);
  const read = (id, ...rel) => JSON.parse(readFileSync(path.join(r.root, 'runs', id, ...rel), 'utf8'));
  const m = read(shadow.id, 'manifest.json');
  const metric = (k) => m.metrics.find((x) => x.key === k)?.value;
  assert.deepEqual([metric('shadow_impacted'), metric('shadow_deferred'), metric('shadow_missed')], [1, 2, 1]);
  assert.equal(read(plain.id, 'manifest.json').metrics.find((x) => x.key === 'shadow_missed'), undefined, 'không có đề xuất ⇒ không có chỉ số');
  assert.deepEqual(m.counts, read(plain.id, 'manifest.json').counts, 'đề xuất không đổi kết quả');
  assert.ok(m.recipe.command.includes('--shadow-since'));
  const plan = read(shadow.id, 'artifacts', 'plan.json');
  assert.equal(plan.scope, 'full');
  assert.deepEqual(plan.shadow.impacted, [{ file: 'test/a.test.mjs', reasons: ['changed', 'trust.a@0.1.0 (src/a.mjs, test/a.test.mjs)'] }]);
  assert.equal(plan.shadow.confident, true);
  for (const id of [plain.id, shadow.id]) assert.equal(verifyRun(r.root, id).ok, true, id);
  // [2026-12-20 10:56 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7b — chạy lại một mẻ: không cần nhắc lại cờ, ref viết khác cũng được; lượt chạy lại mang đề xuất của lượt gốc
  for (const flags of [[], ['--shadow-since', 'HEAD^']]) {
    const retry = cli(r, ['run', ...flags, '--batch', '1', '--retry-of', shadow.id]);
    assert.equal(retry.code, 1, retry.out);
    const again = read(retry.id, 'artifacts', 'plan.json');
    assert.deepEqual([again.scope, again.batches.length, again.shadow], ['partial', 1, plan.shadow]);
  }
  const bare = cli(r, ['run', '--shadow-since', 'HEAD~1', '--batch', '1', '--retry-of', plain.id]);
  assert.equal(read(bare.id, 'artifacts', 'plan.json').shadow, undefined, 'lượt gốc không có đề xuất ⇒ lượt chạy lại cũng không');
  const p = cli(r, ['plan', '--shadow-since', 'HEAD~1']);
  assert.match(p.out, /shadow since HEAD~1 \([0-9a-f]{12}\): 2 changed file\(s\) · would run 1 · would defer 2/);
  assert.equal(readTrustSilks(r.dir).length, 2);
});

// [2026-12-18 01:49 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-3 — shadowIgnore (tài liệu, có lý do) và Silk chỉ ghim lại không làm đề xuất "không tự tin" / phình to
test('ATM-3 cấu hình: shadowIgnore cần lý do; mã, tệp gói, lockfile, thư mục Silk và thư mục test bị từ chối', () => {
  const dir = path.join(TMP, 'cfg'); mkdirSync(path.join(dir, 'test'), { recursive: true });
  const cfg = (shadowIgnore) => { writeFileSync(path.join(dir, 'bizcity.test.json'), JSON.stringify({ repo: 'cfg-app', runner: 'node-test', shadowIgnore })); return () => loadConfig(path.join(dir, 'bizcity.test.json')); };
  assert.deepEqual(cfg([{ path: 'docs/guides/', reason: 'tài liệu' }, { path: '*.md', reason: 'văn bản' }, { path: 'CITATION.cff', reason: 'trích dẫn' }])().shadowIgnore.length, 3);
  assert.deepEqual(cfg(undefined)().shadowIgnore, []);
  for (const bad of [
    [{ path: 'docs/' }], [{ path: '*.ts', reason: 'x' }], [{ path: '*.json', reason: 'x' }], [{ path: 'package.json', reason: 'x' }],
    [{ path: 'pnpm-lock.yaml', reason: 'x' }], [{ path: 'src/a.mjs', reason: 'x' }], [{ path: 'docs/silk/', reason: 'x' }],
    [{ path: 'test/', reason: 'x' }], [{ path: '../x/', reason: 'x' }], [{ path: '*', reason: 'x' }], [{ path: 'db/m.sql', reason: 'x' }],
  ]) assert.throws(cfg(bad), /shadowIgnore/, JSON.stringify(bad));
});

test('ATM-3 đề xuất: tệp bị bỏ qua không làm "không tự tin"; Silk chỉ ghim lại không kéo tệp vào', () => {
  const files = ['test/a.test.mjs', 'test/b.test.mjs'];
  const silks = [S('trust.a', ['src/a.mjs', 'test/a.test.mjs']), S('trust.b', ['test/b.test.mjs'])];
  const change = { since: 'main', commit: 'abc', files: ['README.md', 'docs/silk/trust.b.silk.md', 'src/a.mjs'], pinOnly: ['docs/silk/trust.b.silk.md'] };
  const s = shadowSelect(files, silks, '', { ...change, ignore: [{ path: '*.md', reason: 'văn bản' }] });
  assert.deepEqual(s.impacted.map((i) => i.file), ['test/a.test.mjs'], 'trust.b chỉ ghim lại ⇒ b không bị kéo vào');
  assert.deepEqual([s.ignored, s.pin_only, s.unmapped, s.confident], [['README.md'], ['docs/silk/trust.b.silk.md'], [], true]);
  // không khai bỏ qua ⇒ README làm đề xuất không tự tin; Silk đổi thật (không phải chỉ ghim) ⇒ b vào
  const t = shadowSelect(files, silks, '', { ...change, pinOnly: [] });
  assert.deepEqual([t.impacted.map((i) => i.file), t.unmapped, t.confident], [['test/a.test.mjs', 'test/b.test.mjs'], ['README.md'], false]);
  // *.md không che được Silk đổi thật
  const u = shadowSelect(files, silks, '', { ...change, pinOnly: [], ignore: [{ path: '*.md', reason: 'văn bản' }] });
  assert.deepEqual(u.impacted.map((i) => i.file), ['test/a.test.mjs', 'test/b.test.mjs']);
});

test('ATM-3 git: Silk chỉ đổi dòng commit: là ghim lại; đổi nội dung thì không', () => {
  const body = silk('trust.p', ['test/a.test.mjs']);
  const r = repo({ 'docs/silk/trust.p.silk.md': body, 'docs/silk/trust.q.silk.md': silk('trust.q', ['test/a.test.mjs']), 'test/a.test.mjs': ok('a') }, {
    'docs/silk/trust.p.silk.md': body.replace(/^commit: .*$/m, 'commit: fedcba9876543210fedcba9876543210fedcba98'),
    'docs/silk/trust.q.silk.md': silk('trust.q', ['test/a.test.mjs', 'test/b.test.mjs']),
  });
  const c = changedFiles(r.dir, 'HEAD~1');
  assert.deepEqual([c.files, c.pinOnly], [['docs/silk/trust.p.silk.md', 'docs/silk/trust.q.silk.md'], ['docs/silk/trust.p.silk.md']]);
});

// [2026-12-19 10:19 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7a — tổng hợp từ sổ: lượt nào được tính, sót là sót kể cả khi chạy lại xanh, không tệp đỏ ⇒ UNKNOWN
const imp = (name, from, body = '') => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { v } from '${from}';\ntest('${name}', () => { ${body} });\n`;
const SRC = { 'src/a.mjs': 'export const v = 1;\n', 'src/b.mjs': 'export const v = 1;\n', 'test/a.test.mjs': imp('a', '../src/a.mjs', 'assert.equal(v, 1);'), 'test/b.test.mjs': imp('b', '../src/b.mjs', "assert.equal(process.env.ATM7_RED ?? '', '');") };
const shadowArgs = ['--shadow-since', 'HEAD~1', '--impact'];
const reportOf = (r) => JSON.parse(cli(r, ['shadow', '--json']).out);

test('ATM-7a lượt xanh được tính nhưng tỉ lệ sót là UNKNOWN; lệnh ghi lại có --impact', () => {
  const r = repo(SRC, { 'src/a.mjs': 'export const v = 1; // đổi\n' });
  const x = cli(r, ['run', ...shadowArgs]);
  assert.equal(x.code, 0, x.out);
  const s = reportOf(r);
  assert.deepEqual([s.counted, s.changes, s.failing, s.missed, s.missed_rate, s.proposed_share], [1, 1, 0, 0, null, 0.5]);
  assert.equal(s.runs[0].use, 'counted');
  assert.match(cli(r, ['shadow']).out, /missed rate UNKNOWN/);
  const m = JSON.parse(readFileSync(path.join(r.root, 'runs', x.id, 'manifest.json'), 'utf8'));
  assert.ok(m.recipe.command.includes('--impact'));
});

test('ATM-7a hồi quy trong vùng ⇒ bắt được; tệp đỏ ngoài vùng ⇒ sót, chạy lại xanh vẫn đếm là sót', () => {
  const r = repo(SRC, { 'src/a.mjs': 'export const v = 2;\n' });
  assert.equal(cli(r, ['run', ...shadowArgs]).code, 1);
  assert.deepEqual([reportOf(r).failing, reportOf(r).missed, reportOf(r).missed_rate], [1, 0, 0]);
  process.env.ATM7_RED = '1';
  const red = cli(r, ['run', ...shadowArgs]);
  delete process.env.ATM7_RED;
  let s = reportOf(r);
  assert.deepEqual([s.failing, s.missed, s.missed_passed_on_retry], [3, 1, 0]);
  assert.deepEqual(s.runs.find((x) => x.run_id === red.id).missed, [{ file: 'test/b.test.mjs', retry: null }]);
  const retry = cli(r, ['run', ...shadowArgs, '--batch', '2', '--retry-of', red.id]);
  assert.ok(retry.id, retry.out);
  s = reportOf(r);
  assert.deepEqual([s.runs.length, s.missed, s.missed_passed_on_retry], [2, 1, 1], 'lượt chạy lại không phải một lượt đo');
});

test('ATM-7a không tính: không --impact, đổi tệp toàn cục, không tự tin, mất bằng chứng', () => {
  const r = repo(SRC, { 'src/a.mjs': 'export const v = 1; // đổi\n' });
  cli(r, ['run', '--shadow-since', 'HEAD~1']);
  const lost = cli(r, ['run', ...shadowArgs]);
  rmSync(path.join(r.root, 'runs', lost.id, 'artifacts', 'plan.json'));
  const edited = path.join(r.root, 'runs', cli(r, ['run', ...shadowArgs]).id, 'artifacts', 'aggregate.json');
  writeFileSync(edited, `${readFileSync(edited, 'utf8')} `);
  const s = reportOf(r);
  assert.deepEqual([s.runs.map((x) => x.use), s.counted, s.unreadable], [['no_impact', 'bad_evidence'], 0, 1], 'lượt mất kế hoạch được đếm, không biến mất');
  const g = repo(SRC, { 'package.json': '{"name":"x"}' });
  cli(g, ['run', ...shadowArgs]);
  assert.deepEqual(reportOf(g).runs.map((x) => x.use), ['fallback_full']);
  const u = repo(SRC, { 'src/la.mjs': 'export const z = 1;\n' });
  cli(u, ['run', ...shadowArgs]);
  assert.deepEqual([reportOf(u).runs.map((x) => x.use), reportOf(u).proposed_share], [['not_confident'], null]);
});

// [2026-12-19 11:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c — chạy chọn: không bao giờ PASS, nghi ngờ thì chạy đủ, mỗi lượt chọn cần lượt đủ đối chứng
const selectArgs = [...shadowArgs, '--select'];
const aggOf = (r, id) => JSON.parse(readFileSync(path.join(r.root, 'runs', id, 'artifacts', 'aggregate.json'), 'utf8'));
const DYN = { 'test/dyn.test.mjs': "await import(process.env.X ?? './none.mjs').catch(() => {});\n" + ok('dyn') };

test('ATM-7c chọn: chỉ chạy tệp đề xuất + broad; xanh ⇒ UNKNOWN, thoát 3, --require-full từ chối', () => {
  const r = repo({ ...SRC, ...DYN }, { 'src/a.mjs': 'export const v = 1; // đổi\n' });
  const x = cli(r, ['run', ...selectArgs]);
  assert.equal(x.code, 3, x.out);
  assert.match(x.out, /UNKNOWN \(not a full PASS\) · files 2\/2/);
  const a = aggOf(r, x.id);
  assert.deepEqual(a.batches.flatMap((b) => b.files.map((f) => f.file)).sort(), ['test/a.test.mjs', 'test/dyn.test.mjs']);
  assert.deepEqual([a.full, a.problems.map((p) => p.code)], [false, ['FILES_DEFERRED']]);
  assert.equal(cli(r, ['inspect', '--run-id', x.id]).code, 1);
  assert.equal(cli(r, ['inspect', '--run-id', x.id, '--require-full']).code, 1);
  assert.deepEqual(reportOf(r).runs, [], 'lượt chọn không phải lượt đo bóng');
});

test('ATM-7c tệp được chọn đỏ ⇒ FAIL, thoát 1; đổi toàn cục hoặc không tự tin ⇒ chạy đủ', () => {
  const red = repo(SRC, { 'src/a.mjs': 'export const v = 2;\n' });
  assert.equal(cli(red, ['run', ...selectArgs]).code, 1);
  for (const change of [{ 'package.json': '{"name":"x"}' }, { 'src/la.mjs': 'export const z = 1;\n' }]) {
    const r = repo(SRC, change);
    const x = cli(r, ['run', ...selectArgs]);
    assert.equal(x.code, 0, x.out);
    assert.match(x.out, /select: full scope[\s\S]*PASS \(full\) · files 2\/2/);
  }
});

test('ATM-7c ghép đối chứng: chưa có lượt đủ ⇒ chưa kiểm; lượt đủ đỏ ở tệp hoãn ⇒ sót', () => {
  const r = repo(SRC, { 'src/a.mjs': 'export const v = 1; // đổi\n' });
  const x = cli(r, ['run', ...selectArgs]);
  assert.deepEqual(reportOf(r).selects.map((s) => [s.ran, s.deferred, s.control, s.missed]), [[1, 1, null, []]]);
  process.env.ATM7_RED = '1';
  const full = cli(r, ['run']);
  delete process.env.ATM7_RED;
  assert.deepEqual(reportOf(r).selects.map((s) => [s.run_id, s.control, s.missed]), [[x.id, full.id, ['test/b.test.mjs']]]);
  assert.match(cli(r, ['shadow']).out, /checked by .*: missed 1 \(test\/b\.test\.mjs\)/);
});

test('ATM-7c --select thiếu --impact hoặc trộn với dùng lại / chạy lại mẻ ⇒ từ chối', () => {
  const r = repo(SRC, { 'src/a.mjs': 'export const v = 1; // đổi\n' });
  assert.match(cli(r, ['run', '--select']).out, /--select needs --shadow-since REF --impact/);
  assert.match(cli(r, ['run', '--select', '--shadow-since', 'HEAD~1']).out, /--select needs/);
  assert.match(cli(r, ['run', ...selectArgs, '--reuse']).out, /--select cannot be combined/);
});
