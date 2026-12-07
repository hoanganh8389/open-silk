// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 12:36 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c (Q-UI-1) — bảng chế độ MÁY CHỦ và ListScreen vẽ bằng DataGrid:
//   ô lọc kiểu open-ketoan ⇔ bộ lọc lõi (chỉ op lõi khai), sắp / Shift thêm cột, tích chọn hàng loạt, dòng tổng theo bộ lọc, nhãn thẻ điện thoại;
//   ca HTTP thật: chữ gõ trong ô lọc (nhãn enum có dấu) ⇒ URL ⇒ action list của app mẫu trả đúng các dòng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_bang_may_chu');
const G = await import('../dist/grid-model.js');
const D = await import('../dist/data-grid.js');
const C = await import('../dist/components.js');
const M = await import('../dist/model.js');
const { parseNum } = await import('../dist/format.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const NUM = { name: 'gia', type: 'money', ops: ['eq', 'gt', 'gte', 'lt', 'lte', 'between'] };
const DAY = { name: 'ngay', type: 'date', ops: ['eq', 'gte', 'lte', 'between'] };
const TXT = { name: 'ten', type: 'text', ops: ['like', 'eq'] };
const ENUM = { name: 'loai', type: 'enum', ops: ['eq', 'in'], values: ['may-tinh', 'xe'], valueLabels: { 'may-tinh': 'Máy tính', xe: 'Xe' } };
const BOOL = { name: 'vip', type: 'bool', ops: ['eq'] };

test('ô lọc ⇒ bộ lọc lõi: số > < = khoảng, ngày dd/mm/yyyy, chữ ⇒ like, giá trị enum theo nhãn, ô tích; op lõi không khai ⇒ từ chối', () => {
  const f = (t, m) => G.cellToCoreFilters(t, m, parseNum);
  assert.deepEqual(f('>10.000.000', NUM), { ok: true, filters: [{ field: 'gia', op: 'gt', value: '10000000' }] });
  assert.deepEqual(f('1.000..2.500,5', NUM), { ok: true, filters: [{ field: 'gia', op: 'between', value: '1000..2500.5' }] });
  assert.deepEqual(f('<=0', NUM).filters[0].op, 'lte');
  assert.deepEqual(f('01/05/2026..31/05/2026', DAY), { ok: true, filters: [{ field: 'ngay', op: 'between', value: '2026-05-01..2026-05-31' }] });
  assert.deepEqual(f('>=2026-05-01', DAY).filters, [{ field: 'ngay', op: 'gte', value: '2026-05-01' }]);
  assert.deepEqual(f('31/02/2026', DAY), { ok: false, reason: 'value' }, 'ngày không có thật');
  assert.deepEqual(f('may', TXT), { ok: true, filters: [{ field: 'ten', op: 'like', value: 'may' }] });
  assert.deepEqual(f('máy tính', ENUM).filters, [{ field: 'loai', op: 'eq', value: 'may-tinh' }], 'gõ nhãn có dấu ⇒ giá trị');
  assert.deepEqual(f('xe', ENUM).filters[0].value, 'xe');
  assert.deepEqual(f('tàu', ENUM), { ok: false, reason: 'value' });
  assert.deepEqual(f('x', BOOL).filters, [{ field: 'vip', op: 'eq', value: 'true' }]);
  assert.deepEqual(f('không', BOOL).filters[0].value, 'false');
  assert.deepEqual(f('<>5', NUM), { ok: false, reason: 'op' }, 'lõi không khai ne');
  assert.deepEqual(f('1..9', { ...NUM, ops: ['gte', 'lte'] }).filters.map((x) => x.op), ['gte', 'lte'], 'không có between ⇒ gte + lte');
  assert.deepEqual(f('   ', NUM), { ok: true, filters: [] });
});

test('bộ lọc lõi trên URL ⇒ chữ trong ô lọc (ngược lại), để F5 / mở link ô lọc hiện đúng', () => {
  const back = (filters, m) => G.coreFiltersToCell(filters, m);
  assert.equal(back([{ field: 'gia', op: 'gt', value: '10000000' }], NUM), '>10000000');
  assert.equal(back([{ field: 'ngay', op: 'between', value: '2026-05-01..2026-05-31' }], DAY), '01/05/2026..31/05/2026');
  assert.equal(back([{ field: 'ngay', op: 'gte', value: '2026-05-01' }, { field: 'ngay', op: 'lte', value: '2026-05-31' }], DAY), '01/05/2026..31/05/2026');
  assert.equal(back([{ field: 'loai', op: 'eq', value: 'xe' }], ENUM), 'Xe');
  assert.equal(back([{ field: 'vip', op: 'eq', value: 'true' }], BOOL), 'Có');
  assert.equal(back([{ field: 'ten', op: 'like', value: 'may' }], TXT), 'may');
  assert.equal(back([], TXT), '');
  for (const [t, m] of [['>10000000', NUM], ['01/05/2026..31/05/2026', DAY], ['may', TXT]]) assert.equal(back(G.cellToCoreFilters(t, m, parseNum).filters, m), t, `đi về giữ nguyên: ${t}`);
});

const COLS = [{ key: 'code', header: 'Mã', type: 'code' }, { key: 'name', header: 'Tên', noSort: true }, { key: 'amount', header: 'Tiền', type: 'money', footer: '999' }];
const ROWS = [{ id: '1', code: 'A', name: 'x', amount: 5 }, { id: '2', code: 'B', name: 'y', amount: 7 }];
const server = (o = {}) => ({ sort: [{ key: 'code', dir: 'asc' }, { key: 'amount', dir: 'desc' }], onSort() {}, filters: { code: 'A' }, onFilter() {}, filterable: (k) => k !== 'name', ...o });

test('DataGrid chế độ máy chủ: tiêu đề là nút sắp + mũi tên thứ tự; không phễu, không nhóm; ô lọc lấy chữ từ URL; đếm "đã tải"; tổng do app đưa', () => {
  const out = html(h(D.DataGrid, { rows: ROWS, columns: COLS, rowKey: (r) => r.id, server: server(), groupable: true, footerRowClassName: 'bz-sum-row', footerLabel: 'Tổng theo bộ lọc' }));
  assert.match(out, /aria-sort="ascending"[^>]*>(?:<[^>]*>)*?<button type="button" class="bz-grid-sort"[^>]*>Mã ↑1<\/button>/);
  assert.match(out, /aria-sort="descending"[^>]*><button type="button" class="bz-grid-sort"[^>]*>Tiền ↓2<\/button>/);
  assert.ok(!/<button[^>]*>Tên/.test(out), 'cột không sắp ⇒ chữ trơn');
  assert.ok(!/bz-grid-funnel|bz-grid-groupby/.test(out), 'chỉ có trang đã tải ⇒ không lọc nhanh / nhóm tại chỗ');
  assert.match(out, /aria-label="Lọc: Mã" title="Gõ rồi nhấn Enter để lọc"[^>]*value="A"/);
  assert.ok(!/aria-label="Lọc: Tên"/.test(out), 'trường lõi không cho lọc ⇒ không có ô');
  assert.match(out, /Đã tải 2 dòng/);
  assert.match(out, /<tfoot><tr class="bz-sum-row"><td class="bz-mono">Tổng theo bộ lọc<\/td><td><\/td><td class="bz-num" data-l="Tiền">999<\/td>/);
  assert.match(out, /<td data-col="code" class="bz-mono" data-l="Mã">B<\/td>/, 'máy chủ đã sắp: giữ đúng thứ tự trả về, không sắp lại');
  const bad = html(h(D.DataGrid, { rows: ROWS, columns: COLS, rowKey: (r) => r.id, server: server({ filterErrors: { code: 'Không đọc được giá trị lọc' } }) }));
  assert.match(bad, /aria-invalid="true" title="Không đọc được giá trị lọc"/);
});

test('tích chọn hàng loạt: cột đầu có ô tích theo id, ô trống ở tiêu đề / hàng lọc / dòng tổng', () => {
  const out = html(h(D.DataGrid, { rows: ROWS, columns: COLS, rowKey: (r) => r.id, server: server(), selection: { ids: ['2'], onChange() {}, label: (id) => `Chọn ${id}` } }));
  assert.match(out, /<colgroup><col class="bz-grid-selcol"\/>/);
  assert.match(out, /<tr><th scope="col" class="bz-grid-sel"><\/th>/);
  assert.match(out, /<tr class="bz-grid-filter"><th class="bz-grid-sel"><\/th>/);
  assert.match(out, /<td class="bz-grid-sel"><input type="checkbox" aria-label="Chọn 1"\/><\/td>/);
  assert.match(out, /<td class="bz-grid-sel"><input type="checkbox" aria-label="Chọn 2" checked=""\/><\/td>/);
  assert.match(out, /<tfoot><tr><td class="bz-grid-sel"><\/td>/);
});

const META = { key: 'x.y', entity: 'x.y', class: 'record', label: 'Mục', views: ['list'],
  list: { action: 'x.y.list', columns: [{ name: 'code', label: 'Mã', type: 'code', sort: true }, { name: 'loai', label: 'Loại', type: 'enum', valueLabels: { xe: 'Xe' } }, { name: 'amount', label: 'Tiền', type: 'money', sum: true }],
    search: [], filters: [{ name: 'loai', label: 'Loại', type: 'enum', ops: ['eq'], values: ['xe'], valueLabels: { xe: 'Xe' } }], defaultSort: [], archived: false },
  form: { fields: [{ name: 'amount', kind: 'money', label: 'Tiền', scale: 0 }] }, detail: null, actions: [], bulk: [{ id: 'x.y.xoa', label: 'Xoá' }], import: null, export: null };

test('ListScreen vẽ bằng DataGrid: lớp bz-col-<kiểu> + nhãn thẻ, ô lọc hiện bộ lọc trên URL, sắp từ URL, tích chọn khi có thao tác hàng loạt', () => {
  const out = html(h(C.ListScreen, { meta: META, call: async () => ({}), search: 'f.loai.eq=xe&sort=-code', onSearch() {}, initial: { rows: [{ id: '1', code: 'A', loai: 'xe', amount: 10 }], sums: { amount: 10 } } }));
  assert.match(out, /<section class="bz-list" aria-label="Mục">/);
  assert.match(out, /<div class="bz-grid">/);
  assert.match(out, /class="bz-col-enum" data-l="Loại">Xe<\/td>/);
  assert.match(out, /aria-label="Lọc: Loại"[^>]*value="Xe"/);
  assert.match(out, /aria-sort="descending"[^>]*><button type="button" class="bz-grid-sort"[^>]*>Mã ↓<\/button>/);
  assert.match(out, /aria-label="Chọn 1"/);
  assert.match(out, /<tr class="bz-sum-row">/);
  assert.match(out, /data-l="Tiền">10<\/td><\/tr><\/tfoot>/);
});

// ---- qua HTTP thật (cần TEST_DATABASE_URL) ----
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: gõ ô lọc như người dùng (nhãn có dấu) ⇒ URL ⇒ action list của app mẫu trả đúng dòng; hai cột lọc cùng lúc', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const meta = (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0];
  for (const [code, loai, trang_thai] of [['TS-9101', 'may-tinh', 'dang-dung'], ['TS-9102', 'xe', 'sua-chua'], ['TS-9103', 'may-tinh', 'sua-chua']])
    await call('vidu.tai-san.create', { code, name: `Mục ${code}`, loai, trang_thai, ngay_mua: '2026-05-02', nguyen_gia: '1000000' });
  let st = M.parseListUrl('', meta);
  const type = async (field, text) => {
    const fm = meta.list.filters.find((x) => x.name === field);
    assert.ok(fm, `màn mẫu có bộ lọc ${field}`);
    const r = G.cellToCoreFilters(text, fm, parseNum);
    assert.ok(r.ok, `đọc được "${text}" (${JSON.stringify(r)})`);
    st = M.parseListUrl(M.listUrl({ ...st, cursor: '', filters: [...st.filters.filter((x) => x.field !== field), ...r.filters] }), meta);
    assert.equal(G.coreFiltersToCell(st.filters, fm), G.coreFiltersToCell(r.filters, fm), 'URL giữ đúng bộ lọc (F5 ô lọc hiện lại đúng)');
    const res = await call(meta.list.action, { ...meta.list.fixed, ...M.listInput(st) });
    return res.data.map((x) => x.code).filter((c) => c.startsWith('TS-91')).sort();
  };
  assert.deepEqual(await type('loai', 'máy tính'), ['TS-9101', 'TS-9103']);
  assert.deepEqual(await type('trang_thai', 'sửa chữa'), ['TS-9103'], 'hai cột lọc cùng lúc');
  assert.deepEqual(await type('loai', 'xe cộ'), ['TS-9102'], 'đổi giá trị một cột, giữ cột kia');
  assert.deepEqual(await type('loai', ''), ['TS-9102', 'TS-9103'], 'xoá ô lọc ⇒ bỏ bộ lọc cột đó, cột kia còn');
});
