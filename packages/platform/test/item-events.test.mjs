// [2026-12-06 01:19 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4d — đăng ký loại sự kiện bước (Q-UIF-10 = C). Thuần, không CSDL.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
const E = await import('../dist/core/item-events.js');
beforeEach(() => E.clearItemStepEvents());

test('đăng ký trả đúng chuỗi loại; danh sách sắp chữ cái, không trùng, gọi lại vô hại', () => {
  assert.equal(E.registerItemStepEvent('ketoan'), 'ketoan.item.stepped');
  E.registerItemStepEvent('cake'); E.registerItemStepEvent('ketoan');
  assert.deepEqual(E.listItemStepEventTypes(), ['cake.item.stepped', 'ketoan.item.stepped']);
});
test('tên module sai khuôn bị từ chối (không lọt ký tự lạ vào loại sự kiện)', () => {
  for (const bad of ['', 'K', 'ke toan', 'a.b', 'ketoan.item', 'Ketoan', 'x'.repeat(41)]) assert.throws(() => E.registerItemStepEvent(bad), /sai khuôn/, bad);
  assert.deepEqual(E.listItemStepEventTypes(), []);
});
test('danh sách trả bản sao: sửa kết quả không đổi sổ đăng ký', () => {
  E.registerItemStepEvent('ketoan'); E.listItemStepEventTypes().push('x.item.stepped');
  assert.deepEqual(E.listItemStepEventTypes(), ['ketoan.item.stepped']);
});
