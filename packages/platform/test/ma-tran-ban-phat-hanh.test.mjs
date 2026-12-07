// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// TE-1 đợt 11 (T04/A04): ma trận app × bản lõi đã phát hành — phần thuần (chọn thẻ, đọc kết quả A04, tổng kết, vẽ bảng).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickCores, cellOfA04, summarize, render } from '../../../tools/ma-tran-ban-phat-hanh.mjs';

test('pickCores: N mới nhất + thẻ khai thêm, không trùng', () => {
  assert.deepEqual(pickCores(['v3', 'v2', 'v1'], 2), ['v3', 'v2']);
  assert.deepEqual(pickCores(['v3', 'v2', 'v1'], 1, ['v1', 'v3']), ['v3', 'v1']);
  assert.deepEqual(pickCores([], 2), []);
});
test('cellOfA04: đạt chỉ khi mã thoát 0 VÀ in "KẾT LUẬN: ĐẠT"; mã 0 mà in KHÔNG ĐẠT ⇒ FAIL (L-165)', () => {
  const ok = 'app-tren-ban-phat-hanh: 5 tệp · 16 qua · 0 trượt · 0 bỏ qua trên v1\nKẾT LUẬN: ĐẠT';
  assert.equal(cellOfA04(0, ok).status, 'PASS');
  assert.equal(cellOfA04(0, ok.replace('ĐẠT', 'KHÔNG ĐẠT')).status, 'FAIL');
  assert.equal(cellOfA04(1, ok).status, 'FAIL');
  assert.match(cellOfA04(1, 'app-tren-ban-phat-hanh: 5 tệp · 6 qua · 10 trượt · 0 bỏ qua trên v1\nKẾT LUẬN: KHÔNG ĐẠT').detail, /10 trượt/);
});
test('summarize: trượt ở bản MỚI NHẤT làm cả ma trận trượt; trượt ở bản cũ chỉ cảnh báo; SKIPPED không phải trượt', () => {
  const apps = [{ id: 'a' }, { id: 'b' }];
  const cores = ['v2', 'v1'];
  const s1 = summarize(apps, cores, { 'a@v2': { status: 'PASS' }, 'a@v1': { status: 'FAIL' }, 'b@v2': { status: 'SKIPPED' }, 'b@v1': { status: 'SKIPPED' } });
  assert.equal(s1.ok, true); assert.deepEqual(s1.warns, ['a@v1']);
  const s2 = summarize(apps, cores, { 'a@v2': { status: 'FAIL' }, 'b@v2': { status: 'PASS' } });
  assert.equal(s2.ok, false); assert.deepEqual(s2.fails, ['a@v2']);
});
test('render: bảng có đủ hàng và cột', () => {
  const t = render([{ id: 'a' }], ['v2', 'v1'], { 'a@v2': { status: 'PASS', detail: '16 qua' }, 'a@v1': { status: 'SKIPPED' } });
  assert.match(t, /\| a \| ✓ PASS \(16 qua\) \| – SKIPPED \|/);
});
