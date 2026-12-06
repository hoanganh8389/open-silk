// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — màn danh sách trường tuỳ biến theo loại (bảng + xuất + nhập hàng loạt): đọc tệp nhập, lỗi theo dòng, ô trống, thiếu bắt buộc, không tiền.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const M = await import('../dist/item-fields-model.js');
const { ItemFieldsTable } = await import('../dist/item-fields.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const COLS = [{ name: 'brand', label: 'Hãng', kind: 'text', required: true }, { name: 'power_w', label: 'Công suất (W)', kind: 'number', required: false }, { name: 'fragile', label: 'Dễ vỡ', kind: 'bool', required: false }];
const ROWS = [
  { item_id: '01A', code: 'TF-1', name: 'Kệ A', status: 'active', type_version: 1, values: { brand: 'Hòa Phát', power_w: '12.5', fragile: true } },
  { item_id: '01B', code: 'TF-2', name: 'Kệ B', status: 'active', type_version: 1, values: { brand: null, power_w: null, fragile: false } },
  { item_id: '01C', code: 'TF-3', name: 'Kệ C', status: 'retired', type_version: 1, values: { brand: 'X', power_w: null, fragile: null } },
];
const T = (o = {}) => ({ type_key: 'retail.display_equipment', type_version: 1, columns: COLS, rows: ROWS, next_cursor: null, ...o });
const show = (props) => html(h(ItemFieldsTable, { call: async () => ({}), typeKey: 'retail.display_equipment', ...props }));

test('ô: bool Có / Không, chưa nhập = rỗng (không "false" / "0" giả); thiếu bắt buộc; tóm tắt nói "theo mục đã tải" khi còn trang', () => {
  assert.deepEqual([M.cellText(true, 'bool'), M.cellText(false, 'bool'), M.cellText(null, 'text'), M.cellText('7', 'number'), M.cellText(undefined, 'bool')], ['Có', 'Không', '', '7', '']);
  assert.deepEqual(M.missingRequired(ROWS[1], COLS), ['brand']); assert.deepEqual(M.missingRequired(ROWS[0], COLS), []);
  assert.deepEqual(M.tableSummary(T()), { rows: 3, incomplete: 1, more: false });
  assert.equal(M.tableSummary(T({ next_cursor: 'c' })).more, true);
});

test('đọc tệp nhập: TAB (dán Excel) / dấu phẩy / chấm phẩy; ngoặc kép; BOM; tiêu đề khớp nhãn hoặc tên, bỏ dấu *; ô trống bỏ qua; dòng không mã bỏ', () => {
  const tab = M.parseImportText('Mã *\tTên\tHãng *\tCông suất (W)\tDễ vỡ\nTF-1\tKệ A\tXuân Hòa\t3.5\ttrue\nTF-2\tKệ B\tHòa Phát\t\t\n\n\tKhông mã\tx\t1\t', COLS);
  assert.deepEqual(tab.rows, [{ code: 'TF-1', values: { brand: 'Xuân Hòa', power_w: '3.5', fragile: 'true' } }, { code: 'TF-2', values: { brand: 'Hòa Phát' } }]); assert.deepEqual(tab.problems, []);
  const csv = M.parseImportText('﻿ma,brand\r\nTF-1,"Hòa, Phát"\r\nTF-2,"nói ""vui"""\r\n', COLS);
  assert.deepEqual(csv.rows.map((r) => r.values.brand), ['Hòa, Phát', 'nói "vui"']);
  assert.deepEqual(M.parseImportText('Mã;Hãng\nTF-1;A', COLS).rows, [{ code: 'TF-1', values: { brand: 'A' } }]);
});

test('đọc tệp nhập: thiếu cột Mã ⇒ không đọc; tiêu đề lạ báo (không im lặng); quá 500 dòng ⇒ báo và cắt; tệp trống', () => {
  assert.equal(M.parseImportText('Hãng\nA', COLS).rows.length, 0); assert.match(M.parseImportText('Hãng\nA', COLS).problems[0], /Thiếu cột "Mã"/);
  const odd = M.parseImportText('Mã,Hãng,Giá\nTF-1,A,5', COLS); assert.deepEqual(odd.rows[0].values, { brand: 'A' }); assert.match(odd.problems[0], /"Giá" không phải trường/);
  assert.match(M.parseImportText('Mã,Cột lạ\nTF-1,x', COLS).problems.join('|'), /Không có cột trường nào khớp/);
  const big = M.parseImportText(['Mã,Hãng', ...Array.from({ length: 501 }, (_, i) => `S${i},A`)].join('\n'), COLS);
  assert.equal(big.rows.length, 500); assert.match(big.problems.at(-1), /tối đa 500/);
  assert.match(M.parseImportText('', COLS).problems[0], /trống/);
});

test('kết quả chạy thử: chỉ cho Ghi khi KHÔNG lỗi và có dòng; lỗi theo dòng có mã, nhãn trường, lý do', () => {
  assert.deepEqual(M.importOutcome({ ok: 2, errors: [], written: false }), { canWrite: true, line: 'Chạy thử đạt: 2 mặt hàng sẽ được cập nhật.' });
  assert.equal(M.importOutcome({ ok: 0, errors: [], written: false }).canWrite, false);
  const bad = M.importOutcome({ ok: 1, errors: [{ row: 2, code: 'TF-9', field: 'brand', reason: 'FIELD_INVALID', message: 'Hãng: quá dài' }], written: false });
  assert.equal(bad.canWrite, false); assert.match(bad.line, /chưa ghi dòng nào/);
  assert.equal(M.importOutcome({ ok: 2, errors: [], written: true }).line, 'Đã ghi 2 mặt hàng.');
  assert.equal(M.importErrorLine({ row: 2, code: 'TF-9', field: 'brand', reason: 'FIELD_INVALID', message: 'Hãng: quá dài' }, COLS), 'Dòng dữ liệu 2 · TF-9 · Hãng · Giá trị không hợp lệ — Hãng: quá dài');
  assert.equal(M.importErrorLine({ row: 1, code: null, field: null, reason: 'LẠ', message: 'thông điệp máy chủ' }, COLS), 'Dòng dữ liệu 1 · thông điệp máy chủ');
});

test('màn: bảng đủ cột, nhãn bắt buộc, "thiếu" ở ô bắt buộc trống, bool Có/Không, đã ngừng, hết trang, nút xuất / nhập; không tiền', () => {
  const out = show({ initial: T(), onDownload() {}, onOpenItem() {} });
  assert.match(out, /Trường tuỳ biến/); assert.match(out, /Hãng \*/); assert.match(out, />Công suất \(W\)</); assert.match(out, /Hòa Phát/); assert.match(out, />Có</); assert.match(out, />Không</);
  assert.match(out, /role="note">thiếu</); assert.match(out, /đã ngừng/); assert.match(out, /Đã hết — 3 mặt hàng/); assert.match(out, /Xuất \.xlsx/); assert.match(out, /Nhập hàng loạt/);
  assert.doesNotMatch(out, /Tải thêm/); assert.doesNotMatch(out, /\b(giá|đơn giá|thành tiền|VND)\b/i);
  assert.equal((out.match(/data-incomplete="true"/g) ?? []).length, 1, 'đúng một dòng thiếu bắt buộc được đánh dấu');
});

test('màn: còn trang ⇒ "Tải thêm" + nói theo mục đã tải; không quyền ghi ⇒ nhập hàng loạt khoá kèm lý do; rỗng và đang tải đúng trạng thái; xuất khoá khi app chưa gắn tải tệp', () => {
  const more = show({ initial: T({ next_cursor: 'c2' }) });
  assert.match(more, /Tải thêm/); assert.match(more, /theo các mục đã tải/); assert.match(more, /still|còn trang chưa tải/);
  const ro = show({ initial: T(), canImport: false });
  assert.match(ro, /Nhập hàng loạt — chưa có quyền/); assert.doesNotMatch(ro, /⬆ Nhập hàng loạt/);
  assert.match(show({ initial: T({ rows: [] }) }), /Chưa có mặt hàng nào thuộc loại này/);
  assert.match(show({}), /Đang đọc danh sách/);
  assert.match(show({ initial: T() }), /<button[^>]*disabled[^>]*>⬇ Xuất \.xlsx/, 'không onDownload ⇒ nút xuất khoá');
});
