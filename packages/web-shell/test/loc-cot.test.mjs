// [2026-12-09 10:22 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 — lọc ở tiêu đề cột (PHASE-005 · 42, chủ chốt 2026-12-04): cột có trong `filters` có nút phễu ở tiêu đề,
//   mở ô nổi dùng CÙNG bộ phép + ô nhập với sheet lọc, ghi cùng tham số URL f.<cột>.<phép>, giữ bộ lọc cột khác; chạy thật qua HTTP.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_loc_cot');
const M = await import('../dist/model.js');
const { ListScreen, ColumnFilterPop, FilterSheet } = await import('../dist/components.js');
const { DataGrid } = await import('../dist/data-grid.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const strip = (s) => s.replace(/<!-- -->/g, '');

const meta = { key: 'm', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [{ name: 'ten', label: 'Tên', type: 'text', sort: true }, { name: 'gia', label: 'Giá', type: 'money', sort: true }, { name: 'ghi', label: 'Ghi chú', type: 'text' }],
    search: ['ten'], defaultSort: [], archived: false,
    filters: [{ name: 'ten', label: 'Tên', type: 'text', ops: ['like', 'eq'] }, { name: 'gia', label: 'Giá', type: 'money', ops: ['gte', 'lte', 'between'] }] },
  form: null, detail: null, actions: [], bulk: [], import: null, export: null };
const row = (st, f) => M.filterDraft(meta, st).find((r) => r.name === f);

test('áp nháp một cột: thay đúng cột đó, giữ cột khác (cả bộ lọc URL tay), giữ tìm + sắp, về trang đầu; rỗng ⇒ bỏ; khoảng một đầu ⇒ gte / lte', () => {
  const st = M.parseListUrl('?q=máy&sort=-gia&f.ten.like=bàn&f.gia.gte=10&cursor=c9', meta);
  const a = M.applyColumnDraft(st, { ...row(st, 'gia'), op: 'between', value: '5..20' });
  assert.deepEqual(a.filters, [{ field: 'ten', op: 'like', value: 'bàn' }, { field: 'gia', op: 'between', value: '5..20' }]);
  assert.equal(a.q, 'máy'); assert.deepEqual(a.sort, st.sort); assert.equal(a.cursor, '');
  assert.deepEqual(M.applyColumnDraft(st, { ...row(st, 'gia'), op: 'between', value: '..20' }).filters.at(-1), { field: 'gia', op: 'lte', value: '20' });
  assert.deepEqual(M.applyColumnDraft(st, { ...row(st, 'ten'), value: '' }).filters, [{ field: 'gia', op: 'gte', value: '10' }], 'ô trống ⇒ bỏ');
  const c = M.clearColumnFilter({ ...st, filters: [...st.filters, { field: 'gia', op: 'lte', value: '99' }] }, 'gia');
  assert.deepEqual(c.filters, [{ field: 'ten', op: 'like', value: 'bàn' }], 'Bỏ lọc cột này: bỏ mọi phép của cột');
  assert.equal(c.cursor, ''); assert.equal(c.q, 'máy');
  const tay = { ...st, filters: [...st.filters, { field: 'la', op: 'eq', value: '1' }] };
  assert.deepEqual(M.applyColumnDraft(tay, { ...row(st, 'ten'), value: 'ghế' }).filters.map((x) => x.field), ['gia', 'la', 'ten'], 'bộ lọc cột không có trên màn vẫn giữ');
  assert.equal(M.listUrl(a), '?q=m%C3%A1y&f.gia.between=5..20&f.ten.like=b%C3%A0n&sort=-gia', 'cùng tham số URL với sheet lọc');
});

const pop = (field, filters = []) => strip(renderToStaticMarkup(h(ColumnFilterPop, { meta, st: { q: '', filters, sort: [], cursor: '' }, field, onApply: () => {}, onClose: () => {} })));
const sheet = (filters = []) => strip(renderToStaticMarkup(h(FilterSheet, { meta, st: { q: '', filters, sort: [], cursor: '' }, onApply: () => {}, onClose: () => {} })));

test('ô nổi: cùng phép + ô nhập với sheet lọc (đọc giá trị đang lọc), id riêng, ba nút Btn; cột không lọc được ⇒ không vẽ', () => {
  const html = pop('gia', [{ field: 'gia', op: 'gte', value: '10' }]);
  assert.match(html, /^<div class="bz-flt bz-colflt" data-col="gia"><label id="bz-cflt-gia-l" for="bz-cflt-gia"><b>Giá<\/b><\/label>/);
  const opsOf = (x) => x.match(/<select aria-label="Phép so của Giá">[^]*?<\/select>/)[0];
  assert.equal(opsOf(html), opsOf(sheet([{ field: 'gia', op: 'gte', value: '10' }])), 'cùng danh sách phép, cùng phép đang chọn');
  assert.match(html, /<span class="bz-flt-range"><input id="bz-cflt-gia" type="text" aria-label="Giá từ" value="10"/);
  assert.match(html, /<footer><button type="button" data-act="clear-col" class="bz-btn bz-btn-sm">Bỏ lọc cột này<\/button><button type="button" class="bz-btn bz-btn-sm">Huỷ<\/button><button type="button" data-act="apply-col" class="bz-btn bz-btn-primary bz-btn-sm bz-primary">Áp dụng<\/button><\/footer><\/div>$/);
  assert.match(pop('ten'), /<select aria-label="Phép so của Tên"><option value="like" selected="">/);
  assert.equal(pop('ghi'), '', 'Ghi chú không có trong filters');
  for (const lang of ['vi', 'en']) for (const k of ['filter.clear_col', 'grid.col_filter']) assert.ok(SHELL_MESSAGES[lang][k], `${lang} ${k}`);
});

const rows = [{ id: '1', ten: 'Bàn', gia: 10, ghi: '' }];
const list = (search = '') => strip(renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search, onSearch: () => {}, initial: { rows, next: null } })));
const funnels = (html) => [...html.matchAll(/<button type="button" class="bz-grid-funnel( bz-on)?" data-col="([^"]+)" title="Lọc cột" aria-label="Lọc cột: ([^"]+)" aria-haspopup="dialog" aria-expanded="false">▾<\/button>/g)].map((m) => [m[2], m[3], !!m[1]]);

test('danh sách: phễu ở tiêu đề đúng các cột có trong filters; sáng khi cột đang lọc trên URL', () => {
  assert.deepEqual(funnels(list()), [['ten', 'Tên', false], ['gia', 'Giá', false]]);
  assert.deepEqual(funnels(list('?f.gia.gte=10')), [['ten', 'Tên', false], ['gia', 'Giá', true]]);
});

test('DataGrid chế độ máy chủ: không đưa headerFilter ⇒ không có phễu (bảng khác không đổi)', () => {
  const g = (hf) => renderToStaticMarkup(h(DataGrid, { rows, rowKey: (r) => r.id, columns: [{ key: 'ten', header: 'Tên' }],
    server: { sort: [], onSort: () => {}, filters: {}, onFilter: () => {}, ...(hf ? { headerFilter: hf } : {}) } }));
  assert.ok(!/bz-grid-funnel/.test(g()));
  assert.match(g({ active: () => true, render: () => null }), /class="bz-grid-funnel bz-on" data-col="ten"/);
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP: lọc một cột ở tiêu đề ⇒ URL đọc lại sạch, lõi lọc đúng; Bỏ lọc cột này ⇒ còn bộ lọc cột kia', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  for (const [code, tu_ngay] of [['DN-0921', '2026-05-02'], ['DN-0922', '2026-05-20'], ['DN-0923', '2026-04-10']]) {
    await call('vidu.don-nghi.create', { code, nhan_vien: 'Lan', loai: 'phep-nam', tu_ngay, den_ngay: tu_ngay, so_ngay: '1' });
  }
  const man = (await call('core.meta.screens', { key: 'vidu.don-nghi' })).screens[0];
  const st0 = M.parseListUrl('', man);
  const r0 = M.filterDraft(man, st0).find((r) => r.name === 'tu_ngay');
  assert.ok(r0, 'app mẫu: Từ ngày lọc được');
  const st1 = M.applyColumnDraft(st0, { ...r0, op: 'between', value: '2026-05-01..2026-05-31' });
  const back = M.parseListUrl(M.listUrl(st1), man);
  assert.deepEqual(back.dropped, []);
  const codes = async (st) => (await call(man.list.action, { ...man.list.fixed, ...M.listInput(st) })).data.map((x) => x.code).filter((c) => c.startsWith('DN-092')).sort();
  assert.deepEqual(await codes(back), ['DN-0921', 'DN-0922']);
  const st2 = M.clearColumnFilter(back, 'tu_ngay');
  assert.deepEqual(st2.filters.filter((x) => x.field === 'tu_ngay'), []);
  assert.deepEqual(await codes(st2), ['DN-0921', 'DN-0922', 'DN-0923']);
});
