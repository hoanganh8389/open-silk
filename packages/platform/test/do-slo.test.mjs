// [2026-12-05 05:11 PM Johnny Chu - Chu Hoàng Anh] DX-SLO — tools/do-slo-dx.mjs: thống kê không số giả (nearest-rank, p95 chỉ khi đủ mẫu), lần hỏng nằm trong mẫu số, lần sập native Windows là `invalid`,
//   trạng thái `unknown` dưới 10 lần hợp lệ / không có danh mục, bước chạy dừng ở bước hỏng, hồ sơ phải khớp hệ điều hành; số đo xuất ra qua được bộ kiểm của bizcity-platform (nếu có). Không cần CSDL, không cài / build thật.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TOOL = path.join(ROOT, 'tools', 'do-slo-dx.mjs');
const T = await import(pathToFileURL(TOOL).href);

const run = (outcome, totalMs, o = {}) => ({ outcome, totalMs, stepsMs: { clone: 1000, install: 2000, build: 3000, create: 500, start: 3500, smoke: 100 }, ...o });
const catalog = { metric_schema_version: '0.1.0', metrics: [
  { id: 'ZF03', comparison: '<=', targets: { D30: 5 } }, { id: 'ZF04', comparison: '>=', targets: { D30: 85 } }] };

test('percentile: nearest-rank, no interpolation between measurements', () => {
  assert.equal(T.percentile([], 50), null);
  assert.equal(T.percentile([7], 95), 7);
  assert.equal(T.percentile([3, 1, 2], 50), 2);
  assert.equal(T.percentile([4, 1, 3, 2], 50), 2, 'even n: the lower middle, a value that was measured');
  assert.equal(T.percentile(Array.from({ length: 20 }, (_, i) => i + 1), 95), 19);
});

test('summarize: failed runs stay in the denominator, invalid runs are excluded with their reason, p95 only from 20 runs', () => {
  const ok10 = Array.from({ length: 10 }, (_, i) => run('ok', 10000 + i * 1000));
  const s = T.summarizeRuns([...ok10, run('failed', 4000, { failedStep: 'build' }), run('failed', 1000, { failedStep: 'install' }), run('invalid', 9, { invalidReason: 'Windows native crash' })]);
  assert.deepEqual([s.runs, s.valid, s.ok, s.failed, s.invalid], [13, 12, 10, 2, 1]);
  assert.deepEqual(s.successRate, { numerator: 10, denominator: 12, percent: 83.3 });
  assert.deepEqual(s.failedAt, { build: 1, install: 1 });
  assert.equal(s.totalMs.median, 14000);
  assert.equal(s.totalMs.p95, null, 'p95 not published below 20 runs');
  assert.deepEqual(s.invalidReasons, ['Windows native crash']);
  const big = T.summarizeRuns(Array.from({ length: 20 }, (_, i) => run('ok', (i + 1) * 1000)));
  assert.equal(big.totalMs.p95, 19000);
  assert.equal(T.summarizeRuns([run('invalid', 1, { invalidReason: 'x' })]).successRate, null, 'no valid run ⇒ no rate (never 100 % from a zero denominator)');
});

test('actuals: unknown below 10 valid runs or without a catalog; pass / miss against the D30 target otherwise', () => {
  const meta = { profile: 'windows-dev', cache: 'warm', node: 'v24.15.0', ref: 'abcdef0123' };
  const few = T.actualsFor(T.summarizeRuns(Array.from({ length: 5 }, () => run('ok', 60000))), { ...meta, catalog });
  assert.ok(few.every((a) => a.status === 'unknown' && /reach 10/.test(a.next_action)));
  const noCat = T.actualsFor(T.summarizeRuns(Array.from({ length: 12 }, () => run('ok', 60000))), meta);
  assert.ok(noCat.every((a) => a.status === 'unknown'), 'no catalog ⇒ unknown');
  const good = Object.fromEntries(T.actualsFor(T.summarizeRuns(Array.from({ length: 12 }, () => run('ok', 60000))), { ...meta, catalog }).map((a) => [a.metric_id, a]));
  assert.deepEqual([good.ZF03.value, good.ZF03.unit, good.ZF03.status], [1, 'minutes', 'pass']);
  assert.deepEqual([good.ZF04.value, good.ZF04.numerator, good.ZF04.denominator, good.ZF04.status], [100, 12, 12, 'pass']);
  const slow = Object.fromEntries(T.actualsFor(T.summarizeRuns([...Array.from({ length: 10 }, () => run('ok', 400000)), run('failed', 1, { failedStep: 'start' }), run('failed', 1, { failedStep: 'start' })]), { ...meta, catalog }).map((a) => [a.metric_id, a]));
  assert.deepEqual([slow.ZF03.value, slow.ZF03.status], [6.7, 'miss'], '6.7 min > 5 min target');
  assert.deepEqual([slow.ZF04.value, slow.ZF04.status], [83.3, 'miss'], '10 of 12 < 85 %');
  const nine = T.actualsFor(T.summarizeRuns(Array.from({ length: 9 }, () => run('ok', 400000))), { ...meta, catalog });
  assert.equal(nine.find((a) => a.metric_id === 'ZF03').status, 'unknown', 'ZF03 is a median of successful runs: 9 are not enough');
  assert.match(slow.ZF04.note, /failed at \{"start":2\}/);
  assert.match(good.ZF03.scope, /windows-dev · warm cache · Node v24\.15\.0 · abcdef0/);
});

test('runSteps: times each step, stops at the failed step, native Windows crash ⇒ invalid with reason', async () => {
  let t = 0; const now = () => t;
  const step = (name, ms, r = { ok: true }) => ({ name, run: async () => { t += ms; return r; } });
  const good = await T.runSteps([step('clone', 100), step('install', 250), step('build', 400)], { now });
  assert.deepEqual([good.outcome, good.stepsMs, good.totalMs], ['ok', { clone: 100, install: 250, build: 400 }, 750]);
  let ran = false;
  const bad = await T.runSteps([step('clone', 10), step('install', 20, { ok: false, code: 1, why: 'pnpm install exit 1: ERR_PNPM_OUTDATED_LOCKFILE' }), { name: 'build', run: async () => { ran = true; return { ok: true }; } }], { now });
  assert.deepEqual([bad.outcome, bad.failedStep, ran], ['failed', 'install', false]);
  assert.match(bad.why, /OUTDATED_LOCKFILE/);
  const crash = await T.runSteps([step('clone', 5), step('build', 5, { ok: false, code: T.WIN_NATIVE_CRASH })], { now });
  assert.deepEqual([crash.outcome, crash.failedStep], ['invalid', 'build']);
  assert.match(crash.invalidReason, /3221226505.*L-160/);
  const thrown = await T.runSteps([{ name: 'clone', run: async () => { throw new Error('boom'); } }], { now });
  assert.deepEqual([thrown.outcome, thrown.why], ['failed', 'boom'], 'an exception in a step is a failed run, not a crash of the harness');
});

const cli = (...a) => new Promise((r) => execFile(process.execPath, [TOOL, ...a], (err, stdout, stderr) => r({ code: err?.code ?? 0, stdout, stderr })));

test('CLI: dry-run prints the plan and starts nothing; a profile that does not match the OS is refused; missing --db is refused', async () => {
  const mine = process.platform === 'win32' ? 'windows-dev' : 'linux-ref', other = process.platform === 'win32' ? 'linux-ref' : 'windows-dev';
  const d = await cli('run', '--n', '2', '--profile', mine, '--cache', 'warm', '--dry-run');
  assert.equal(d.code, 0, d.stderr);
  const plan = JSON.parse(d.stdout).plan;
  assert.deepEqual([plan.n, plan.profile, plan.cache, plan.steps], [2, mine, 'warm', T.STEPS]);
  assert.match(plan.commit, /^[0-9a-f]{40}$/);
  const wrong = await cli('run', '--n', '1', '--profile', other, '--cache', 'warm', '--db', 'postgres://x', '--dry-run');
  assert.equal(wrong.code, 2); assert.match(wrong.stderr, /contaminate the scoreboard/);
  const nodb = await cli('run', '--n', '1', '--profile', mine, '--cache', 'warm');
  assert.equal(nodb.code, 2); assert.match(nodb.stderr, /--db/);
  assert.equal((await cli('run', '--n', '1', '--profile', mine, '--cache', 'hot', '--dry-run')).code, 2);
});

const PLATFORM = process.env.BIZCITY_PLATFORM_DIR ?? path.resolve(ROOT, '..', 'bizcity-platform');
const checker = path.join(PLATFORM, 'tools', 'scoreboard-check.mjs'), catalogFile = path.join(PLATFORM, 'docs', 'standard', 'metrics', 'opensilk-agent-adoption.json');
const noPlatform = existsSync(checker) && existsSync(catalogFile) ? false : `không có bizcity-platform có scoreboard-check ở ${PLATFORM} (BIZCITY_PLATFORM_DIR) — phần kiểm số đo bằng bộ kiểm chuẩn CHƯA chạy`;

test('the actuals it writes pass bizcity-platform scoreboard-check (R-SB-1…8)', { skip: noPlatform }, async () => {
  const { checkActuals } = await import(pathToFileURL(checker).href);
  const cat = JSON.parse((await import('node:fs')).readFileSync(catalogFile, 'utf8'));
  const runs = [...Array.from({ length: 10 }, (_, i) => run('ok', 50000 + i * 1000)), run('failed', 3000, { failedStep: 'build' })];
  const rows = T.actualsFor(T.summarizeRuns(runs), { profile: 'linux-ref', cache: 'cold', node: 'v24.15.0', ref: 'abcdef0', catalog: cat });
  assert.deepEqual(checkActuals({ metric_schema_version: cat.metric_schema_version, actuals: rows }, cat), []);
  assert.deepEqual(rows.map((r) => [r.metric_id, r.status]), [['ZF03', 'pass'], ['ZF04', 'pass']]);
});
