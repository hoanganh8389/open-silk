// [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — field option `sum` of defineEntity: declaration rules + the list column carries sum (core/list.ts `sums=1`).
//   Totals against PostgreSQL are covered by examples/personal-assets/test (DX-AT-04, DX-AT-07).
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
const { defineEntity, field } = await import('../dist/entity/entity.js');
const { listDefJson } = await import('../dist/core/list.js');
const base = (key, fields) => ({ key, label: 'Thử', class: 'record', storage: { table: 't_sum' }, permissions: { read: 'documents:read', write: 'documents:write' }, path: `/api/v1/${key.replace('.', '/')}`, fields });

test('sum: money / number column carries sum; other columns do not', () => {
  const e = defineEntity(base('tsum.ok', { name: field.text('Tên'), price: field.money('Giá', { sum: true }), qty: field.number('SL', { sum: true }), other: field.money('Khác') }));
  const cols = Object.fromEntries(listDefJson(e.listDef).columns.map((c) => [c.field, !!c.sum]));
  assert.deepEqual(cols, { name: false, price: true, qty: true, other: false });
});

test('sum: refused at declaration on a non-number, a sensitive field (the total would leak the masked value) or a field outside the list', () => {
  assert.throws(() => defineEntity(base('tsum.text', { name: field.text('Tên', { sum: true }) })), /sum chỉ dùng cho number \/ money/);
  assert.throws(() => defineEntity(base('tsum.sens', { luong: field.money('Lương', { sum: true, sensitive: true }) })), /sum không dùng cho trường sensitive/);
  assert.throws(() => defineEntity(base('tsum.hide', { p: field.money('Giá', { sum: true, list: false }) })), /sum cần cột trong danh sách/);
});
