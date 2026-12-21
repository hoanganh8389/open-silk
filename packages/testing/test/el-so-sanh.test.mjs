// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-16 11:50 AM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-06a (UIU-AT-14) — so lượt nền / lượt mới bằng CLI thật trên node --test thật:
//   bắt được ca mới hỏng; nợ cũ vẫn hiện (không giấu sau số đếm); chỉ có số đếm, khác lệnh, sổ bị sửa ⇒ UNKNOWN, không bao giờ CLEAR; quan hệ comparison_run_id ghi đúng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { failedCases } from '../dist/evidence/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const BIN = path.join(HERE, '..', 'bin', 'bizcity-evidence.mjs');
const TMP = mkdtempSync(path.join(tmpdir(), 'el-so-sanh-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
const LEDGER = path.join(TMP, 'ledger');
const SUITE = path.join(TMP, 'app', 'tinh-gia.test.mjs');
const JUNIT = path.join(TMP, 'report', 'junit.xml');
mkdirSync(path.dirname(SUITE), { recursive: true }); mkdirSync(path.dirname(JUNIT), { recursive: true });

function ev(args) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: REPO, env: { ...process.env, BIZCITY_EVIDENCE_DIR: LEDGER }, encoding: 'utf8', timeout: 180_000 });
  const id = /bằng chứng: (\d{8}T\d{9}Z-[0-9a-f]{16}) /.exec(r.stderr)?.[1];
  const mf = id ? path.join(LEDGER, 'runs', id, 'manifest.json') : null;
  return { code: r.status, out: r.stdout, err: r.stderr, id, manifest: mf && existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : null };
}
/** Một lượt của CÙNG một lệnh (cùng tệp test, cùng nơi ghi JUnit); chỉ nội dung tệp test (mã đang xét) đổi giữa các lượt. */
function runSuite(body, extra = []) {
  writeFileSync(SUITE, `import { test, describe } from 'node:test';\nimport assert from 'node:assert/strict';\n${body}\n`);
  return ev(['run', '--kind', 'test', '--report-file', JUNIT, ...extra, '--', process.execPath, '--test', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${JUNIT}`, SUITE]);
}
const compare = (b, c) => { const r = ev(['compare', b, c, '--json']); return { code: r.code, ...JSON.parse(r.out) }; };

const OLD_DEBT = "describe('thuế', () => { test('làm tròn thuế > 0', () => assert.equal(1, 2)); });";
const KEEPS = "test('giá dương', () => {});\ntest('giảm giá', () => {});";

// [2026-12-21 09:13 PM Johnny Chu - Chu Hoàng Anh] L-224 — đọc báo cáo không kèm lệnh: chỉ Node ≥ 24 ghi tên tệp
const NAMES_FILE = Number(process.versions.node.split('.')[0]) >= 24;
let baseline;
test('baseline with one known failure is recorded with its JUnit report', () => {
  const r = runSuite(`${KEEPS}\n${OLD_DEBT}`);
  assert.equal(r.manifest.status, 'FAIL', r.err);
  baseline = r.id;
  assert.deepEqual(failedCases(readFileSync(path.join(LEDGER, 'runs', baseline, 'artifacts', 'junit.xml'), 'utf8')), [`${NAMES_FILE ? 'tinh-gia.test.mjs' : 'test'} › thuế › làm tròn thuế > 0`]);
});

test('UIU-AT-14: a real regression is caught (REGRESSION, exit 1) while the old failure stays listed as EXISTING', () => {
  const c = runSuite(`test('giá dương', () => {});\ntest('giảm giá', () => assert.equal('a', 'b'));\n${OLD_DEBT}`, ['--compare', baseline]);
  assert.equal(c.manifest.relations.comparison_run_id, baseline, 'the candidate receipt links its baseline');
  const r = compare(baseline, c.id);
  assert.equal(r.code, 1); assert.equal(r.status, 'REGRESSION');
  assert.deepEqual(r.new, ['tinh-gia.test.mjs › giảm giá']);
  assert.deepEqual(r.existing, ['tinh-gia.test.mjs › thuế › làm tròn thuế > 0']);
  assert.equal(r.input.same_command, true);
});

test('same counts do not hide a swap: one failure fixed and another broken is still REGRESSION', () => {
  const c = runSuite(`test('giá dương', () => assert.ok(false));\ntest('giảm giá', () => {});\ndescribe('thuế', () => { test('làm tròn thuế > 0', () => {}); });`);
  const r = compare(baseline, c.id);
  assert.equal(r.status, 'REGRESSION');
  assert.deepEqual(r.fixed, ['tinh-gia.test.mjs › thuế › làm tròn thuế > 0']);
  assert.deepEqual(r.new, ['tinh-gia.test.mjs › giá dương']);
});

test('no new failure ⇒ CLEAR (exit 0), and pre-existing debt is still reported, not hidden', () => {
  const c = runSuite(`${KEEPS}\n${OLD_DEBT}`);
  const r = compare(baseline, c.id);
  assert.equal(r.code, 0); assert.equal(r.status, 'CLEAR');
  assert.deepEqual(r.new, []); assert.equal(r.existing.length, 1);
});

test('cannot tell ⇒ UNKNOWN (exit 3), never CLEAR: counts only, different command, tampered receipt, same run, missing run', () => {
  const countsOnly = ev(['run', '--kind', 'test', '--', process.execPath, '--test', SUITE]);
  assert.equal(countsOnly.manifest.counts.failed, 1, 'counts alone say "1 failed, like the baseline"');
  let r = compare(baseline, countsOnly.id);
  assert.equal(r.code, 3); assert.equal(r.status, 'UNKNOWN');
  assert.ok(r.reasons.some((x) => /no JUnit report/.test(x)));

  const ok = runSuite(`${KEEPS}\n${OLD_DEBT}`);
  const other = ev(['run', '--kind', 'test', '--report-file', JUNIT, '--', process.execPath, '--test', '--test-reporter=junit', `--test-reporter-destination=${JUNIT}`, SUITE]);
  r = compare(ok.id, other.id);
  assert.equal(r.status, 'UNKNOWN'); assert.ok(r.reasons.some((x) => /different commands/.test(x)));

  assert.equal(compare(ok.id, ok.id).status, 'UNKNOWN');
  assert.equal(compare(ok.id, '20991231T000000000Z-0000000000000000').status, 'UNKNOWN');

  appendFileSync(path.join(LEDGER, 'runs', ok.id, 'artifacts', 'junit.xml'), '<!-- sửa tay -->');
  r = compare(baseline, ok.id);
  assert.equal(r.status, 'UNKNOWN'); assert.ok(r.reasons.some((x) => /ARTIFACT_TAMPERED/.test(x)), r.reasons.join('; '));
});

test('--compare must name a committed run of the same ledger', () => {
  const r = runSuite(KEEPS, ['--compare', '20991231T000000000Z-0000000000000000']);
  assert.notEqual(r.code, 0);
  assert.match(r.err, /RELATION_UNKNOWN/);
});

test('failedCases reads nested suites, failure attributes and escaped names; non-JUnit ⇒ null', () => {
  const xml = '<?xml version="1.0"?>\n<testsuites>\n<testcase name="a" file="C:\\x\\a.test.mjs"/>\n<testsuite name="g &amp; h"><testcase name="b &lt;1&gt;" file="/r/a.test.mjs" failure="x > y"><failure message="x"/></testcase></testsuite>\n<testcase name="c" file="/r/b.test.mjs"><failure type="t">boom</failure></testcase>\n</testsuites>';
  assert.deepEqual(failedCases(xml), ['a.test.mjs › g & h › b <1>', 'b.test.mjs › c']);
  assert.equal(failedCases('ℹ pass 3'), null);
});
