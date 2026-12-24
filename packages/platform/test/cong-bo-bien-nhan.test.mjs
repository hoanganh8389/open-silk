// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-24 10:45 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP LL4 (ADR-0016 §8) — gói biên nhận đã lọc: chỉ lượt test ĐẠT sạch được công bố,
//   trên đĩa chỉ manifest + JUnit, sửa tay bị bắt; kiem-loi-da-gap đọc gói này mặc định (bỏ khối đọc ⇒ L-228 rơi về candidate ⇒ test đỏ).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, unlinkSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const E = await import('../../testing/dist/evidence/index.js');
const { publishProblems, checkPublished, PUBLISHED_DIR } = await import('../../../tools/cong-bo-bien-nhan.mjs');
const PUB = path.join(root, PUBLISHED_DIR);
const firstRun = () => readdirSync(path.join(PUB, 'runs')).find((n) => E.RUN_ID_RE.test(n));
const manifestOf = (id) => JSON.parse(readFileSync(path.join(PUB, 'runs', id, 'manifest.json'), 'utf8'));
const junit = '<testsuites><testcase name="a" file="packages/platform/test/x.test.mjs"/></testsuites>';

test('LL4 a published run passes as committed', () => {
  assert.deepEqual(checkPublished(E, PUB), []);
});

test('LL4 only a clean, fully passing test run tied to a lesson may be published', () => {
  const ok = manifestOf(firstRun());
  const text = () => junit;
  assert.deepEqual(publishProblems(ok, E, text), []);
  const bad = (patch, t = text) => publishProblems(E.mergePatch(structuredClone(ok), patch), E, t);
  assert.match(bad({ source: { dirty: true } }).join(), /chưa commit/);
  assert.match(bad({ status: 'FAIL', exit_code: 1 }).join(), /PASS/);
  assert.match(bad({ counts: { passed: 0, skipped: ok.counts.total } }).join(), /bỏ qua/);
  assert.match(bad({ relations: { failure_refs: null } }).join(), /failure_refs/);
  assert.match(bad({ kind: 'benchmark' }).join(), /kind/);
  assert.match(bad({}, () => `${junit}<!-- postgres://u:p@h/db -->`).join(), /DSN/);
  assert.match(bad({}, () => `<testcase file="C:\\Users\\x\\a.test.mjs"/>`).join(), /đường dẫn máy/);
});

test('LL4 a published run that was edited, carries the private log or lost its index fails the check', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'll4-pub-'));
  try {
    const copy = () => { const d = mkdtempSync(path.join(tmp, 'c-')); cpSync(PUB, d, { recursive: true }); return d; };
    const id = firstRun();
    const a = copy(); writeFileSync(path.join(a, 'runs', id, 'artifacts', 'output.log'), 'x');
    assert.match(checkPublished(E, a).join(), /không được công bố: artifacts\/output\.log/);
    const b = copy(); const mf = path.join(b, 'runs', id, 'manifest.json'); writeFileSync(mf, readFileSync(mf, 'utf8').replace('"PASS"', '"PASS" '));
    assert.match(checkPublished(E, b).join(), /MANIFEST_TAMPERED/);
    const c = copy(); writeFileSync(path.join(c, 'runs', id, 'artifacts', 'junit.xml'), junit);
    assert.match(checkPublished(E, c).join(), /ARTIFACT_TAMPERED/);
    const d = copy(); unlinkSync(path.join(d, 'history.jsonl'));
    assert.match(checkPublished(E, d).join(), /NOT_INDEXED/);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test('LL4 kiem-loi-da-gap reads the published receipts by default: L-228 is verified', () => {
  const r = spawnSync(process.execPath, ['tools/kiem-loi-da-gap.mjs', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
  const rec = JSON.parse(r.stdout).find((x) => x.failureId === 'open-silk:L-228');
  assert.equal(rec.learningState, 'verified', rec.learningNote);
});
