// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-10 06:25 PM Johnny Chu - Chu Hoàng Anh] S046-9 #594 — DataGrid: defaultGroups, slim (gon của open-ketoan), hideCount (khongChan), columnsRef
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const G = await import('../dist/data-grid.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const grid = (props) => html(h(G.DataGrid, { rowKey: (r) => r.so, ...props }));

const COLS = [
  { key: 'so', header: 'Số', type: 'code' },
  { key: 'nhom', header: 'Nhóm' },
  { key: 'tien', header: 'Số tiền', type: 'money', sum: true },
];
const ROWS = [
  { so: 'A1', nhom: 'Máy in', tien: 100 },
  { so: 'A2', nhom: 'Máy in', tien: 200 },
  { so: 'B1', nhom: 'Bàn', tien: 50 },
];

test('mặc định không đổi: có thanh công cụ, không chân "Tổng số", dòng tổng ghi "Tổng cộng"', () => {
  const out = grid({ rows: ROWS, columns: COLS });
  assert.match(out, /class="bz-grid-tools"/);
  assert.doesNotMatch(out, /bz-grid-foot|bz-grid-slim|bz-grid-chooser-slim/);
  assert.match(out, />Tổng cộng</);
});

test('slim: bỏ thanh "số dòng · Xuất · Cột", giữ hàng lọc, dòng tổng ghi "Cộng", chân "Tổng số" dưới bảng', () => {
  const out = grid({ rows: ROWS, columns: COLS, slim: true });
  assert.match(out, /^<div class="bz-grid bz-grid-slim">/);
  assert.doesNotMatch(out, /bz-grid-tools/);
  assert.match(out, /class="bz-grid-filter"/, 'hàng ô lọc vẫn giữ');
  assert.match(out, /class="bz-grid-chooser bz-grid-chooser-slim"><\/div>/, 'chỗ neo hộp chọn cột, đóng khi chưa mở');
  assert.match(out, />Cộng</);
  assert.doesNotMatch(out, />Tổng cộng</);
  assert.match(out, /<div class="bz-grid-foot"><span>Tổng số: <b>3<\/b><\/span><\/div>/);
});

test('slim + note: ghi chú theo sau số dòng ở chân', () => {
  assert.match(grid({ rows: ROWS, columns: COLS, slim: true, note: 'theo kỳ' }), /Tổng số: <b>3<\/b><span class="bz-grid-muted"> · theo kỳ<\/span>/);
});

test('hideCount: ẩn chân "Tổng số" khi không lọc; không có slim thì không tác dụng', () => {
  assert.doesNotMatch(grid({ rows: ROWS, columns: COLS, slim: true, hideCount: true }), /bz-grid-foot/);
  assert.match(grid({ rows: ROWS, columns: COLS, hideCount: true }), /class="bz-grid-tools"/);
});

test('compact thắng slim: không thanh, không hàng lọc, không chân', () => {
  const out = grid({ rows: ROWS, columns: COLS, compact: true, slim: true });
  assert.match(out, /^<div class="bz-grid bz-grid-compact">/);
  assert.doesNotMatch(out, /bz-grid-tools|bz-grid-filter|bz-grid-foot|bz-grid-chooser/);
});

test('defaultGroups: mở bảng đã nhóm theo cột (hai dòng nhóm, ô nhóm có thẻ cột)', () => {
  const out = grid({ rows: ROWS, columns: COLS, groupable: true, defaultGroups: ['nhom'] });
  assert.equal((out.match(/class="bz-grid-grouprow"/g) ?? []).length, 2);
  assert.match(out, /class="bz-grid-chip"/);
  assert.equal((grid({ rows: ROWS, columns: COLS, groupable: true }).match(/bz-grid-grouprow/g) ?? []).length, 0);
});

test('defaultGroups bị bỏ qua ở chế độ máy chủ (máy chủ không nhóm)', () => {
  const server = { sort: [], onSort: () => {}, filters: {}, onFilter: () => {} };
  assert.doesNotMatch(grid({ rows: ROWS, columns: COLS, defaultGroups: ['nhom'], server }), /bz-grid-grouprow/);
});

test('columnsRef: bảng gắn hàm mở / đóng hộp chọn cột cho nút ngoài bảng', () => {
  const ref = { current: null };
  grid({ rows: ROWS, columns: COLS, slim: true, columnsRef: ref });
  assert.equal(typeof ref.current, 'function');
});
