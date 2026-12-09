// [2026-12-02 04:13 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 — "＋ Thêm lọc" / sheet "Tất cả bộ lọc" (mockup f1, f16): phần thuần, vẽ, và chạy thật qua HTTP —
//   chuỗi lọc sheet sinh ra phải được lõi nhận và lọc đúng (lõi đòi between đủ hai đầu ⇒ khoảng một đầu thành gte / lte).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_them_loc');
const M = await import('../dist/model.js');
const { FilterSheet, ListScreen } = await import('../dist/components.js');

const meta = { key: 'm', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [{ name: 'loai', label: 'Loại', type: 'enum' }], search: [], defaultSort: [], archived: false,
    filters: [
      { name: 'loai', label: 'Loại', type: 'enum', ops: ['eq', 'ne', 'in', 'nin'], values: ['may-tinh', 'xe'], valueLabels: { 'may-tinh': 'Máy tính', xe: 'Xe' } },
      { name: 'ngay', label: 'Ngày mua', type: 'date', ops: ['eq', 'gte', 'lte', 'between', 'null'] },
      { name: 'gia', label: 'Nguyên giá', type: 'money', ops: ['eq', 'gte', 'lte'] },
      { name: 'ten', label: 'Tên', type: 'text', ops: ['eq', 'prefix', 'like'] },
      { name: 'luu', label: 'Lưu trữ lúc', type: 'datetime', ops: ['null'] },
    ] },
  form: null, detail: null, actions: [], bulk: [], import: null, export: null };
const st0 = { q: 'may', filters: [], sort: [{ field: 'loai', dir: 'asc' }], cursor: 'c1' };

test('phép mặc định theo kiểu, chỉ trong ops lõi cho', () => {
  assert.deepEqual(meta.list.filters.map((f) => M.defaultOp(f.type, f.ops)), ['in', 'between', 'gte', 'like', 'null']);
});

test('nháp ⇄ áp: giữ tìm + sắp, về trang đầu; dòng rỗng bỏ; khoảng một đầu ⇒ gte / lte; gte + lte trên URL ⇒ một khoảng', () => {
  const rows = M.filterDraft(meta, st0);
  const set = (n, p) => rows.map((r) => (r.name === n ? { ...r, ...p } : r));
  let next = M.applyFilterDraft(st0, set('loai', { value: 'may-tinh,xe' }));
  assert.deepEqual(next, { q: 'may', filters: [{ field: 'loai', op: 'in', value: 'may-tinh,xe' }], sort: [{ field: 'loai', dir: 'asc' }], cursor: '' });
  next = M.applyFilterDraft(st0, set('ngay', { value: '2026-01-01..' }));
  assert.deepEqual(next.filters, [{ field: 'ngay', op: 'gte', value: '2026-01-01' }], 'khoảng một đầu ⇒ gte');
  assert.deepEqual(M.applyFilterDraft(st0, set('ngay', { value: '..2026-06-30' })).filters, [{ field: 'ngay', op: 'lte', value: '2026-06-30' }]);
  assert.deepEqual(M.applyFilterDraft(st0, set('ngay', { value: '2026-01-01..2026-06-30' })).filters, [{ field: 'ngay', op: 'between', value: '2026-01-01..2026-06-30' }]);
  assert.deepEqual(M.applyFilterDraft(st0, set('ngay', { value: '..' })).filters, [], 'khoảng rỗng ⇒ bỏ');
  const back = M.filterDraft(meta, { ...st0, filters: [{ field: 'ngay', op: 'gte', value: '2026-01-01' }, { field: 'ngay', op: 'lte', value: '2026-06-30' }] }).find((r) => r.name === 'ngay');
  assert.deepEqual([back.op, back.value], ['between', '2026-01-01..2026-06-30']);
  const url2 = M.listUrl(M.applyFilterDraft(st0, set('ten', { value: '  máy  ' })));
  assert.equal(url2, '?q=may&f.ten.like=m%C3%A1y&sort=loai', 'giá trị được cắt khoảng trắng; URL chuẩn (F5 về đúng chỗ)');
});

test('vẽ: enum là ô tích theo nhãn; ngày là từ – đến; phép so chỉ trong ops; một phép ⇒ không ô phép; nút trên danh sách', () => {
  const html = renderToStaticMarkup(h(FilterSheet, { meta, st: { ...st0, filters: [{ field: 'loai', op: 'in', value: 'xe' }] }, onApply: () => {}, onClose: () => {} }));
  assert.match(html, /aria-label="Tất cả bộ lọc"/);
  assert.match(html, /<input type="checkbox"\/>Máy tính<\/label><label><input type="checkbox" checked=""\/>Xe<\/label>/);
  assert.match(html, /aria-label="Ngày mua từ"[^>]*\/><span>–<\/span><input type="date" aria-label="Ngày mua đến"/);
  assert.ok(!/aria-label="Phép so của Lưu trữ lúc"/.test(html), 'một phép ⇒ không ô chọn phép');
  assert.match(html, /aria-label="Phép so của Nguyên giá"[^>]*><option value="eq">bằng<\/option><option value="gte" selected="">từ<\/option><option value="lte">đến<\/option><\/select>/);
  assert.match(html, />Bỏ hết lọc<\/button><button type="button" class="bz-btn">Huỷ<\/button><button type="button" class="bz-btn bz-btn-primary bz-primary">Áp dụng</);
  const list = renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [] } }));
  assert.match(list, /class="bz-chip bz-chip-add" aria-expanded="false">＋ Thêm lọc</);
  const khong = renderToStaticMarkup(h(ListScreen, { meta: { ...meta, list: { ...meta.list, filters: [] } }, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [] } }));
  assert.ok(!/Thêm lọc/.test(khong), 'màn không khai bộ lọc ⇒ không nút');
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: chuỗi lọc sheet sinh ra được lõi nhận và lọc đúng (enum in · trống / có giá trị)', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  for (const [code, loai] of [['TS-0801', 'may-tinh'], ['TS-0802', 'may-tinh'], ['TS-0803', 'xe']]) await call('vidu.tai-san.create', { code, name: `Tài sản ${code}`, loai, ngay_mua: '2026-05-01', nguyen_gia: '1000' });
  const man = (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0];
  const st = M.parseListUrl('', man);
  const rows = M.filterDraft(man, st).map((r) => (r.name === 'loai' ? { ...r, value: 'may-tinh' } : r.name === 'archived_at' ? { ...r, value: 'true' } : r));
  const next = M.applyFilterDraft(st, rows);
  assert.deepEqual(next.filters.map((f) => `${f.field}.${f.op}=${f.value}`).sort(), ['archived_at.null=true', 'loai.in=may-tinh']);
  const r = await call(man.list.action, { ...man.list.fixed, ...M.listInput(next) });
  assert.deepEqual(r.data.map((x) => x.code).sort(), ['TS-0801', 'TS-0802']);
  assert.deepEqual(M.parseListUrl(M.listUrl(next), man).dropped, [], 'URL sinh ra đọc lại không bỏ khoá nào');
});
