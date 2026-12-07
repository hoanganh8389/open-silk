// [2026-12-02 06:44 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 — "★ Bộ lọc của tôi" / "💾 Lưu bộ lọc" (mockup f1, f16): phần thuần, vẽ, và chạy thật qua HTTP
//   trên core.me.meta (khoá json app mẫu khai): lưu ⇒ đọc lại ⇒ trùng bộ lọc đang xem; khoá chưa khai ⇒ lõi từ chối. Cô lập theo người do lõi kiểm (platform user-meta.test.mjs), tệp này không kiểm lại.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_bo_loc_cua_toi');
const V = await import('../dist/saved-views-model.js');
const { SavedViews, ListScreen } = await import('../dist/components.js');

const meta = { key: 'vidu.tai-san', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [{ name: 'loai', label: 'Loại', type: 'enum', sort: true }], search: ['loai'], defaultSort: [], archived: false,
    filters: [{ name: 'loai', label: 'Loại', type: 'enum', ops: ['eq', 'in'], values: ['may-tinh', 'xe'] }] },
  form: null, detail: null, actions: [], bulk: [], import: null, export: null };

test('thuần: lưu / thay cùng tên / bỏ; tên rỗng, quá dài, quá 20 ⇒ lỗi có cách sửa; giá trị hỏng ⇒ rỗng; so bộ lọc bỏ thứ tự và con trỏ trang', () => {
  let r = V.withView(undefined, meta.key, ' Máy tính ', 'f.loai.in=may-tinh');
  assert.deepEqual(r.value, { 'vidu.tai-san': { views: [{ name: 'Máy tính', search: 'f.loai.in=may-tinh' }] } });
  r = V.withView(r.value, meta.key, 'máy TÍNH', 'f.loai.eq=xe');
  assert.deepEqual(V.savedViewsOf(r.value, meta.key), [{ name: 'máy TÍNH', search: 'f.loai.eq=xe' }], 'cùng tên (không phân biệt hoa thường) ⇒ thay');
  assert.match(V.withView(r.value, meta.key, '  ', 'x').error, /chưa có — Cách sửa/);
  assert.match(V.withView(r.value, meta.key, 'x'.repeat(61), 'x').error, /dài quá 60/);
  let full = undefined; for (let i = 0; i < 20; i++) full = V.withView(full, meta.key, `b${i}`, '').value;
  assert.match(V.withView(full, meta.key, 'b20', '').error, /Đã có 20 bộ lọc/, 'quá trần ⇒ báo, không bỏ âm thầm bộ lọc cũ');
  assert.equal(V.withView(full, meta.key, 'B3', 'q=x').value[meta.key].views.length, 20, 'thay cùng tên vẫn được khi đủ 20');
  assert.deepEqual(V.savedViewsOf(V.withoutView(r.value, meta.key, 'máy TÍNH'), meta.key), []);
  assert.deepEqual(V.savedViewsOf({ 'vidu.tai-san': { views: 'hỏng' } }, meta.key), []);
  assert.deepEqual(V.savedViewsOf('hỏng', meta.key), []);
  assert.equal(V.normSearch('?sort=-loai&q=a&f.loai.in=xe&cursor=c9', meta), V.normSearch('f.loai.in=xe&q=a&sort=-loai', meta));
  assert.equal(V.currentView([{ name: 'X', search: 'f.loai.in=xe' }], '?f.loai.in=xe&cursor=c2', meta).name, 'X');
});

test('vẽ: nút nằm trong hàng chip, có tên bộ lọc trùng; không truyền viewsKey ⇒ không có', () => {
  const html = renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [] }, viewsKey: 'vidu.bo_loc' }));
  assert.match(html, /<div class="bz-chips">.*<span class="bz-views"><button type="button" class="bz-views-btn" aria-haspopup="true" aria-expanded="false" disabled="">★ Bộ lọc …/s, 'đang tải ⇒ khoá nút'); // [2026-12-03 07:22 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — có phần dùng chung ⇒ nhãn "★ Bộ lọc"
  assert.ok(!/bz-views/.test(renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [] } }))));
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP (core.me.meta): lưu ⇒ đọc lại đúng; trùng bộ lọc đang xem; khoá chưa khai ⇒ lõi từ chối', { skip }, async () => {
  const { VIEWS_KEY } = await import('../../../examples/app.mjs');
  const { createHttpCall } = await import('../dist/action-client.js');
  const M = await import('../dist/model.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  const man = (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0];
  const dangXem = M.listUrl(M.applyFilterDraft(M.parseListUrl('', man), M.filterDraft(man, M.parseListUrl('', man)).map((r) => (r.name === 'loai' ? { ...r, value: 'xe' } : r))));
  const v = V.withView(undefined, man.key, 'Xe cộ', V.normSearch(dangXem, man));
  await call('core.me.meta.set', { key: VIEWS_KEY, value: v.value });
  const doc = (await call('core.me.meta.list', { prefix: VIEWS_KEY })).values[VIEWS_KEY];
  const views = V.savedViewsOf(doc, man.key);
  assert.deepEqual(views.map((x) => x.name), ['Xe cộ']);
  assert.equal(V.currentView(views, dangXem, man)?.name, 'Xe cộ', 'đọc lại trùng bộ lọc đang xem');
  const r = await call(man.list.action, { ...M.listInput(M.parseListUrl(views[0].search, man)) });
  assert.ok(Array.isArray(r.data), 'chuỗi đã lưu chạy được với action danh sách');
  await assert.rejects(call('core.me.meta.set', { key: 'vidu.khoa_chua_khai', value: {} }), (e) => e.code === 'VALIDATION_ERROR', 'khoá chưa khai ⇒ từ chối');
});
