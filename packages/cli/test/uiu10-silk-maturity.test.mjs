// [2026-12-20 12:57 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-10 — `bizcity tool run silk.maturity / silk.bind` qua parser THẬT tới Platform đã ghim, và các hàng mức trưởng thành trong phase scoreboard.
//   Ca âm: biên nhận sửa tay, hai lượt cùng một repo, cây bẩn, mẫu số 0 ⇒ UNKNOWN, không bao giờ là một con số đẹp.
//   Không có checkout Platform đúng ghim ⇒ BỎ QUA có lý do, bỏ qua KHÔNG phải đạt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main, parseArgs } from '../src/cli.mjs';
import { locatePlatform } from '../src/toolchain.mjs';
import { OPERATIONS } from '../src/inheritance.mjs';
import { maturityMetrics, toolReceipts } from '../src/phase-receipts.mjs';
import { phaseScoreboard } from '../src/phase-scoreboard.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLATFORM = process.env.BIZCITY_PLATFORM_DIR ?? path.resolve(HERE, '../../../../bizcity-platform');
const work = mkdtempSync(path.join(tmpdir(), 'uiu10-'));
const env = { ...process.env, OPENSILK_CACHE_DIR: path.join(work, 'cache') };
const loc = (() => { try { return locatePlatform({ appDir: work, env, platformDir: PLATFORM }); } catch (e) { return { state: 'UNAVAILABLE', tried: [e.message] }; } })();
const skip = loc.state === 'READY' ? false : `pinned bizcity-platform not available (${loc.tried?.join('; ') || PLATFORM}) — SKIP, not PASS`;
test.after(() => rmSync(work, { recursive: true, force: true }));

const r = (num, den) => ({ num, den, pct: den ? Math.round((num / den) * 1000) / 10 : null });
const seal = (body) => ({ ...body, digest: `sha256:${createHash('sha256').update(JSON.stringify(body)).digest('hex')}` });
const report = ({ repo = 'o/a', clean = true, given = true, fresh = r(3, 4), loops = r(0, 0) } = {}) => seal({
  schema_version: 'bizcity_silk_maturity@1', thresholds: {},
  summary: { silks: 2, level_distribution: { 'below M1': 1, M1: 0, M2: 1, M3: 0, M4: 0, M5: 0 }, rule_verification_coverage: r(1, 4), conformance_coverage: r(0, 4), evidence_freshness: fresh, verified_reuse: 1, verified_cross_repo_reuse: 0, learning_loop_closure: loops },
  repos: [{ repo, commit: 'b'.repeat(40), clean, evidence: { given, runs: 2, rejected: [] }, silks: [] }],
});
const acc = (...outputs) => ({ accepted: outputs.map((o, i) => ({ app: `app${i}`, operation: 'silk.maturity', head: 'a'.repeat(40), pin: 'c'.repeat(40), receipt: { status: 'OK', output: JSON.stringify(o) } })), rejected: [] });

test('allowlist: maturity only reads; bind writes', () => {
  assert.equal(OPERATIONS['silk.maturity'].writes, false);
  assert.equal(OPERATIONS['silk.maturity.report'].writes, false);
  assert.equal(OPERATIONS['silk.bind'].writes, true);
});

test('every value flag of every allowlisted operation is a value flag of the real parser', () => {
  const missing = Object.entries(OPERATIONS).flatMap(([id, o]) => [...o.options, ...o.multiOptions, ...o.fileOptions].filter((f) => { const v = parseArgs([f, 'x']).flags[f.slice(2)]; return v === true || v === undefined; }).map((f) => `${id} ${f}`));
  assert.deepEqual(missing, []);
  assert.deepEqual(parseArgs(['--with', 'o/a=x', '--with', 'o/b=y', '--evidence', 'z']).flags, { with: ['o/a=x', 'o/b=y'], evidence: 'z' });
});

test('receipts ⇒ level distribution and coverage, added over repos', () => {
  const m = maturityMetrics(acc(report(), report({ repo: 'o/b' })));
  assert.deepEqual(m.silk_maturity_levels.value, { 'below M1': 2, M1: 0, M2: 2, M3: 0, M4: 0, M5: 0 });
  assert.deepEqual(m.silk_rule_verification.value, r(2, 8));
  assert.deepEqual(m.silk_evidence_freshness.value, r(6, 8));
  assert.deepEqual(m.silk_verified_reuse.value, { verified: 2, 'cross-repo': 0 });
  assert.equal(m.silk_loop_closure.status, 'UNKNOWN', 'no loop started ⇒ UNKNOWN, not 0 % or 100 %');
});

test('never a number from a receipt that cannot be trusted', () => {
  const edited = report(); edited.summary.level_distribution.M5 = 2;
  const cases = [[acc(edited), /intact/], [acc(report(), report()), /more than one receipt covers o\/a/], [acc(report({ clean: false })), /dirty/], [acc({ schema_version: 'x' }), /intact/]];
  for (const [receipts, why] of cases) for (const x of Object.values(maturityMetrics(receipts))) { assert.equal(x.status, 'UNKNOWN'); assert.match(x.reason, why); }
  assert.equal(maturityMetrics(acc(report({ fresh: r(0, 0) }))).silk_evidence_freshness.status, 'UNKNOWN');
  assert.match(maturityMetrics(acc(report({ given: false }))).silk_rule_verification.note, /no evidence ledger given for o\/a/);
});

test('phase scoreboard: the rows exist without a receipt, as UNKNOWN with the reason', () => {
  const closure = { phase: 'PHASE-009', core_commit: 'a'.repeat(40), cohort_digest: null, gates: [], eligible: false, reasons: [] };
  const row = (tools) => phaseScoreboard({ closure, intake: null, cohort: null, ...(tools ? { tools } : {}) }).metrics.find((x) => x.id === 'silk_maturity_levels');
  assert.equal(row().status, 'UNKNOWN'); assert.match(row().reason, /silk\.maturity --receipt/);
  assert.equal(row(acc(report())).status, 'MEASURED');
});

async function cli(argv) {
  let out = ''; let err = '';
  const code = await main(argv, { env, cwd: work, stdout: (s) => { out += s; }, stderr: (s) => { err += s; } });
  return { code, out, err };
}

test('bizcity tool run silk.bind + silk.maturity on a real app: a bound rule without a run stays unverified; the receipt is accepted', { skip }, async () => {
  const app = path.join(work, 'app');
  const git = (...a) => execFileSync('git', a, { cwd: app, encoding: 'utf8' }).trim();
  const run = (op, ...a) => cli(['tool', 'run', op, '--app', app, '--platform', PLATFORM, '--json', ...a]);
  for (const d of ['src', 'test']) mkdirSync(path.join(app, d), { recursive: true });
  git('init', '-q'); git('config', 'user.email', 't@example.invalid'); git('config', 'user.name', 't'); git('config', 'core.autocrlf', 'false');
  writeFileSync(path.join(app, 'package.json'), '{"name":"demo","private":true}\n');
  writeFileSync(path.join(app, 'src', 'gia.ts'), 'export function lamTron(x: number) { return Math.round(x / 100) * 100; }\n');
  writeFileSync(path.join(app, 'test', 'gia.test.ts'), "it('làm tròn tới 100 đồng', () => {});\n");
  git('add', '-A'); git('commit', '-qm', 'code');
  const made = await run('silk.new', '--repo-name', 'local/demo', '--id', 'ban-hang.gia', '--title', 'Làm tròn giá', '--intent', 'Giá bán làm tròn tới 100 đồng', '--rule', 'Giá làm tròn tới 100 đồng|src/gia.ts#lamTron');
  assert.equal(made.code, 0, made.out + made.err);
  const fake = JSON.parse((await run('silk.bind', '--id', 'ban-hang.gia', '--rule', 'R01', '--role', 'positive', '--case', 'test/gia.test.ts::ca không có')).out).data;
  assert.equal(fake.status, 'INVALID', 'a case that is not in the file is refused');
  const bound = JSON.parse((await run('silk.bind', '--id', 'ban-hang.gia', '--rule', 'R01', '--role', 'positive', '--case', 'test/gia.test.ts::làm tròn tới 100 đồng')).out).data;
  assert.equal(bound.status, 'OK', bound.stderr);
  assert.equal((await run('silk.index')).code, 0);
  git('add', '-A'); git('commit', '-qm', 'silk');
  const file = path.join(work, 'maturity.json');
  const m = await run('silk.maturity', '--receipt', file);
  assert.equal(m.code, 0, m.out + m.err);
  const receipts = toolReceipts([{ file, receipt: JSON.parse(readFileSync(file, 'utf8')) }]);
  assert.deepEqual(receipts.rejected, []);
  const rows = maturityMetrics(receipts);
  assert.equal(rows.silk_maturity_levels.value['below M1'], 1, 'no human review ⇒ below M1');
  assert.deepEqual(rows.silk_rule_verification.value, r(0, 1), 'a bound case without a recorded run is not verified');
  const md = await cli(['tool', 'run', 'silk.maturity.report', '--app', app, '--platform', PLATFORM]);
  assert.match(md.out, /^\| Metric \| Value \|/, 'the report is plain Markdown, ready to save');
});
