// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 12:26 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3b — vẽ DataGrid của lõi (cùng props open-ketoan): công cụ, hàng lọc, ô theo kiểu,
//   dòng tổng, hai tầng, ghim, gọn, xuất qua chỗ cắm, chỉ vẽ phần đang thấy khi dài, chữ theo ngôn ngữ, CSS chỉ token. Lọc / sắp / nhóm: test ở bang-luoi-mo-hinh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const G = await import('../dist/data-grid.js');
const W = await import('../dist/index.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const grid = (props) => html(h(G.DataGrid, { rowKey: (r) => r.so, ...props }));

const COLS = [
  { key: 'so', header: 'Số', type: 'code' },
  { key: 'khach', header: 'Khách hàng' },
  { key: 'tien', header: 'Số tiền', type: 'money', sum: true },
  { key: 'sl', header: 'SL', type: 'qty', sum: true },
  { key: 'ngay', header: 'Ngày', type: 'date' },
  { key: 'xong', header: 'Đã thu', type: 'check' },
];
const ROWS = [
  { so: 'PT01', khach: 'Hoa Mai', tien: 1500000, sl: 1.5, ngay: '2026-12-01', xong: true },
  { so: 'PT02', khach: '—', tien: -40000, sl: 0, ngay: '2026-12-03T18:00:00Z', xong: false },
];

test('vẽ: thanh công cụ (số dòng, Cột), hàng lọc theo kiểu cột, ô định dạng đúng, dòng tổng cộng theo dòng đang hiện', () => {
  const out = grid({ rows: ROWS, columns: COLS });
  assert.match(out, /^<div class="bz-grid">/);
  assert.match(out, /<span class="bz-grid-count">2 dòng<\/span>/);
  assert.match(out, />Cột<\/button>/);
  assert.ok(!/Xuất Excel/.test(out), 'không cắm onExport ⇒ không có nút Xuất');
  assert.match(out, /placeholder="&gt;, &lt;, =…" class="bz-num"/);
  assert.match(out, /aria-label="Lọc: Khách hàng"/);
  assert.match(out, /<td data-col="so" class="bz-mono" data-l="Số">PT01<\/td>/);
  assert.match(out, /<td data-col="tien" class="bz-num" data-l="Số tiền"><span>1\.500\.000<\/span><\/td>/);
  assert.match(out, /<span class="bz-neg">-40\.000<\/span>/, 'số âm tô màu');
  assert.match(out, /<td data-col="khach" data-l="Khách hàng"><\/td>/, 'ô "—" để trống');
  assert.match(out, /<td data-col="ngay" data-l="Ngày">04\/12\/2026<\/td>/, 'thời điểm UTC ⇒ ngày giờ VN');
  assert.match(out, /type="checkbox" class="bz-grid-check" readonly="" tabindex="-1" aria-label="Có" checked=""/);
  assert.match(out, /<tfoot><tr><td class="bz-mono">Tổng cộng<\/td>/);
  assert.match(out, /<td class="bz-num" data-l="Số tiền"><span>1\.460\.000<\/span><\/td><td class="bz-num" data-l="SL">1,5<\/td>/);
});

test('rỗng: câu mặc định hoặc emptyText; gọn (compact) bỏ thanh công cụ và hàng lọc; footerLabel=false bỏ dòng tổng', () => {
  assert.match(grid({ rows: [], columns: COLS }), /<td colSpan="6" class="bz-grid-empty">Không tìm thấy bản ghi nào thỏa mãn điều kiện<\/td>/);
  assert.match(grid({ rows: [], columns: COLS, emptyText: 'Chưa có phiếu thu' }), /Chưa có phiếu thu/);
  const gon = grid({ rows: ROWS, columns: COLS, compact: true });
  assert.match(gon, /class="bz-grid bz-grid-compact"/);
  assert.ok(!/bz-grid-tools|bz-grid-filter/.test(gon));
  assert.ok(!/<tfoot>/.test(grid({ rows: ROWS, columns: COLS, footerLabel: false })));
});

test('hai tầng, cột ghim, dòng đầu / cuối, dòng nhóm, cột ẩn sẵn, nhóm kéo thả', () => {
  const cols = [
    { key: 'tk', header: 'TK', ghim: 'trai', width: 60 },
    { key: 'no', header: 'Nợ', band: 'Đầu kỳ', type: 'money' },
    { key: 'co', header: 'Có', band: 'Đầu kỳ', type: 'money' },
    { key: 'ghi', header: 'Ghi chú', hidden: true },
    { key: 'cn', header: 'Chức năng', ghim: 'phai', width: 90, noFilter: true, render: () => h('button', null, 'Sửa') },
  ];
  const rows = [{ tk: '111', no: 5, co: 0 }, { tk: 'NHOM', kind: 'group' }];
  const out = html(h(G.DataGrid, { rows, columns: cols, rowKey: (r) => r.tk, rowKind: (r) => r.kind ?? 'data', groupLabel: (r) => `Nhóm ${r.tk}`, groupable: true,
    topRows: [{ key: 'dk', label: 'Số dư đầu kỳ', cells: { no: '9' } }], bottomRows: [{ key: 'ck', label: 'Số dư cuối kỳ', cells: { co: '3' } }] }));
  assert.match(out, /<tr class="bz-grid-bands"><th class="bz-band bz-band-empty"><\/th><th colSpan="2" class="bz-band">Đầu kỳ<\/th>/);
  assert.match(out, /class="bz-grid-pin bz-grid-pin-left bz-grid-pin-edge" style="left:0"/);
  assert.match(out, /class="bz-grid-pin bz-grid-pin-right bz-grid-pin-edge" style="right:0"/);
  assert.match(out, /bz-grid-resize bz-grid-resize-left/, 'cột ghim phải kéo giãn ở mép trái');
  assert.ok(!/Ghi chú<button/.test(out), 'cột hidden ẩn sẵn');
  assert.match(out, /<tr class="bz-grid-grouped"><td class="bz-grid-pin bz-grid-pin-left bz-grid-pin-edge" style="left:0">Số dư đầu kỳ<\/td><td class="bz-num">9<\/td>/);
  assert.match(out, /<td colSpan="4">Nhóm NHOM<\/td>/);
  assert.match(out, /Số dư cuối kỳ/);
  assert.match(out, /Kéo một cột vào đây để nhóm theo cột đó/);
  assert.match(out, /draggable="true"/);
});

test('xuất qua chỗ cắm onExport: nút hiện; exportRef gọi được và đưa đúng phần đang thấy; viewRef nhận các dòng', async () => {
  assert.match(grid({ rows: ROWS, columns: COLS, onExport() {} }), />Xuất Excel<\/button>/);
  const all = grid({ rows: ROWS, columns: COLS, onExport() {}, onExportAll() {} });
  assert.match(all, />Xuất Excel cả kỳ<\/button>/);
  assert.match(all, />Xuất trang này<\/button>/);
  const nhan = []; const exportRef = { current: null }; const viewRef = { current: [] };
  const out = grid({ rows: ROWS, columns: COLS, onExport: (s) => nhan.push(s), exportRef, viewRef, exportName: 'phieu-thu', exportTitle: 'Phiếu thu' });
  assert.ok(!/>Xuất Excel</.test(out), 'có exportRef ⇒ app tự đặt nút ngoài bảng');
  assert.equal(viewRef.current.length, 2);
  exportRef.current();
  assert.equal(nhan.length, 1);
  assert.match(nhan[0].fileName, /^phieu-thu-\d{4}-\d{2}-\d{2}\.xlsx$/);
  assert.deepEqual(nhan[0].rows[2], ['Số', 'Khách hàng', 'Số tiền', 'SL', 'Ngày', 'Đã thu']);
  const r2 = { current: () => 1 }; grid({ rows: ROWS, columns: COLS, exportRef: r2 });
  assert.equal(r2.current, null, 'không cắm onExport ⇒ exportRef rỗng, không gọi nhầm');
});

test('bảng dài (> 400 dòng) chỉ vẽ phần đang thấy, có khoảng đệm; số dòng đếm đủ', () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({ so: `R${i}`, khach: 'x', tien: 1 }));
  const out = grid({ rows, columns: COLS.slice(0, 3) });
  const drawn = (out.match(/class="bz-grid-row"/g) ?? []).length;
  assert.ok(drawn > 0 && drawn < 200, `vẽ ${drawn} dòng`);
  assert.match(out, /class="bz-grid-spacer" style="height:/);
  assert.match(out, /1\.000 dòng/);
  assert.match(out, /<span>1\.000<\/span>/, 'tổng vẫn tính trên đủ 1000 dòng');
});

test('chữ theo ngôn ngữ; CSS chỉ đọc token và có bản in', async () => {
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(G.DataGrid, { rows: [], columns: COLS, rowKey: (r) => r.so, onExport() {} })));
  for (const w of ['0 rows', 'Columns', 'Export to Excel', 'No records match the conditions', 'Total']) assert.ok(en.includes(w), `thiếu ${w}`);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(G.DATA_GRID_CSS), 'không mã màu cứng');
  const ui = await import('../dist/ui-kit.js');
  const used = new Set([...G.DATA_GRID_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((x) => !ui.TOKEN_NAMES.includes(x)), [], 'token chưa khai');
  assert.match(G.DATA_GRID_CSS, /@media print\{\.bz-grid-tools/);
  assert.match(html(h(G.DataGridStyles)), /^<style data-bz="data-grid">/);
});
