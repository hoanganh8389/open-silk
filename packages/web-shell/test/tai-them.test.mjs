// [2026-12-02 07:35 PM Johnny Chu - Chu Hoàng Anh] S007-V2-6 — "Tải thêm" nối trang sau vào danh sách (chủ chốt 2026-12-02): đúng lời gọi ListScreen gửi
//   (bộ lọc trên URL + cursor của trang trước) qua HTTP thật ⇒ hai trang nối lại đủ dòng, không trùng, vẫn đúng bộ lọc; nút chỉ hiện khi còn trang sau.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_tai_them');
const M = await import('../dist/model.js');
const { ListScreen } = await import('../dist/components.js');
const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('nút "Tải thêm" chỉ hiện khi còn trang sau; không đổi URL (không phải link)', () => {
  const meta = { key: 'm', entity: 'e', class: 'record', label: 'T', views: ['list'], list: { action: 'e.list', columns: [{ name: 'a', label: 'A', type: 'text' }], search: [], filters: [], defaultSort: [], archived: false }, form: null, detail: null, actions: [], bulk: [], import: null, export: null };
  const co = renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [{ id: '1', a: 'x' }], next: 'c1' } }));
  assert.match(co, /<button type="button" class="bz-more" aria-busy="false">Tải thêm<\/button>/);
  const het = renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [{ id: '1', a: 'x' }], next: null } }));
  assert.ok(!/Tải thêm/.test(het));
});

test('qua HTTP: trang 1 + "Tải thêm" (cursor) nối đủ dòng, không trùng, giữ bộ lọc', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  for (let i = 0; i < 53; i++) await call('vidu.tai-san.create', { code: `TS-${String(1000 + i)}`, name: `Tài sản ${i}`, loai: 'xe', ngay_mua: '2026-05-01', nguyen_gia: '1000' });
  await call('vidu.tai-san.create', { code: 'TS-2000', name: 'Không thuộc bộ lọc', loai: 'khac', ngay_mua: '2026-05-01', nguyen_gia: '1000' });
  const man = (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0];
  const st = M.parseListUrl('f.loai.in=xe', man);
  const p1 = await call(man.list.action, { ...man.list.fixed, ...M.listInput(st) });
  assert.equal(p1.data.length, 50); assert.ok(p1.meta.nextCursor, 'còn trang sau');
  const p2 = await call(man.list.action, { ...man.list.fixed, ...M.listInput({ ...st, cursor: p1.meta.nextCursor }) }); // đúng lời gọi loadMore
  const all = [...p1.data, ...p2.data];
  assert.equal(all.length, 53); assert.equal(new Set(all.map((r) => r.id)).size, 53, 'không trùng dòng');
  assert.ok(all.every((r) => r.loai === 'xe'), 'trang sau vẫn đúng bộ lọc');
  assert.equal(p2.meta.nextCursor, null, 'hết ⇒ không còn nút');
});
