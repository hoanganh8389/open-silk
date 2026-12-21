// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 09:13 PM Johnny Chu - Chu Hoàng Anh] L-224 — JUnit của node:test trên Node 22 không ghi tệp: hai ca trùng tên ở hai tệp không được gộp thành một rồi báo CLEAR.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { recordCommand, compareRuns, redactText } = await import('../dist/evidence/index.js');
const TMP = mkdtempSync(path.join(tmpdir(), 'l224-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
const JUNIT = path.join(TMP, 'junit.xml');
const RUNNER = path.join(TMP, 'runner.mjs'); const BODY = path.join(TMP, 'body.json');
writeFileSync(RUNNER, `import { readFileSync, writeFileSync } from 'node:fs';
const b = JSON.parse(readFileSync(${JSON.stringify(BODY)}, 'utf8'));
writeFileSync(${JSON.stringify(JUNIT)}, '<testsuites>' + b.map(([n, bad, file]) => '<testcase name="' + n + '" classname="test"' + (file ? ' file="' + file + '"' : '') + (bad ? '><failure/></testcase>' : '/>')).join('') + '</testsuites>');
process.exit(b.some(([, bad]) => bad) ? 1 : 0);
`);
async function run(cases, args = []) {
  writeFileSync(BODY, JSON.stringify(cases));
  return (await recordCommand({ argv: [process.execPath, RUNNER, ...args], root: path.join(TMP, 'ledger'), cwd: TMP, repo: 'open-silk', kind: 'test', scope: { mode: 'full', name: 'l224' }, reportFile: JUNIT, toolVersion: 'l224', echo: false })).run_id;
}
const compare = async (b, c, args) => compareRuns(path.join(TMP, 'ledger'), await run(b, args), await run(c, args));

test('L-224: hai ca trùng tên, lỗi chuyển từ ca này sang ca kia ⇒ UNKNOWN, không CLEAR', async () => {
  const x = await compare([['lưu', true], ['lưu', false]], [['lưu', false], ['lưu', true]]);
  assert.equal(x.status, 'UNKNOWN');
  assert.ok(x.reasons.some((r) => r.includes('test › lưu') && r.includes('more than once')), x.reasons.join('; '));
});
test('L-224: tên không trùng vẫn so được, có ghi tệp thì tên trùng vẫn phân biệt', async () => {
  assert.equal((await compare([['lưu', true], ['xoá', false]], [['lưu', true], ['xoá', false]])).status, 'CLEAR');
  const x = await compare([['lưu', true, 'a.test.mjs'], ['lưu', false, 'b.test.mjs']], [['lưu', false, 'a.test.mjs'], ['lưu', true, 'b.test.mjs']]);
  assert.equal(x.status, 'REGRESSION'); assert.deepEqual(x.new, ['b.test.mjs › lưu']);
});
test('L-224: che đường dẫn máy ngoài repo nhưng giữ tên tệp test; tệp khác vẫn che hết', () => {
  const opt = { home: null, hostnames: [] };
  assert.equal(redactText('file="/tmp/khach-a/don.test.mjs"', opt), 'file="<path>/don.test.mjs"');
  assert.equal(redactText('file="D:\\khach\\don.spec.ts"', opt), 'file="<path>/don.spec.ts"');
  assert.equal(redactText('at /home/an/bi-mat.txt', opt), 'at <path>');
});
test('L-224: lệnh nêu đúng một tệp test ⇒ lấy tên tệp từ lệnh; hai tệp thì không đoán', async () => {
  assert.deepEqual((await compare([['lưu', false]], [['lưu', true]], ['x/don.test.mjs'])).new, ['don.test.mjs › lưu']);
  assert.deepEqual((await compare([['lưu', false]], [['lưu', true]], ['a.test.mjs', 'b.test.mjs'])).new, ['test › lưu']);
});
