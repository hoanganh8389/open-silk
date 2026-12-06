// [2026-12-06 12:25 PM Johnny Chu - Chu Hoàng Anh] UIF-CANON-2 — cổng canon UIF (R-STD-UIF-17…22) chạy trên CHÍNH app này; không cần CSDL. Sổ nợ ở bizcity.uif-no.json (app mới: rỗng).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { coreRoot } from '../core.mjs';
import { toPostingRequest } from '../posting.mjs';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('cổng kiem-uif-ung-dung: 0 vi phạm mới (strict), khai báo + test đường vàng + khai sự kiện đều có', () => {
  const r = spawnSync(process.execPath, [path.join(coreRoot, 'tools', 'kiem-uif-ung-dung.mjs'), '--app', app, '--strict'], { encoding: 'utf8', env: { ...process.env, BIZCITY_PLATFORM_DIR: '' } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /AC-5\.golden-test/);
});

test('người nhận ghi sổ: rút yêu cầu từ sự kiện bước; sự kiện mang khoá tiền hoặc rỗng bị từ chối', () => {
  const ev = { id: 'ev1', subject: 'mine.d1:goods', data: { transition: 'ban', from: 'in_stock', to: 'sold', stateVerified: true, items: [{ item_id: 'I1', qty: '2', uom: 'cái', purpose: 'sale', typeKey: 'mine.goods', typeVersion: 1 }] } };
  const req = toPostingRequest(ev);
  assert.deepEqual([req.doc, req.to, req.stateVerified, req.items[0].itemId, req.eventId], ['mine.d1:goods', 'sold', true, 'I1', 'ev1']);
  assert.throws(() => toPostingRequest({ ...ev, data: { ...ev.data, amount: '10' } }), /khoá tiền/);
  assert.throws(() => toPostingRequest({ ...ev, data: { ...ev.data, items: [] } }), /không có items/);
});
