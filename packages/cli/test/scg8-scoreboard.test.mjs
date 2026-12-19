// [2026-12-19 03:56 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-8 — bảng chỉ số Silk Completion Gate (doc 56 §5) từ biên nhận tool run silk.shadow / silk.kpi:
//   công cụ THẬT ở commit ghim, chạy qua main (parser thật), biên nhận có digest + thời gian chạy. Thiếu biên nhận / đầu ra lạ / mẫu số 0 ⇒ UNKNOWN, không bao giờ đạt.
//   Không có checkout Platform ⇒ BỎ QUA có lý do, bỏ qua KHÔNG phải đạt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../src/cli.mjs';
import { locatePlatform } from '../src/toolchain.mjs';
import { OPERATIONS } from '../src/inheritance.mjs';
import { silkMetrics, toolReceipts } from '../src/phase-receipts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLATFORM = process.env.BIZCITY_PLATFORM_DIR ?? path.resolve(HERE, '../../../../bizcity-platform');
const work = mkdtempSync(path.join(tmpdir(), 'scg8-'));
const env = { ...process.env, OPENSILK_CACHE_DIR: path.join(work, 'cache') };
const loc = (() => { try { return locatePlatform({ appDir: work, env, platformDir: PLATFORM }); } catch (e) { return { state: 'UNAVAILABLE', tried: [e.message] }; } })();
const skip = loc.state === 'READY' ? false : `pinned bizcity-platform not available (${loc.tried?.join('; ') || PLATFORM}) — SKIP, not PASS`;
test.after(() => rmSync(work, { recursive: true, force: true }));

const acc = (operation, status, output, duration_ms = 1000) => ({ accepted: [{ app: 'demo', operation, head: 'a'.repeat(40), receipt: { status, output: JSON.stringify(output), duration_ms } }], rejected: [] });
const SHADOW = { schema_version: 'bizcity_silk_gate_shadow@1', prs: 4, business: 3, by_status: { COVERED: 2, MISSING: 1, INVALID: 1 }, by_code: { VERSION_NOT_BUMPED: 1 },
  rows: [{ business: true, status: 'COVERED', decisions: ['EVOLVE a.b'] }, { business: true, status: 'MISSING', decisions: [] }, { business: true, status: 'INVALID', decisions: ['NO-OP', 'CREATE c.d'] }, { business: false, status: 'COVERED', decisions: ['NO-OP'] }] }; // PR không nghiệp vụ có dòng Silk cũng COVERED — không vào tử số

test('allowlist: silk.kpi only reads; silk.shadow may run up to 30 min', () => {
  assert.equal(OPERATIONS['silk.kpi'].writes, false);
  assert.deepEqual(OPERATIONS['silk.kpi'].options, ['--since', '--ref']);
  assert.equal(OPERATIONS['silk.shadow'].timeoutMs, 1_800_000);
});

test('shadow receipt ⇒ coverage, missing rate, decision mix (by prefix), version integrity, gate time per PR', () => {
  const m = silkMetrics(acc('silk.shadow', 'OK', SHADOW, 8000));
  assert.deepEqual(m.silk_task_coverage.value, { num: 1, den: 3, pct: 33.3 }, 'only business PRs count, never above 100 %');
  assert.deepEqual(m.silk_missing_rate.value, { num: 1, den: 3, pct: 33.3 });
  assert.deepEqual(m.silk_decision_mix.value, { REUSE: 0, EVOLVE: 1, CREATE: 1, 'NO-OP': 1 }, 'only business PRs; "EVOLVE a.b" counts as EVOLVE');
  assert.deepEqual(m.silk_version_integrity.value, { VERSION_NOT_BUMPED: 1, EVOLVE_WITHOUT_CHANGE: 0 });
  assert.deepEqual(m.silk_process_cost.value, { gate_ms_per_pr: 2000, tokens: 'UNKNOWN' });
});

test('never a pass by default: odd output, zero business PRs, no run time ⇒ UNKNOWN', () => {
  assert.equal(silkMetrics(acc('silk.shadow', 'OK', { schema_version: 'x' })).silk_task_coverage.status, 'UNKNOWN');
  assert.equal(silkMetrics(acc('silk.shadow', 'FAILED', SHADOW)).silk_missing_rate.status, 'UNKNOWN');
  const none = silkMetrics(acc('silk.shadow', 'OK', { ...SHADOW, business: 0, rows: [] }));
  assert.equal(none.silk_task_coverage.status, 'UNKNOWN'); assert.match(none.silk_task_coverage.reason, /denominator is zero/);
  assert.equal(silkMetrics(acc('silk.shadow', 'OK', SHADOW, null)).silk_process_cost.status, 'UNKNOWN');
  assert.equal(silkMetrics(acc('silk.kpi', 'OK', { schema_version: 'bizcity_silk_kpi@1', native: 1, retrospective: 1, repos: [{ status: 'UNKNOWN' }] })).silk_native_capture.status, 'UNKNOWN', 'a repo the KPI could not read is not counted as 0');
  const k = silkMetrics(acc('silk.kpi', 'OK', { schema_version: 'bizcity_silk_kpi@1', native: 0, retrospective: 0, reused_by_other_repo: 'UNKNOWN', declared_reuse: [{}] }));
  assert.equal(k.silk_native_capture.status, 'UNKNOWN'); assert.equal(k.silk_cross_repo_reuse.status, 'UNKNOWN'); assert.match(k.silk_cross_repo_reuse.reason, /declared: 1/);
  assert.deepEqual(silkMetrics({ accepted: [], rejected: [] }), {}, 'no receipt ⇒ the scoreboard fills UNKNOWN with the reason');
});

async function cli(argv) {
  let out = ''; let err = '';
  const code = await main(argv, { env, cwd: work, stdout: (s) => { out += s; }, stderr: (s) => { err += s; } });
  return { code, out, err };
}

test('bizcity tool run silk.shadow / silk.kpi --receipt ⇒ receipts the scoreboard accepts, with run time; retrospective Silk is not native', { skip }, async () => {
  const app = path.join(work, 'app');
  const git = (...a) => execFileSync('git', a, { cwd: app, encoding: 'utf8' }).trim();
  mkdirSync(path.join(app, 'modules', 'x', 'domain'), { recursive: true });
  git('init', '-q', '-b', 'main'); git('config', 'user.email', 't@example.invalid'); git('config', 'user.name', 't'); git('config', 'core.autocrlf', 'false');
  writeFileSync(path.join(app, 'package.json'), '{"name":"demo","private":true}\n');
  git('add', '-A'); git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  writeFileSync(path.join(app, 'modules', 'x', 'domain', 'r.ts'), 'export const r = 1;\n'); git('add', '-A'); git('commit', '-qm', 'rule');
  const head = git('rev-parse', 'HEAD');
  const silk = await cli(['tool', 'run', 'silk.new', '--app', app, '--platform', PLATFORM, '--repo-name', 'local/demo', '--id', 'x.r', '--title', 'R', '--intent', 'Quy tắc r', '--rule', 'r bằng 1|modules/x/domain/r.ts#r', '--origin', 'retrospective', '--contributor', 'gh:alice', '--from', `@${head}`]);
  assert.equal(silk.code, 0, silk.out + silk.err);
  assert.equal((await cli(['tool', 'run', 'silk.index', '--app', app, '--platform', PLATFORM])).code, 0);
  writeFileSync(path.join(app, 'prs.json'), JSON.stringify([
    { number: 1, title: 'feat: r', body: '', headRefName: 'f1', baseRefOid: base, headRefOid: head },
    { number: 2, title: 'feat: r', body: 'Silk: NO-OP — chỉ đổi tên, luật giữ nguyên', headRefName: 'f2', baseRefOid: base, headRefOid: head },
  ]));
  git('add', '-A'); git('commit', '-qm', 'silk + prs');
  const rs = path.join(work, 'shadow.json'); const rk = path.join(work, 'kpi.json');
  const s = await cli(['tool', 'run', 'silk.shadow', 'prs.json', '--app', app, '--platform', PLATFORM, '--json', '--receipt', rs]);
  assert.equal(s.code, 0, s.out + s.err);
  const k = await cli(['tool', 'run', 'silk.kpi', '--app', app, '--platform', PLATFORM, '--json', '--ref', 'HEAD', '--receipt', rk]);
  assert.equal(k.code, 0, k.out + k.err);
  const receipts = toolReceipts([rs, rk].map((file) => ({ file, receipt: JSON.parse(readFileSync(file, 'utf8')) })));
  assert.deepEqual(receipts.rejected, []);
  assert.ok(Number.isInteger(receipts.accepted[0].receipt.duration_ms), 'run time is in the receipt');
  const m = silkMetrics(receipts);
  assert.deepEqual(m.silk_task_coverage.value, { num: 1, den: 2, pct: 50 }, 'NO-OP with a reason is covered, an empty Silk field is not');
  assert.deepEqual(m.silk_missing_rate.value, { num: 1, den: 2, pct: 50 });
  assert.equal(m.silk_decision_mix.value['NO-OP'], 1);
  assert.deepEqual(m.silk_native_capture.value, { num: 0, den: 1, pct: 0 }, 'a retrospective Silk is never native');
  assert.equal(m.silk_process_cost.status, 'MEASURED'); assert.equal(m.silk_process_cost.value.tokens, 'UNKNOWN');
});
