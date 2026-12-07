// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 12:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3a — định dạng + mô hình bảng lưới chuyển từ open-ketoan:
//   kết quả phải giống bản đang chạy ở open-ketoan (ví dụ trong chú thích `lib/format.ts`, `DataGrid.tsx`, ca NT-BH-098).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const F = await import('../dist/format.js');
const G = await import('../dist/grid-model.js');

test('định dạng: tiền tròn đồng, đơn giá 4 số lẻ, số lượng 3 số lẻ, 0 để trống khi blankZero', () => {
  assert.equal(F.money(1234567), '1.234.567');
  assert.equal(F.money(1234.567, { decimals: true }), '1.234,57');
  assert.equal(F.money(0, { blankZero: true }), '');
  assert.equal(F.money(null), '');
  assert.equal(F.money(Number.NaN), '');
  assert.equal(F.price(506018.52), '506.018,52');
  assert.equal(F.price(1.23456), '1,2346');
  assert.equal(F.qty(2.5), '2,5');
  assert.equal(F.money(1234567, { locale: 'en-US' }), '1,234,567', 'locale đổi được');
});

test('đọc số gõ kiểu Việt: chấm hàng nghìn, phẩy thập phân; "506018.52" dán từ Excel là thập phân', () => {
  assert.equal(F.parseNum('506.018,52'), 506018.52);
  assert.equal(F.parseNum('506.019'), 506019);
  assert.equal(F.parseNum('506018.52'), 506018.52);
  assert.equal(F.parseNum('1.234.567'), 1234567);
  assert.equal(F.parseNum('-12,5'), -12.5);
  assert.equal(F.parseNum(''), null);
  assert.equal(F.parseNum('-'), null);
  assert.equal(F.parseNum('1,23456', 2), 1.23);
});

test('ngày theo giờ Việt Nam (NT-BH-098): ngày giữ nguyên; thời điểm có múi đổi sang giờ VN; không múi giữ chữ số; không phải ngày giữ chữ', () => {
  assert.equal(F.date('2026-10-05'), '05/10/2026');
  assert.equal(F.date('2026-12-03T18:00:00Z'), '04/12/2026', '18:00 UTC là 01:00 ngày hôm sau ở VN');
  assert.equal(F.dateTime('2026-12-03T18:05:00Z'), '04/12/2026 01:05');
  assert.equal(F.dateTime('2026-12-03 09:30'), '03/12/2026 09:30');
  assert.equal(F.dateTime('2026-12-03'), '03/12/2026');
  assert.equal(F.date('Quý 4'), 'Quý 4');
  assert.equal(F.date(''), '');
  assert.equal(F.dateTime('2026-12-03T18:05:00Z', { timeZone: 'UTC' }), '03/12/2026 18:05', 'đơn vị ở múi khác');
  assert.equal(F.excelDate('2026-12-03T18:05:00Z', true).toISOString(), '2026-12-04T01:05:00.000Z');
  assert.equal(F.excelDate('khong-phai-ngay'), null);
});

const COLS = [
  { key: 'so', header: 'Số' , type: 'code' },
  { key: 'khach', header: 'Khách hàng' },
  { key: 'tien', header: 'Số tiền', type: 'money', sum: true },
  { key: 'ngay', header: 'Ngày', type: 'date' },
  { key: 'xong', header: 'Đã thu', type: 'check' },
];
const ROWS = [
  { so: 'PT01', khach: 'Đà Nẵng Xanh', tien: 1500000, ngay: '2026-12-01', xong: true },
  { so: 'PT02', khach: 'Hoa Mai', tien: 250000.1, ngay: '2026-12-02', xong: false },
  { so: 'PT03', khach: 'Hoa Mai', tien: -40000, ngay: '2026-12-03', xong: true },
  { so: 'NHOM', khach: 'Nhóm', tien: 0, ngay: '', xong: false, _kind: 'group' },
];
const kind = (r) => r._kind ?? 'data';
const st = (s) => ({ ...G.EMPTY_GRID_STATE, ...s });

test('lọc theo ô: chữ không dấu; số > < = khoảng; ô tích "x" / "không"; ngày gõ dd/mm', () => {
  const keys = (s) => G.applyView(ROWS, COLS, st(s), kind).view.map(({ r }) => r.so);
  assert.deepEqual(keys({ filters: { khach: 'da nang' } }), ['PT01']);
  assert.deepEqual(keys({ filters: { tien: '>200000' } }), ['PT01', 'PT02']);
  assert.deepEqual(keys({ filters: { tien: '<0' } }), ['PT03']);
  assert.deepEqual(keys({ filters: { tien: '200.000..2.000.000' } }), ['PT01', 'PT02']);
  assert.deepEqual(keys({ filters: { xong: 'x' } }), ['PT01', 'PT03']);
  assert.deepEqual(keys({ filters: { xong: 'không' } }), ['PT02']);
  assert.deepEqual(keys({ filters: { ngay: '02/12' } }), ['PT02']);
  assert.deepEqual(keys({}), ['PT01', 'PT02', 'PT03', 'NHOM'], 'không lọc ⇒ giữ dòng nhóm');
  assert.ok(!keys({ filters: { khach: 'a' } }).includes('NHOM'), 'đang lọc ⇒ dòng nhóm ẩn');
});

test('lọc nhanh + sắp xếp + cộng tổng theo dòng ĐANG HIỆN (cộng theo xu, không sai số)', () => {
  const v = G.applyView(ROWS, COLS, st({ picks: { khach: new Set(['Hoa Mai']) }, sort: { key: 'tien', dir: -1 } }), kind);
  assert.deepEqual(v.view.map(({ r }) => r.so), ['PT02', 'PT03']);
  assert.equal(v.dataTotal, 3);
  assert.equal(G.columnSum(COLS[2], v.dataRows), 210000.1);
  assert.equal(G.columnSum({ key: 'x' }, [{ x: 0.1 }, { x: 0.2 }]), 0.3);
  assert.deepEqual(G.pickValues(ROWS, COLS[1], kind), [['Đà Nẵng Xanh', 1], ['Hoa Mai', 2]]);
  assert.deepEqual(G.pickValues(ROWS, COLS[2], kind).map(([t]) => t), ['-40.000', '250.000', '1.500.000'], 'cột số xếp theo giá trị số');
});

test('nhóm nhiều cấp: dòng tiêu đề nhóm có số dòng; nhóm thu lại ẩn con', () => {
  const view = G.applyView(ROWS, COLS, st({ groups: ['khach'] }), kind).view;
  const d = G.groupRows(view, COLS, ['khach'], new Set());
  assert.deepEqual(d.map((x) => (x.kind === 'g' ? `[${x.value}:${x.count}]` : x.r.so)), ['[Đà Nẵng Xanh:1]', 'PT01', '[Hoa Mai:2]', 'PT02', 'PT03']);
  const thu = G.groupRows(view, COLS, ['khach'], new Set(['|Hoa Mai']));
  assert.deepEqual(thu.map((x) => (x.kind === 'g' ? `[${x.value}]` : x.r.so)), ['[Đà Nẵng Xanh]', 'PT01', '[Hoa Mai]']);
  assert.equal(G.groupRows(view, COLS, [], new Set()).length, 3, 'không nhóm ⇒ phẳng');
});

test('cột: nhớ độ rộng / ẩn qua kho lưu (tiền tố cũ của app giữ được), bật lại cột ẩn sẵn, ghim trái / phải', () => {
  const mem = new Map(); const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  G.savePrefs(store, 'so-quy', { widths: { khach: 200 }, hidden: ['ngay'] }, 'ketoan.grid.');
  assert.ok(mem.has('ketoan.grid.so-quy'), 'open-ketoan giữ khoá cũ');
  const p = G.loadPrefs(store, 'so-quy', 'ketoan.grid.');
  assert.equal(G.colWidth(COLS[1], p), 200);
  assert.equal(G.colWidth(COLS[2], p), 110);
  assert.deepEqual([...G.hiddenKeys(COLS, p)], ['ngay']);
  const cols = [{ key: 'a', header: 'A', hidden: true }, { key: 'b', header: 'B' }];
  const bat = G.toggleHidden(cols, G.EMPTY_PREFS, 'a');
  assert.deepEqual(bat.hidden, ['!a']);
  assert.equal(G.hiddenKeys(cols, bat).size, 0);
  assert.deepEqual(G.loadPrefs(store, 'khong-co'), { widths: {}, hidden: [] });
  assert.deepEqual(G.loadPrefs({ getItem: () => '{hỏng' }, 'x'), { widths: {}, hidden: [] });
  const pin = G.pinOffsets([{ key: 'l', header: 'L', ghim: 'trai', width: 50 }, { key: 'm', header: 'M' }, { key: 'r1', header: 'R1', ghim: 'phai', width: 60 }, { key: 'r2', header: 'R2', ghim: 'phai', width: 70 }], G.EMPTY_PREFS);
  assert.deepEqual(Object.fromEntries(pin), { r2: { side: 'right', off: 0, edge: false }, r1: { side: 'right', off: 70, edge: true }, l: { side: 'left', off: 0, edge: true } });
});

test('xuất (chỗ cắm onExport): đúng cột đang hiện, dòng đã lọc, tiêu đề hai tầng gộp ô, dòng tổng, ô ngày là Date', () => {
  const cols = [
    { key: 'so', header: 'Số' },
    { key: 'no', header: 'Nợ', band: 'Đầu kỳ', type: 'money', sum: true },
    { key: 'co', header: 'Có', band: 'Đầu kỳ', type: 'money', sum: true },
    { key: 'ngay', header: 'Ngày', type: 'date' },
    { key: 'chon', header: '', title: 'Chọn', noExport: true },
  ];
  const rows = [{ so: 'A', no: 10, co: 0, ngay: '2026-12-01' }, { so: 'B', no: 5, co: 2, ngay: '—' }];
  const v = G.applyView(rows, cols, G.EMPTY_GRID_STATE);
  const x = G.exportSheet({ columns: cols, prefs: G.EMPTY_PREFS, view: v.view, dataRows: v.dataRows, title: 'Sổ cái', fileName: 'so-cai', today: '2026-12-08' });
  assert.equal(x.fileName, 'so-cai-2026-12-08.xlsx');
  assert.deepEqual(x.rows.slice(0, 4), [['Sổ cái'], [], ['Số', 'Đầu kỳ', 'Đầu kỳ', 'Ngày'], ['Số', 'Nợ', 'Có', 'Ngày']]);
  assert.deepEqual(x.headerRows, [2, 3]);
  assert.deepEqual(x.merges, [[2, 0, 3, 0], [2, 1, 2, 2], [2, 3, 3, 3]]);
  assert.ok(x.rows[4][3] instanceof Date);
  assert.equal(x.rows[5][3], '', 'ô "—" không xuất');
  assert.deepEqual(x.rows[6], ['Tổng cộng', 15, 2, '']);
  assert.equal(x.numFmt[3], 'dd/mm/yyyy');
  assert.equal(x.rows[2].length, 4, 'cột noExport không ra tệp');
});
