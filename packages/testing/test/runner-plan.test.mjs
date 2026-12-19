// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-13 02:25 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-AT-01/05/07/09 — kế hoạch, chốt an toàn CSDL, trần worker và phán kết quả (hàm thuần + ca âm / đột biến)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadConfig } from '../dist/runner/config.js';
import { buildPlan, makeBatches, selectBatches } from '../dist/runner/plan.js';
import { adminUrl, batchDbName, batchToken, ownedBy } from '../dist/runner/isolate.js';
import { judgeRun } from '../dist/runner/aggregate.js';
import { parseNodeCrash, parseVitestFiles } from '../dist/runner/report.js';
import { childEnv } from '../dist/runner/batch.js';
import { decideWorkers } from '../dist/runner/run.js';

const TMP = mkdtempSync(path.join(tmpdir(), 'atr-plan-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
function app(files, config = {}) {
  const dir = path.join(TMP, `app-${++seq}`);
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
  const cfg = path.join(dir, 'bizcity.test.json');
  writeFileSync(cfg, JSON.stringify({ repo: 'fixture-app', runner: 'vitest', ...config }));
  return { dir, config: loadConfig(cfg), cfg };
}
const FILES = { 'test/a.test.ts': '1', 'test/b.test.ts': '2', 'test/sub/c.test.ts': '3', 'test/site-x.test.ts': '4', 'test/helpers.ts': 'no' };

test('plan: mỗi tệp đúng một lần, mẻ độc quyền đứng cuối, kế hoạch tất định', () => {
  const a = app(FILES, { batchSize: 2, serial: ['test/site-'] });
  const plan = buildPlan(a.dir, a.config);
  assert.deepEqual(plan.files, ['test/a.test.ts', 'test/b.test.ts', 'test/site-x.test.ts', 'test/sub/c.test.ts']);
  assert.deepEqual(plan.batches.flatMap((b) => b.files).sort(), plan.files);
  assert.deepEqual(plan.batches.map((b) => [b.files.length, b.exclusive]), [[2, false], [1, false], [1, true]]);
  assert.equal(buildPlan(a.dir, a.config).plan_digest, plan.plan_digest);
  writeFileSync(path.join(a.dir, 'test/a.test.ts'), 'đổi');
  assert.notEqual(buildPlan(a.dir, a.config).test_digest, plan.test_digest, 'đổi nội dung test phải đổi băm');
});

test('plan: từ chối roots chồng nhau, tên tệp lạ, exclude cũ, đường ra ngoài app; exclude phải có lý do và được ghi', () => {
  const overlap = app(FILES, { roots: ['test', 'test/sub'] });
  assert.throws(() => buildPlan(overlap.dir, overlap.config), /twice/);
  const odd = app({ 'test/a b.test.ts': '1' });
  assert.throws(() => buildPlan(odd.dir, odd.config), /unsupported characters/);
  const stale = app(FILES, { exclude: [{ file: 'test/gone.test.ts', reason: 'x' }] });
  assert.throws(() => buildPlan(stale.dir, stale.config), /does not exist/);
  assert.throws(() => app(FILES, { roots: ['../x'] }), /inside the app/);
  assert.throws(() => app(FILES, { exclude: [{ file: 'test/a.test.ts' }] }), /reason/);
  const ok = app(FILES, { exclude: [{ file: 'test/a.test.ts', reason: 'cần máy in' }] });
  const plan = buildPlan(ok.dir, ok.config);
  assert.equal(plan.files.includes('test/a.test.ts'), false);
  assert.deepEqual(plan.excluded, [{ file: 'test/a.test.ts', reason: 'cần máy in' }]);
});

test('plan: mẻ không vượt giới hạn dòng lệnh; chạy lại một mẻ luôn là một phần', () => {
  const many = Array.from({ length: 400 }, (_, i) => `test/mot-ten-tep-kha-dai-de-vuot-gioi-han-dong-lenh-${i}.test.ts`);
  const batches = makeBatches(many, { batchSize: 200, serial: [] });
  assert.ok(batches.every((b) => b.files.join(' ').length < 6500));
  assert.equal(batches.flatMap((b) => b.files).length, 400);
  const a = app(FILES, { batchSize: 1 });
  const part = selectBatches(buildPlan(a.dir, a.config), [2], a.dir);
  assert.equal(part.scope, 'partial');
  assert.throws(() => selectBatches(buildPlan(a.dir, a.config), [99], a.dir), /no batch/);
});

test('cách ly: chỉ TEST_DATABASE_URL, chỉ máy cục bộ hoặc host đã khai; không nhận host giấu trong query', () => {
  assert.throws(() => adminUrl({ DATABASE_URL: 'postgres://u:p@localhost/prod' }, []), /TEST_DATABASE_URL is not set/);
  assert.throws(() => adminUrl({ TEST_DATABASE_URL: 'postgres://u:p@db.example.com/postgres' }, []), /not local/);
  assert.throws(() => adminUrl({ TEST_DATABASE_URL: 'postgres://u:p@localhost/postgres?host=db.example.com' }, []), /query string/);
  assert.throws(() => adminUrl({ TEST_DATABASE_URL: 'mysql://u:p@localhost/x' }, []), /postgres URL/);
  assert.ok(adminUrl({ TEST_DATABASE_URL: 'postgres://u:p@db.ci/postgres' }, ['db.ci']));
});

test('cách ly: tên CSDL chứa "test", ngắn; chỉ nhận là của mình khi mang đúng dấu lượt + mẻ', () => {
  const token = batchToken('20261213T000000000Z-0123456789abcdef', 1);
  assert.equal(batchDbName('app_test', token), `app_test_${token}`);
  assert.throws(() => batchDbName('app', token), /contain "test"/);
  assert.throws(() => batchDbName('a_very_long_prefix_for_a_test_database_x', token), /at most/);
  for (const mine of [`app_test_${token}`, `app_test_${token}_ctl`, `my_items_${token}`]) assert.equal(ownedBy(mine, token), true, mine);
  for (const other of [`app_test_${token}1`, `app_test_x${token}`, 'ketoan', 'app_test']) assert.equal(ownedBy(other, token), false, other);
});

test('env tiến trình con: bỏ DATABASE_URL của máy, không đổi env gốc', () => {
  const env = { DATABASE_URL: 'postgres://prod', KEEP: '1' };
  const config = { env: {}, database: { env: 'DATABASE_URL' } };
  assert.equal(childEnv({ config, env }, 'rabc', null).DATABASE_URL, undefined);
  assert.equal(childEnv({ config, env }, 'rabc', 'postgres://x/app_test_rabc').DATABASE_URL, 'postgres://x/app_test_rabc');
  assert.equal(env.DATABASE_URL, 'postgres://prod');
});

test('trần worker: hạ theo CPU / RAM / kết nối và nói lý do', () => {
  const base = { cpus: 16, freeMb: 32_000, mbPerWorker: 1024, connections: 200, perWorker: 20 };
  assert.deepEqual(decideWorkers(4, base), { workers: 4 });
  assert.match(decideWorkers(64, base).reason, /hard cap/);
  assert.match(decideWorkers(4, { ...base, freeMb: 2048 }).reason, /free memory/);
  assert.match(decideWorkers(4, { ...base, connections: 30 }).reason, /connections/);
  assert.equal(decideWorkers(Number('abc'), base).workers, 1);
  assert.equal(decideWorkers(4, { ...base, freeMb: 0 }).workers, 1);
});

const SOURCE = { commit: 'a'.repeat(40), dirty: false, lock_digest: null };
const PLAN = { scope: 'full', files: ['t/a', 't/b'], batches: [{ id: 1, files: ['t/a'] }, { id: 2, files: ['t/b'] }], source: SOURCE, test_digest: 'd' };
const file = (f, extra = {}) => ({ file: f, failed: false, passed: 1, failures: 0, skipped: 0, todo: 0, notRun: 0, ...extra });
const batch = (n, extra = {}) => ({ batch: n, run_id: `run-${n}`, status: 'PASS', source: SOURCE, files: [file(n === 1 ? 't/a' : 't/b')], duration_ms: 1, ...extra });
const FACTS = { timedOut: false, aborted: false, sourceAfter: SOURCE, testDigestAfter: 'd' };
const judge = ({ plan = PLAN, results = [batch(1), batch(2)], facts = FACTS, allow = [] } = {}) => judgeRun(plan, results, facts, allow);

test('phán: đủ, sạch, đạt ⇒ Full PASS; cây bẩn hoặc kế hoạch một phần ⇒ PASS nhưng không full', () => {
  assert.deepEqual([judge().status, judge().full], ['PASS', true]);
  assert.equal(judge({ plan: { ...PLAN, scope: 'partial' } }).full, false);
  const dirty = { ...SOURCE, dirty: true };
  assert.equal(judge({ plan: { ...PLAN, source: dirty } }).full, false);
});

test('phán: mọi đột biến đều không được là PASS', () => {
  const cases = {
    BATCH_MISSING: { results: [batch(1)] },
    BATCH_DUPLICATE: { results: [batch(1), batch(2), batch(2)] },
    FILE_MISSING: { results: [batch(1), batch(2, { files: [] })] },
    FILE_UNEXPECTED: { results: [batch(1), batch(2, { files: [file('t/b'), file('t/la')] })] },
    FILE_DUPLICATE: { results: [batch(1, { files: [file('t/a'), file('t/a')] }), batch(2)] },
    FILE_FAILED: { results: [batch(1), batch(2, { files: [file('t/b', { failed: true, failures: 1 })] })] },
    FILE_CRASHED: { results: [batch(1), batch(2, { files: [file('t/b', { failed: true, failures: 1, crash: 'SIGSEGV' })] })] },
    FILE_EMPTY: { results: [batch(1), batch(2, { files: [file('t/b', { passed: 0 })] })] },
    FILE_NOT_RUN: { results: [batch(1), batch(2, { files: [file('t/b', { notRun: 1 })] })], allow: [{ file: 't/b', max: 9, reason: 'skip được khai không che được ca chưa chạy' }] },
    SKIP_NOT_ALLOWED: { results: [batch(1), batch(2, { files: [file('t/b', { skipped: 1 })] })] },
    REPORT_MISSING: { results: [batch(1), batch(2, { files: null })] },
    BATCH_TIMEOUT: { results: [batch(1), batch(2, { status: 'TIMEOUT' })] },
    BATCH_FAILED: { results: [batch(1), batch(2, { status: 'FAIL' })] },
    SOURCE_MISMATCH: { results: [batch(1), batch(2, { source: { ...SOURCE, commit: 'b'.repeat(40) } })] },
    EVIDENCE_ERROR: { results: [batch(1), batch(2, { run_id: null })] },
    CLEANUP_FAILED: { results: [batch(1), batch(2, { cleanupError: 'còn CSDL' })] },
    SOURCE_CHANGED: { facts: { ...FACTS, testDigestAfter: 'khác' } },
    RUN_ABORTED: { facts: { ...FACTS, aborted: true } },
    RUN_TIMEOUT: { facts: { ...FACTS, timedOut: true } },
  };
  for (const [code, change] of Object.entries(cases)) {
    const v = judge(change);
    assert.ok(v.problems.some((p) => p.code === code), `${code} phải được nêu`);
    assert.notEqual(v.status, 'PASS', code);
    assert.equal(v.full, false, code);
  }
});

test('phán: skip được khai thì chấp nhận và vẫn đếm riêng, không tính là đạt', () => {
  const v = judge({ results: [batch(1), batch(2, { files: [file('t/b', { skipped: 2 })] })], allow: [{ file: 't/b', max: 2, reason: 'cần thiết bị thật' }] });
  assert.equal(v.status, 'PASS');
  assert.deepEqual([v.counts.passed, v.counts.skipped, v.counts.total], [2, 2, 4]);
});

// [2026-12-20 12:14 AM Johnny Chu - Chu Hoàng Anh] L-160 — sập native khác ca trượt: mã thoát của TIẾN TRÌNH, không phải chữ trong lỗi của một ca
test('TAP của node:test: chỉ mã thoát / tín hiệu sập của tiến trình tệp mới là sập native', () => {
  const tap = (exit, signal, pad = '  ') => `TAP version 13\nnot ok 1 - a.test.mjs\n${pad}---\n${pad}failureType: 'testCodeFailure'\n${pad}exitCode: ${exit}\n${pad}signal: ${signal}\n${pad}...\n1..1\n`;
  assert.equal(parseNodeCrash(tap(3221226505, '~')), 'exit 3221226505 (0xC0000409)');
  assert.equal(parseNodeCrash(tap(3221226505, '~').replaceAll('\n', '\r\n')), 'exit 3221226505 (0xC0000409)');
  assert.equal(parseNodeCrash(tap('~', "'SIGSEGV'")), 'SIGSEGV');
  assert.equal(parseNodeCrash(tap(134, '~')), 'exit 134 (0x86)');
  for (const t of [tap(1, '~'), tap(3221225786, '~'), tap('~', "'SIGTERM'"), tap(3221226505, '~', '      '), '', 'TAP version 13\nok 1 - a\n']) assert.equal(parseNodeCrash(t), null, t);
});

test('báo cáo Vitest: đọc từng tệp; hỏng / cụt ⇒ null', () => {
  const dir = path.resolve(TMP);
  const text = JSON.stringify({ testResults: [{ name: path.join(dir, 'test', 'a.test.ts'), status: 'failed', assertionResults: [{ status: 'passed' }, { status: 'failed' }, { status: 'skipped' }, { status: 'todo' }] }] });
  assert.deepEqual(parseVitestFiles(text, dir), [{ file: 'test/a.test.ts', failed: true, passed: 1, failures: 1, skipped: 1, todo: 1, notRun: 0 }]);
  assert.equal(parseVitestFiles(text.slice(0, -5), dir), null);
  assert.equal(parseVitestFiles('{"testResults":[{}]}', dir), null);
});
