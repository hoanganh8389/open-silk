// [2026-12-03 08:37 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M4 (gốc KG) — máy kiểm tools/kiem-man.mjs: repo thật đạt; repo giả bắt màn chỉ có test call giả (L-62),
//   màn không có test, self-check ghi dữ liệu / không có nhánh SKIP / thiếu dòng bàn giao; không bắt nhầm tệp "-ghi" và màn có test HTTP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/kiem-man.mjs', import.meta.url));
const K = await import(new URL('../../../tools/kiem-man.mjs', import.meta.url).href);
function repo(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'kiem-man-'));
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
  return dir;
}
const OK_SC = "if (!x) add('1', 'SKIP'); console.log(`[claude-handoff] task=x failed=${n('FAIL')} skipped=${n('SKIP')}`);";

test('repo thật đạt --check', () => {
  const r = spawnSync(process.execPath, [TOOL, '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /mới 0 — ĐẠT/);
});

test('bắt: màn chỉ có test call giả (L-62), màn không có test; self-check ghi / thiếu SKIP / thiếu dòng bàn giao', () => {
  const root = repo({
    'packages/web-shell/src/a.tsx': 'export function AScreen() {}\nexport function BScreen() {}\nexport function helper() {}',
    'packages/web-shell/test/a.test.mjs': "render(h(AScreen, { call: async () => ({}) }));",
    'docs/tools/x.selfcheck.js': "await fetch('/api', { method: 'POST' }); console.log('[claude-handoff] failed=0');",
  });
  const r = K.scan(root).found.map((f) => `${f.rule} ${f.where}: ${f.what}`);
  assert.ok(r.some((x) => /KG-1\.man-http packages\/web-shell: AScreen: chỉ có test không qua HTTP \(a\.test\.mjs\)/.test(x)), r.join('\n'));
  assert.ok(r.some((x) => /KG-1\.man-http packages\/web-shell: BScreen: không có test/.test(x)));
  assert.ok(!r.some((x) => /helper/.test(x)), 'chỉ xét hàm *Screen');
  assert.ok(r.some((x) => /KG-2\.self-check docs\/tools\/x\.selfcheck\.js: ghi dữ liệu \(method: 'POST'\)/.test(x)));
  assert.ok(r.some((x) => /không có nhánh SKIP/.test(x)) && r.some((x) => /thiếu dòng \[claude-handoff\]/.test(x)));
  const cli = spawnSync(process.execPath, [TOOL, '--goc', root, '--no', path.join(root, 'no.json'), '--check'], { encoding: 'utf8' });
  assert.equal(cli.status, 1); assert.match(cli.stdout, /KHÔNG ĐẠT/);
});

test('không bắt nhầm: màn có test qua HTTP, self-check đúng khuôn, tệp thử ghi tên "-ghi"', () => {
  const root = repo({
    'packages/web-shell/src/a.tsx': 'export function AScreen() {}',
    'packages/web-shell/test/a-http.test.mjs': "const built = await buildViDuApp(); const call = createHttpCall(built.routes); render(h(AScreen, { call }));",
    'docs/tools/x.selfcheck.js': OK_SC,
    'docs/tools/y-ghi.selfcheck.js': `await fetch('/api', { method: 'POST' }); ${OK_SC}`,
  });
  assert.deepEqual(K.scan(root).found, []);
});
