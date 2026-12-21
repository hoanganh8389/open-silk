// [2026-12-21 11:55 AM Johnny Chu - Chu Hoàng Anh] FL-CASE — biên nhận là cấp TỆP; ca "ghi hiện trạng lỗi" và it.fails đều báo PASS. Máy phải phân biệt trạng thái tệp với trạng thái ca,
// giữ nguyên chỉ số cấp tệp cũ và thêm chỉ số cấp ca (fl-case-guard@1) bên cạnh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const T = await import(new URL('../../../tools/kiem-loi-da-gap.mjs', import.meta.url).href);
const E = await import(new URL('../dist/evidence/index.js', import.meta.url).href);
const HEAD = '## A. Lõi\n\n| Mã | Loại | Triệu chứng | Nguyên nhân | Đã làm | Cách phòng | Trạng thái |\n|---|---|---|---|---|---|---|\n';
const FILE = 'apps/api/test/pay.test.mjs';
const REF = `open-ketoan:${FILE}`;
const row = (ref = REF) => `| L-01 | HD · P2 | thấy lỗi | vì thế | sửa | ${ref} | đã sửa |\n`;
const IMPORTS = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n";
// Mô phỏng đúng `it.fails` của vitest: ca PASS khi bên trong lỗi như kỳ vọng.
const ITFAILS = "const it = { fails: (n, fn) => test(n, async () => { await assert.rejects(Promise.resolve().then(fn)); }) };\n";
const cases = {
  clean: `${IMPORTS}test('trả đúng', () => assert.equal(1, 1));\n`,
  openCase: `${IMPORTS}test('trả đúng', () => assert.equal(1, 1));\ntest('UAT49 [lỗ còn] gửi trùng mã — lõi trả unchanged', () => assert.equal('unchanged', 'unchanged'));\n`,
  openCaseParen: `${IMPORTS}test('BL-03 — D10 (đang lỗi) > hai cửa cùng một lần thu', () => assert.equal(1, 1));\n`,
  expectedFail: `${IMPORTS}${ITFAILS}test('trả đúng', () => assert.equal(1, 1));\nit.fails('hai cửa gửi đồng thời: tiền chỉ ghi một lần', () => assert.equal(800000, 400000));\n`,
  fakeMention: `${IMPORTS}// it.fails( chỉ là chú thích, không phải ca\ntest('trả đúng', () => assert.equal(1, 1));\n`,
  todoFailing: `${IMPORTS}test('trả đúng', () => assert.equal(1, 1));\ntest('ca chưa xong', { todo: true }, () => assert.equal(1, 2));\n`,
};
const git = (dir, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };

async function measure(content) {
  const dir = mkdtempSync(path.join(tmpdir(), 'fl-case-'));
  mkdirSync(path.join(dir, 'apps/api/test'), { recursive: true });
  mkdirSync(path.join(dir, '.bizcity'), { recursive: true });
  writeFileSync(path.join(dir, '.gitignore'), '.bizcity/\n');
  git(dir, 'init', '-q');
  writeFileSync(path.join(dir, FILE), content);
  git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'c');
  await E.recordCommand({
    argv: [process.execPath, '--test', '--test-reporter=junit', '--test-reporter-destination=.bizcity/junit.xml', FILE],
    root: path.join(dir, '.bizcity/evidence'), cwd: dir, repo: 'open-ketoan', toolVersion: '0.0.0-test', kind: 'test', scope: { mode: 'partial', name: 'pay' },
    reportFile: path.join(dir, '.bizcity/junit.xml'),
  });
  const resolve = T.resolverFor(new Map(), { 'open-ketoan': T.indexTests(dir) });
  const rows = T.parse(HEAD + row()); T.check(rows); // check() gắn trạng thái chuẩn vào từng dòng, như đường đo thật
  const receipts = await T.receiptsFromLedger(path.join(dir, '.bizcity/evidence'), T.knowledge(rows, { resolve }), 'open-ketoan', dir);
  const recs = T.knowledge(rows, { resolve, receipts });
  return { rec: recs[0], recs, receipts };
}

test('FL-CASE: đối chứng sạch — tệp PASS, mọi ca bảo vệ thật ⇒ verified cấp tệp VÀ cấp ca', async () => {
  const { rec, recs } = await measure(cases.clean);
  assert.equal(rec.learningState, 'verified');
  assert.equal(rec.caseGuard, null);
  assert.deepEqual({ ...T.caseLevelVerified(recs), fileLevelOnly: [] }, { numerator: 1, denominator: 1, fileLevelOnly: [], method: 'fl-case-guard@1' });
});

test('FL-CASE: ca tự khai [lỗ còn] / (đang lỗi) PASS ⇒ cấp tệp vẫn verified (chỉ số cũ giữ), cấp ca KHÔNG', async () => {
  for (const body of [cases.openCase, cases.openCaseParen]) {
    const { rec, recs } = await measure(body);
    assert.equal(rec.learningState, 'verified', 'chỉ số cấp tệp cũ không đổi');
    assert.equal(rec.caseGuard, 'known-open-case');
    const m = T.caseLevelVerified(recs);
    assert.equal(m.numerator, 0);
    assert.deepEqual(m.fileLevelOnly, ['L-01']);
  }
});

test('FL-CASE: it.fails báo PASS ở junit ⇒ cấp tệp verified, cấp ca không (lỗi còn mở không được tô xanh)', async () => {
  const { rec, recs, receipts } = await measure(cases.expectedFail);
  assert.ok(receipts.length > 0 && receipts.every((x) => x.result === 'PASS'), 'junit không phân biệt được: đúng như runner xuất ra');
  assert.equal(rec.learningState, 'verified');
  assert.equal(rec.caseGuard, 'expected-fail');
  assert.equal(T.caseLevelVerified(recs).numerator, 0);
});

test('FL-CASE: nhắc it.fails trong chú thích không phải ca ⇒ không bị đánh dấu nhầm', async () => {
  const { rec } = await measure(cases.fakeMention);
  assert.equal(rec.learningState, 'verified');
  assert.equal(rec.caseGuard, null);
});

test('FL-CASE: ca todo đang đỏ cùng tệp ⇒ junit ghi failure ⇒ không verified ở cả hai cấp', async () => {
  const { rec, recs } = await measure(cases.todoFailing);
  assert.notEqual(rec.learningState, 'verified');
  assert.equal(T.caseLevelVerified(recs).numerator, 0);
});

test('FL-CASE: caseGuardOf thuần — tên ca, mã nguồn, chú thích, đối tượng có thuộc tính tên "fails"', () => {
  assert.equal(T.caseGuardOf(['a', 'UAT49 [lỗ còn] x']), 'known-open-case');
  assert.equal(T.caseGuardOf(['a'], "it.fails('x', () => 1)"), 'expected-fail');
  assert.equal(T.caseGuardOf(['a'], "test.fails('x', () => 1)"), 'expected-fail');
  assert.equal(T.caseGuardOf(['a'], "  // it.fails('x')"), null);
  assert.equal(T.caseGuardOf(['a'], 'const o = { fails() {} }; o.fails();'), null);
  assert.equal(T.caseGuardOf(['a'], null), null);
  assert.equal(T.CASE_GUARD_VERSION, 'fl-case-guard@1');
});
