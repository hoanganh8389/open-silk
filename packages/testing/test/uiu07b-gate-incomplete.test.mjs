// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-18 01:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-07b — lượt THẬT mô phỏng worker test sập: báo cáo JUnit ghi xong, thiếu ca, lệnh thoát 1, không ca nào hỏng.
//   Lượt mới như vậy ⇒ UNKNOWN (trước đây CLEAR — gặp ở open-ketoan #2004 và open-cake #63). Lượt nền như vậy ⇒ vẫn so được (phía an toàn).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { recordCommand, compareRuns } = await import('../dist/evidence/index.js');
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const TMP = mkdtempSync(path.join(tmpdir(), 'uiu07b-gate-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
const LEDGER = path.join(TMP, 'ledger');
const APP = path.join(TMP, 'app');
const JUNIT = path.join(TMP, 'report', 'junit.xml');
const MODE = path.join(APP, 'mode.json');
mkdirSync(APP, { recursive: true }); mkdirSync(path.dirname(JUNIT), { recursive: true });
// Bộ chạy cố định (cùng lệnh cho cả hai lượt): chạy node:test, rồi nếu mode.crash thì thoát 1 như khi một worker sập.
const RUNNER = path.join(APP, 'runner.mjs');
writeFileSync(RUNNER, `import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const mode = JSON.parse(readFileSync(${JSON.stringify(MODE)}, 'utf8'));
const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', '--test-reporter-destination=' + ${JSON.stringify(JUNIT)}, ${JSON.stringify(path.join(APP, 'tinh-gia.test.mjs'))}], { stdio: 'inherit' });
process.exit(mode.crash ? 1 : r.status ?? 1);
`);

// [2026-12-21 09:13 PM Johnny Chu - Chu Hoàng Anh] L-224 — bộ chạy bọc ngoài nên lệnh không nêu tệp; chỉ Node ≥ 24 ghi tên tệp trong JUnit
const FILE = Number(process.versions.node.split('.')[0]) >= 24 ? 'tinh-gia.test.mjs' : 'test';

/** Một lượt thật: `cases` ca chạy (ca i hỏng nếu i ∈ failing); crash ⇒ thoát 1 sau khi báo cáo đã ghi. */
async function run({ cases = 4, failing = [], crash = false }) {
  writeFileSync(path.join(APP, 'tinh-gia.test.mjs'), `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${Array.from({ length: cases }, (_, i) => `test('ca ${i}', () => { assert.equal(${failing.includes(i) ? 1 : 0}, 0); });`).join('\n')}\n`);
  writeFileSync(MODE, JSON.stringify({ crash }));
  const r = await recordCommand({ argv: [process.execPath, RUNNER], root: LEDGER, cwd: REPO, repo: 'open-silk', kind: 'test', scope: { mode: 'full', name: 'uiu07b-gate' }, reportFile: JUNIT, toolVersion: 'uiu07b', echo: false });
  return r;
}

test('UIU-07b: lượt mới thoát 1, báo cáo thiếu ca và không ca nào hỏng ⇒ UNKNOWN, không CLEAR', async () => {
  const b = await run({}); const c = await run({ cases: 2, crash: true });
  assert.equal(c.status, 'FAIL');
  const x = compareRuns(LEDGER, b.run_id, c.run_id);
  assert.equal(x.status, 'UNKNOWN');
  assert.ok(x.reasons.some((m) => m.includes(c.run_id) && m.includes('no failed case')), x.reasons.join('; '));
});

test('UIU-07b: lượt mới có ca hỏng thật vẫn so theo ca (REGRESSION), không bị nuốt thành UNKNOWN', async () => {
  const b = await run({}); const c = await run({ failing: [1] });
  const x = compareRuns(LEDGER, b.run_id, c.run_id);
  assert.equal(x.status, 'REGRESSION', x.reasons.join('; '));
  assert.deepEqual(x.new, [`${FILE} › ca 1`]);
});

test('UIU-07b: lượt NỀN sập (thiếu ca) mà lượt mới đủ và đạt ⇒ CLEAR; lượt mới hỏng ca nền chưa chạy ⇒ REGRESSION (phía an toàn)', async () => {
  const b = await run({ cases: 2, crash: true });
  assert.equal(compareRuns(LEDGER, b.run_id, (await run({})).run_id).status, 'CLEAR');
  const x = compareRuns(LEDGER, b.run_id, (await run({ failing: [3] })).run_id);
  assert.equal(x.status, 'REGRESSION', x.reasons.join('; '));
  assert.deepEqual(x.new, [`${FILE} › ca 3`]);
});
