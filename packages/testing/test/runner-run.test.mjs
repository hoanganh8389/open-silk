// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-13 02:26 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-AT-02/07/08/10 — chạy THẬT qua CLI bizcity-test trên repo git mẫu: tiến trình thật, sổ bằng chứng thật
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRuns, verifyRun } from '../dist/evidence/index.js';

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'bizcity-test.mjs');
const TMP = mkdtempSync(path.join(tmpdir(), 'atr-run-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
const ok = (name) => `import { test } from 'node:test';\ntest('${name}', () => {});\n`;

function repo(files, config = {}) {
  const dir = path.join(TMP, `repo-${++seq}`);
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
  writeFileSync(path.join(dir, 'bizcity.test.json'), JSON.stringify({ repo: 'fixture-app', runner: 'node-test', suffix: ['.test.mjs'], ...config }));
  writeFileSync(path.join(dir, 'package-lock.json'), '{}');
  for (const args of [['init', '-q'], ['add', '.'], ['-c', 'user.name=t', '-c', 'user.email=t@test.invalid', 'commit', '-qm', 'x']]) assert.equal(spawnSync('git', ['-C', dir, ...args]).status, 0);
  return { dir, root: path.join(TMP, `evidence-${seq}`) };
}

function cli(r, args, env = {}) {
  const child = { ...process.env, ...env };
  delete child.NODE_TEST_CONTEXT;
  const p = spawnSync(process.execPath, [BIN, ...args, '--config', path.join(r.dir, 'bizcity.test.json'), '--root', r.root], { env: child, encoding: 'utf8', timeout: 150_000 });
  return { code: p.status, out: p.stdout + p.stderr, id: /run_id (\S+)/.exec(p.stdout)?.[1] };
}
const manifest = (r, id) => JSON.parse(readFileSync(path.join(r.root, 'runs', id, 'manifest.json'), 'utf8'));
const artifact = (r, id, name) => JSON.parse(readFileSync(path.join(r.root, 'runs', id, 'artifacts', name), 'utf8'));
const FILES = { 'test/a.test.mjs': ok('a'), 'test/b.test.mjs': ok('b'), 'test/c.test.mjs': ok('c'), 'test/d.test.mjs': ok('d') };

test('1 worker và 4 worker: cùng phạm vi, cùng kết quả; lượt cha Full PASS, mỗi lượt con trỏ về cha', () => {
  const r = repo(FILES);
  const one = cli(r, ['run', '--workers', '1']);
  const four = cli(r, ['run', '--workers', '4']);
  assert.equal(one.code, 0, one.out);
  assert.equal(four.code, 0, four.out);
  assert.match(four.out, /PASS \(full\) · files 4\/4 · 4 passed/);
  // ATR-AT-02: lệnh native trên cùng cây cho cùng số ca
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const native = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', 'test/*.test.mjs'], { cwd: r.dir, env, encoding: 'utf8' });
  assert.equal(native.status, 0, native.stdout + native.stderr);
  assert.match(native.stdout, /# tests 4\b/);
  // ATR-AT-11: bằng chứng không chứa đường dẫn máy của app hay thư mục nhà
  for (const name of ['plan.json', 'aggregate.json']) assert.equal(readFileSync(path.join(r.root, 'runs', four.id, 'artifacts', name), 'utf8').includes(path.basename(TMP)), false, name);
  const [a, b] = [manifest(r, one.id), manifest(r, four.id)];
  assert.deepEqual(a.counts, b.counts);
  assert.equal(artifact(r, one.id, 'plan.json').plan_digest, artifact(r, four.id, 'plan.json').plan_digest);
  assert.ok(b.source.lock_digest, 'repo npm cũng có lock_digest');
  const children = listRuns(r.root).filter((x) => x.manifest?.relations?.parent_run_id === four.id);
  assert.equal(children.length, 4);
  assert.ok(children.every((c) => c.manifest.scope.mode === 'partial' && c.status === 'PASS'));
  for (const id of [four.id, ...children.map((c) => c.run_id)]) assert.equal(verifyRun(r.root, id).ok, true, id);
  assert.equal(cli(r, ['inspect', '--run-id', four.id, '--require-full']).code, 0);
  // sửa một lượt con sau khi cha đã chốt ⇒ inspect từ chối
  const file = path.join(r.root, 'runs', children[0].run_id, 'manifest.json');
  writeFileSync(file, readFileSync(file, 'utf8').replace('"passed": 1', '"passed": 2').replace('"total": 1', '"total": 2'));
  const tampered = cli(r, ['inspect', '--run-id', four.id, '--require-full']);
  assert.equal(tampered.code, 1, tampered.out);
  assert.match(tampered.out, /MANIFEST_TAMPERED|CHILD_CHANGED/);
});

// [2026-12-20 12:14 AM Johnny Chu - Chu Hoàng Anh] L-160 — tiến trình test chết thật (process.abort) ⇒ FILE_CRASHED, vẫn FAIL, không tự chạy lại; ca trượt thường vẫn là FILE_FAILED
test('tiến trình test sập native ⇒ nêu riêng FILE_CRASHED kèm mã thoát, lượt vẫn FAIL; ca trượt không bị gọi là sập', () => {
  const r = repo({
    'test/a.test.mjs': ok('a'),
    'test/b.test.mjs': `import { test } from 'node:test';\ntest('xong', () => {});\ntest('chết', async () => { await new Promise((k) => setTimeout(k, 50)); process.abort(); });\n`,
    'test/c.test.mjs': `import { test } from 'node:test';\ntest('đỏ', () => { throw new Error('exitCode: 3221226505'); });\n`,
  });
  const run = cli(r, ['run', '--workers', '1']);
  assert.equal(run.code, 1, run.out);
  assert.equal(manifest(r, run.id).status, 'FAIL');
  const { problems, batches } = artifact(r, run.id, 'aggregate.json');
  const of = (f) => problems.filter((p) => p.file === f).map((p) => p.code);
  assert.deepEqual([of('test/a.test.mjs'), of('test/b.test.mjs'), of('test/c.test.mjs')], [[], ['FILE_CRASHED'], ['FILE_FAILED']]);
  assert.match(run.out, /FILE_CRASHED test\/b\.test\.mjs: the test process died \((exit 134|SIGABRT)/);
  assert.equal(batches.length, 3);
});

// [2026-12-20 12:14 AM Johnny Chu - Chu Hoàng Anh] L-160 — app tự khai reporter: không chen thêm reporter của bộ chạy
test('app tự khai --test-reporter ⇒ lệnh của app giữ nguyên, vẫn đọc được số ca', () => {
  const r = repo(FILES, { command: ['node', '--test', '--test-reporter=tap'] });
  const run = cli(r, ['run', '--workers', '2']);
  assert.equal(run.code, 0, run.out);
  const child = listRuns(r.root).find((x) => x.manifest?.relations?.parent_run_id === run.id);
  assert.equal(child.manifest.recipe.command.filter((a) => a.startsWith('--test-reporter')).length, 1);
});

test('một ca đỏ ⇒ FAIL; chạy lại đúng mẻ đó là lượt MỚI, một phần, không xoá lượt đỏ', () => {
  const r = repo({ ...FILES, 'test/b.test.mjs': `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('đỏ', () => assert.equal(1, 2));\n` });
  const first = cli(r, ['run', '--workers', '2']);
  assert.equal(first.code, 1, first.out);
  assert.equal(manifest(r, first.id).status, 'FAIL');
  const again = cli(r, ['run', '--batch', '1', '--retry-of', first.id]);
  assert.equal(again.code, 0, again.out);
  assert.match(again.out, /PASS \(not a full PASS\)/);
  const m = manifest(r, again.id);
  assert.deepEqual([m.scope.mode, m.relations.retry_of], ['partial', first.id]);
  assert.equal(manifest(r, first.id).status, 'FAIL', 'lượt đỏ còn nguyên');
  assert.equal(cli(r, ['inspect', '--run-id', again.id]).code, 0);
  assert.equal(cli(r, ['inspect', '--run-id', again.id, '--require-full']).code, 1, 'lượt một phần không qua cổng phát hành');
  writeFileSync(path.join(r.dir, 'test/a.test.mjs'), ok('khác'));
  assert.equal(cli(r, ['run', '--batch', '1', '--retry-of', first.id]).code, 2, 'test đã đổi thì không ghép được');
});

test('skip không khai ⇒ BLOCKED dù mã thoát 0; khai lý do thì PASS', () => {
  const files = { 'test/a.test.mjs': `import { test } from 'node:test';\ntest('chạy', () => {});\ntest('bỏ', { skip: true }, () => {});\n` };
  const r = repo(files);
  const blocked = cli(r, ['run']);
  assert.equal(blocked.code, 1, blocked.out);
  assert.equal(manifest(r, blocked.id).status, 'BLOCKED');
  const allowed = repo(files, { allowSkips: [{ file: 'test/a.test.mjs', max: 1, reason: 'cần thiết bị thật' }] });
  assert.equal(cli(allowed, ['run']).code, 0);
});

test('quá giờ cả lượt ⇒ TIMEOUT, mẻ chưa chạy được ghi là thiếu', () => {
  const slow = `import { test } from 'node:test';\ntest('treo', async () => { await new Promise((ok) => setTimeout(ok, 30_000)); });\n`;
  const r = repo({ 'test/a.test.mjs': slow, 'test/b.test.mjs': ok('b') }, { totalTimeoutMs: 1500 });
  const run = cli(r, ['run']);
  assert.equal(run.code, 1, run.out);
  const m = manifest(r, run.id);
  assert.notEqual(m.status, 'PASS');
  assert.ok(artifact(r, run.id, 'aggregate.json').problems.some((p) => p.code === 'FILE_MISSING' && p.file === 'test/b.test.mjs'));
});

test('plan không cần CSDL và không ghi sổ; app cần CSDL mà thiếu TEST_DATABASE_URL thì dừng trước khi chạy', () => {
  const r = repo(FILES, { database: { env: 'DATABASE_URL', prefix: 'fx_test' } });
  const env = { TEST_DATABASE_URL: '', DATABASE_URL: 'postgres://u:p@localhost:1/prod' };
  assert.equal(cli(r, ['plan'], env).code, 0);
  const run = cli(r, ['run'], env);
  assert.equal(run.code, 2);
  assert.match(run.out, /TEST_DATABASE_URL is not set/);
  assert.throws(() => readdirSync(path.join(r.root, 'runs')), 'không mở lượt nào');
});

test('bộ đọc Vitest qua CLI (runner giả in đúng khuôn JSON): tệp thiếu trong báo cáo ⇒ không PASS', () => {
  const fake = `import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === 'list') {
  const found = ['test/a.test.ts', 'test/b.test.ts', ...(process.env.OUTSIDE ? ['other/x.test.ts'] : [])];
  console.log(JSON.stringify(found.map((f) => ({ file: process.cwd() + '/' + f }))));
  process.exit(0);
}
const out = args.find((a) => a.startsWith('--outputFile.json=')).slice(18);
const files = args.filter((a) => a.endsWith('.test.ts')).filter((f) => !(process.env.DROP && f.includes('b.test')));
writeFileSync(out, JSON.stringify({ testResults: files.map((f) => ({ name: process.cwd() + '/' + f, status: 'passed', assertionResults: [{ status: 'passed' }] })) }));
`;
  const files = { 'test/a.test.ts': '', 'test/b.test.ts': '', 'fake.mjs': fake };
  const base = { runner: 'vitest', suffix: ['.test.ts'], command: ['node', 'fake.mjs'] };
  const good = repo(files, base);
  const run = cli(good, ['run']);
  assert.equal(run.code, 0, run.out);
  const bad = cli(repo(files, { ...base, env: { DROP: '1' } }), ['run']);
  assert.equal(bad.code, 1, bad.out);
  assert.match(bad.out, /FILE_MISSING test\/b\.test\.ts/);
  const outside = cli(repo(files, { ...base, env: { OUTSIDE: '1' } }), ['plan']);
  assert.equal(outside.code, 2, outside.out);
  assert.match(outside.out, /roots miss: other\/x\.test\.ts/);
});

test('fail-fast dừng nhận mẻ mới; mẻ chưa chạy là thiếu, không phải đạt', () => {
  const red = `import { test } from 'node:test';\ntest('đỏ', () => { throw new Error('x'); });\n`;
  const r = repo({ 'test/a.test.mjs': red, 'test/b.test.mjs': ok('b'), 'test/c.test.mjs': ok('c') });
  const run = cli(r, ['run', '--fail-fast']);
  assert.equal(run.code, 1, run.out);
  assert.match(run.out, /FAIL \(not a full PASS\) · files 1\/3/);
  assert.equal(artifact(r, run.id, 'aggregate.json').problems.filter((p) => p.code === 'BATCH_MISSING').length, 2);
});

test('hơn 500 tệp: danh sách đủ nằm trong artifact, manifest vẫn hợp lệ, Full PASS', () => {
  const files = Object.fromEntries(Array.from({ length: 540 }, (_, i) => [`test/t${String(i).padStart(3, '0')}.test.ts`, '']));
  files['fake.mjs'] = `import { readdirSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === 'list') { console.log(JSON.stringify(readdirSync('test').map((f) => ({ file: process.cwd() + '/test/' + f })))); process.exit(0); }
const out = args.find((a) => a.startsWith('--outputFile.json=')).slice(18);
writeFileSync(out, JSON.stringify({ testResults: args.filter((a) => a.endsWith('.test.ts')).map((f) => ({ name: process.cwd() + '/' + f, status: 'passed', assertionResults: [{ status: 'passed' }] })) }));
`;
  const r = repo(files, { runner: 'vitest', suffix: ['.test.ts'], command: ['node', 'fake.mjs'] });
  const run = cli(r, ['run', '--workers', '4']);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /PASS \(full\) · files 540\/540 · 540 passed/);
  assert.equal(artifact(r, run.id, 'plan.json').files.length, 540);
  assert.equal(cli(r, ['inspect', '--run-id', run.id, '--require-full']).code, 0);
  const checker = process.env.BIZCITY_PLATFORM_DIR && path.join(process.env.BIZCITY_PLATFORM_DIR, 'tools', 'verification-run-check.mjs');
  if (checker) assert.equal(spawnSync(process.execPath, [checker, '--file', path.join(r.root, 'runs', run.id, 'manifest.json')]).status, 0, 'manifest qua bộ kiểm chuẩn của platform');
});

// [2026-12-13 07:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-AT-07 — ca chưa chạy (worker Vitest chết), cây tiến trình khi quá giờ, ngắt bằng tín hiệu
// khuôn đúng như Vitest 2.1.5 ghi khi một worker bị giết: success true, tệp "passed", ca "pending" (kể cả ca đã chạy xong)
test('worker chết giữa chừng: tệp "passed" mà ca "pending" ⇒ không PASS, kể cả khi mã thoát 0 và có allowSkips', () => {
  const fake = `import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === 'list') { console.log(JSON.stringify([{ file: process.cwd() + '/test/a.test.ts' }])); process.exit(0); }
const out = args.find((a) => a.startsWith('--outputFile.json=')).slice(18);
writeFileSync(out, JSON.stringify({ success: true, testResults: [{ name: process.cwd() + '/test/a.test.ts', status: 'passed', assertionResults: [{ status: 'pending' }, { status: 'skipped' }, { status: 'pending' }] }] }));
`;
  const r = repo({ 'test/a.test.ts': '', 'fake.mjs': fake }, { runner: 'vitest', suffix: ['.test.ts'], command: ['node', 'fake.mjs'], allowSkips: [{ file: 'test/a.test.ts', max: 9, reason: 'khai rộng tay' }] });
  const run = cli(r, ['run']);
  assert.equal(run.code, 1, run.out);
  assert.match(run.out, /FILE_NOT_RUN test\/a\.test\.ts: 2 case\(s\) never ran/);
  assert.notEqual(manifest(r, run.id).status, 'PASS');
  assert.equal(manifest(r, run.id).counts.cancelled, 2);
});

// tệp test treo, trước đó đẻ một tiến trình cháu ghi pid ra tệp
const hang = (pidFile) => `import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
test('treo', async () => {
  const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  writeFileSync(${JSON.stringify(pidFile)}, String(c.pid));
  await new Promise((ok) => setTimeout(ok, 120_000));
});
`;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const gone = async (pid) => { for (let i = 0; i < 100 && alive(pid); i += 1) await new Promise((ok) => setTimeout(ok, 100)); return !alive(pid); };

test('quá giờ một mẻ ⇒ TIMEOUT và không còn tiến trình cháu nào sống', async () => {
  const pidFile = path.join(TMP, 'grandchild-timeout.pid');
  const r = repo({ 'test/a.test.mjs': hang(pidFile) }, { timeoutMs: 8000 });
  const run = cli(r, ['run']);
  assert.equal(run.code, 1, run.out);
  assert.equal(manifest(r, run.id).status, 'TIMEOUT');
  assert.equal(await gone(Number(readFileSync(pidFile, 'utf8'))), true, 'tiến trình cháu còn sống sau khi mẻ quá giờ');
});

test('ngắt bằng SIGINT ⇒ lượt ABORTED, có manifest, không còn tiến trình cháu', { skip: process.platform === 'win32' && 'Windows không gửi được SIGINT cho tiến trình con' }, async () => {
  const pidFile = path.join(TMP, 'grandchild-signal.pid');
  const r = repo({ 'test/a.test.mjs': hang(pidFile) });
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, [BIN, 'run', '--config', path.join(r.dir, 'bizcity.test.json'), '--root', r.root], { env });
  let out = '';
  child.stdout.on('data', (b) => { out += b; });
  const closed = new Promise((ok) => child.on('close', ok));
  for (let i = 0; i < 300 && !existsSync(pidFile); i += 1) await new Promise((ok) => setTimeout(ok, 100));
  child.kill('SIGINT');
  assert.equal(await closed, 1, out);
  assert.equal(manifest(r, /run_id (\S+)/.exec(out)[1]).status, 'ABORTED');
  assert.equal(await gone(Number(readFileSync(pidFile, 'utf8'))), true, 'tiến trình cháu còn sống sau khi ngắt');
});
