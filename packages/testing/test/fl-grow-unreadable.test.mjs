// [2026-12-21 06:45 PM Johnny Chu - Chu Hoàng Anh] FL-GROW — mất repo / ref: báo `not_measured` có lý do, không ném lỗi thô, không ghi lịch sử, không biến thành số 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const TOOL = new URL('../../../tools/kiem-loi-da-gap.mjs', import.meta.url);
const HISTORY = new URL('../../../docs/trust/failure-ledger-growth.jsonl', import.meta.url);
const run = (...a) => spawnSync(process.execPath, [TOOL.pathname.replace(/^\/([A-Za-z]:)/, '$1'), ...a], { encoding: 'utf8' });

test('FL-GROW: ref không đọc được ⇒ thoát 3, ngày đó not_measured + lý do, lịch sử không đổi', () => {
  const before = existsSync(HISTORY) ? readFileSync(HISTORY, 'utf8') : null;
  const r = run('--tang-truong', '--ref', 'origin/khong-co-that', '--json', '--ghi-lich-su');
  assert.equal(r.status, 3, r.stderr);
  const [snap] = JSON.parse(r.stdout);
  assert.equal(snap.status, 'not_measured');
  assert.equal(snap.unreadable, true);
  assert.match(snap.reason, /không đọc được/);
  assert.equal(snap.metrics, undefined, 'không được có số liệu (kể cả 0) khi không đo được');
  assert.doesNotMatch(r.stderr, /at .*kiem-loi-da-gap\.mjs:\d+/, 'không để lộ stack thô');
  assert.equal(existsSync(HISTORY) ? readFileSync(HISTORY, 'utf8') : null, before, 'lịch sử không được ghi');
});
