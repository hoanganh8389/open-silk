// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 10:17 PM Johnny Chu - Chu Hoàng Anh] S003-20a — ô Ctrl K tìm cả bản ghi (core.search.query): khi nào gọi, đường mở (route của lõi ⇒ màn chi tiết suy từ metadata ⇒ không có),
//   thứ tự phím ↑ ↓, lỗi ⇒ câu (không quyền ⇒ chỉ tìm màn), danh sách thả vẽ ở máy chủ; ca HTTP thật trên app mẫu: tìm "Lan" ra nhân viên kèm đường tới chi tiết,
//   bản đã lưu trữ không hiện (lõi chạy đúng danh sách), người không đăng nhập ⇒ câu đăng nhập lại.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_tim_ban_ghi');
const R = await import('../dist/record-search-model.js');
const N = await import('../dist/nav-kit.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const G = (source, label, items, more = false) => ({ source, label, items, more });
const it = (id, title, subtitle = null, route = null) => ({ id, title, subtitle, route });

test('khi nào gọi lõi: 2–100 ký tự sau khi bỏ khoảng trắng', () => {
  for (const [s, want] of [['', false], ['a', false], [' a ', false], ['ab', true], ['  ab  ', true], ['x'.repeat(100), true], ['x'.repeat(101), false]]) assert.equal(R.wantsRecords(s), want, JSON.stringify(s.slice(0, 5)));
  assert.equal(R.RECORD_SEARCH_ACTION, 'core.search.query');
});

test('nhóm kết quả: route của lõi thắng, không có ⇒ hrefOf, không có nữa ⇒ null; bỏ nhóm rỗng; tên rỗng ⇒ id; dòng phụ rỗng ⇒ null; khoá duy nhất theo nguồn', () => {
  const hrefOf = (source, x) => (source === 'a.list' ? `/a/${x.id}` : null);
  const out = R.recordGroups([G('a.list', 'A', [it('1', 'Một', 'sub', '/r/1'), it('2', '', '')]), G('b.list', 'B', [it('1', 'Bê')], true), G('c.list', 'C', [])], hrefOf);
  assert.deepEqual(out, [
    { source: 'a.list', label: 'A', more: false, hits: [
      { key: 'a.list#1', source: 'a.list', id: '1', title: 'Một', subtitle: 'sub', href: '/r/1' },
      { key: 'a.list#2', source: 'a.list', id: '2', title: '2', subtitle: null, href: '/a/2' }] },
    { source: 'b.list', label: 'B', more: true, hits: [{ key: 'b.list#1', source: 'b.list', id: '1', title: 'Bê', subtitle: null, href: null }] },
  ]);
  assert.deepEqual(R.recordGroups(null), []);
  assert.equal(R.recordGroups([G('a.list', 'A', [it('1', 'x')])])[0].hits[0].href, null, 'không hrefOf ⇒ null');
});

test('hrefFromScreens: nguồn = list.action của màn có chi tiết ⇒ đường chi tiết; màn không chi tiết / nguồn lạ / id rỗng ⇒ null; màn đầu thắng', () => {
  const screens = [
    { key: 'vd.nv', list: { action: 'vd.nv.list' }, detail: { action: 'vd.nv.get' } },
    { key: 'vd.nv-2', list: { action: 'vd.nv.list' }, detail: { action: 'vd.nv.get' } },
    { key: 'vd.bc', list: { action: 'vd.bc.list' }, detail: null },
    { key: 'vd.x', list: null, detail: { action: 'vd.x.get' } },
  ];
  const f = R.hrefFromScreens(screens, (k, id) => `/m/${k}/${id}`);
  assert.equal(f('vd.nv.list', it('7', 'x')), '/m/vd.nv/7');
  assert.equal(f('vd.bc.list', it('7', 'x')), null);
  assert.equal(f('core.document.list', it('7', 'x')), null);
  assert.equal(f('vd.nv.list', it('', 'x')), null);
});

test('thứ tự phím: màn trước, rồi bản ghi CÓ đường theo thứ tự nhóm', () => {
  const groups = R.recordGroups([G('a', 'A', [it('1', 'x', null, '/a1'), it('2', 'y')]), G('b', 'B', [it('3', 'z', null, '/b3')])]);
  assert.deepEqual(R.navOrder(['/m1', '/m2'], groups), ['/m1', '/m2', '/a1', '/b3']);
  assert.deepEqual(R.navOrder([], []), []);
});

test('runRecordSearch: gửi q đã bỏ khoảng trắng + limit (mặc định 5); không quyền ⇒ như không có bản ghi; phiên hết ⇒ câu đăng nhập lại; lỗi khác ⇒ câu + lý do', async () => {
  const seen = [];
  const ok = await R.runRecordSearch(async (id, input) => { seen.push([id, input]); return { q: 'ab', groups: [G('a', 'A', [it('1', 'x', null, '/a1')])] }; }, '  ab ', t);
  assert.deepEqual(seen, [['core.search.query', { q: 'ab', limit: 5 }]]);
  assert.equal(ok.kind, 'done');
  assert.equal(ok.groups[0].hits[0].href, '/a1');
  await R.runRecordSearch(async (id, input) => { seen.push(input.limit); return {}; }, 'ab', t, undefined, 9);
  assert.equal(seen.at(-1), 9);
  assert.deepEqual(await R.runRecordSearch(async () => { throw { code: 'FORBIDDEN', status: 403 }; }, 'ab', t), { kind: 'done', groups: [] });
  assert.deepEqual(await R.runRecordSearch(async () => { throw { code: 'UNAUTHORIZED', status: 401 }; }, 'ab', t), { kind: 'error', text: t('nav.records_session') });
  const bad = await R.runRecordSearch(async () => { throw { code: 'INTERNAL_ERROR', message: 'Lỗi hệ thống' }; }, 'ab', t);
  assert.deepEqual(bad, { kind: 'error', text: t('nav.records_error', { message: 'Lỗi hệ thống' }) });
  assert.match(bad.text, /Lỗi hệ thống/);
  const none = await R.runRecordSearch(async () => { throw null; }, 'ab', t);
  assert.equal(none.text, t('nav.records_error', { message: t('state.error') }));
});

const MENU = [{ key: 'nv', label: 'Nhân viên', code: 'NV01', href: '/m/nv', group: 'g', groupLabel: 'Ví dụ' }];
const done = (groups) => ({ kind: 'done', groups: R.recordGroups(groups) });

test('danh sách thả: màn rồi nhóm bản ghi (tiêu đề nguồn), chọn theo thứ tự phím xuyên nhóm, dòng không đường hiện mờ không bấm được, "còn nữa"', () => {
  const rec = done([G('a', 'Nhân viên', [it('1', 'Lan', 'NV-001', '/r/1'), it('2', 'Lan B', null)], true), G('b', 'Chứng từ', [it('9', 'PT-9', 'Thu tiền', '/r/9')])]);
  const out = html(h(N.MenuSearchDrop, { menu: MENU, rec, index: 2, onGo() {}, onHover() {} }));
  assert.match(out, /^<div class="bz-msearch-drop" role="listbox"><div class="bz-msearch-head">Màn<\/div><button type="button" role="option" aria-selected="false">/);
  assert.match(out, /<div class="bz-msearch-rec" data-source="a"><div class="bz-msearch-head">Nhân viên<\/div><button type="button" role="option" aria-selected="false"><span class="bz-msearch-title">Lan<\/span><span class="bz-msearch-group">NV-001<\/span><\/button>/);
  assert.match(out, /<div class="bz-msearch-off" title="[^"]+"><span>Lan B<\/span><\/div>/);
  assert.match(out, /Còn nữa — mở danh sách/);
  assert.match(out, /<button type="button" role="option" aria-selected="true" class="bz-msearch-active"><span class="bz-msearch-title">PT-9<\/span>/, 'index 2 = bản ghi có đường thứ hai (bỏ dòng mờ)');
  assert.equal((out.match(/role="option"/g) ?? []).length, 3);
});

test('danh sách thả: đang tìm / lỗi là một dòng, phần màn vẫn còn; không thấy gì ⇒ câu theo việc đã tìm bản ghi hay chưa; không có màn ⇒ không tiêu đề "Màn"', () => {
  const loading = html(h(N.MenuSearchDrop, { menu: MENU, rec: { kind: 'loading' }, index: 0, onGo() {}, onHover() {} }));
  assert.match(loading, /Nhân viên/);
  assert.match(loading, /<div class="bz-msearch-note" role="status">Đang tìm bản ghi…<\/div>/);
  assert.doesNotMatch(loading, /bz-msearch-head/);
  const err = html(h(N.MenuSearchDrop, { menu: [], rec: { kind: 'error', text: 'Chưa tìm được' }, index: 0, onGo() {}, onHover() {} }));
  assert.match(err, /<div class="bz-msearch-note bz-msearch-err" role="alert">Chưa tìm được<\/div>/);
  assert.doesNotMatch(err, /bz-msearch-none/);
  assert.match(html(h(N.MenuSearchDrop, { menu: [], rec: done([]), index: 0, onGo() {}, onHover() {} })), /Không thấy màn hay bản ghi nào/);
  assert.match(html(h(N.MenuSearchDrop, { menu: [], rec: { kind: 'idle' }, index: 0, onGo() {}, onHover() {} })), /Không thấy chức năng nào/);
  const onlyRec = html(h(N.MenuSearchDrop, { menu: [], rec: done([G('a', 'A', [it('1', 'x', null, '/a')])]), index: 0, onGo() {}, onHover() {} }));
  assert.equal((onlyRec.match(/bz-msearch-head/g) ?? []).length, 1, 'chỉ tiêu đề nguồn');
  assert.match(onlyRec, /aria-selected="true"/);
});

test('MenuSearch: có `records` ⇒ chữ gợi ý tìm cả bản ghi; không có ⇒ như cũ', () => {
  const plain = html(h(N.MenuSearch, { groups: [], onNavigate() {}, hotkey: false }));
  assert.match(plain, /placeholder="Tìm chức năng \(Ctrl \+ K\)"/);
  const all = html(h(N.MenuSearch, { groups: [], onNavigate() {}, hotkey: false, records: { call: async () => ({}) } }));
  assert.match(all, /placeholder="Tìm màn, bản ghi, số chứng từ… \(Ctrl \+ K\)"/);
});

test('chữ nav.* mới đủ cả tiếng Việt và tiếng Anh', async () => {
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  const keys = ['nav.search_all', 'nav.search_all_title', 'nav.search_none_all', 'nav.search_screens', 'nav.records_loading', 'nav.records_more', 'nav.records_no_link', 'nav.records_session', 'nav.records_error'];
  for (const k of keys) { assert.ok(SHELL_MESSAGES.vi[k], `vi ${k}`); assert.ok(SHELL_MESSAGES.en[k], `en ${k}`); }
  assert.match(SHELL_MESSAGES.en['nav.records_error'], /\{message\}/);
});

const { SEARCH_ACTIONS } = url ? await import('../../platform/dist/core/search.js') : {};
const { buildViDuApp } = url ? await import('../../../examples/app.mjs') : {};
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp({ extraActions: [...SEARCH_ACTIONS] }) : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP (app mẫu + SEARCH_ACTIONS): tìm "Lan" ra nhân viên kèm đường chi tiết; bản đã lưu trữ không hiện; không đăng nhập ⇒ câu đăng nhập lại', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const screens = (await call('core.meta.screens', {})).screens;
  const hrefOf = R.hrefFromScreens(screens, (k, id) => `/man/${k}/${id}`);
  const a = await call('vidu.nhan-vien.create', { code: 'NV-801', name: 'Lan Tìm Thử', phong_ban: 'Kho' });
  await call('vidu.nhan-vien.create', { code: 'NV-802', name: 'Lan Lưu Trữ' }).then((x) => call('vidu.nhan-vien.archive', { id: x.id }));
  const r = await R.runRecordSearch(call, 'Lan', t, hrefOf);
  assert.equal(r.kind, 'done');
  const g = r.groups.find((x) => x.source === 'vidu.nhan-vien.list');
  assert.ok(g, `nhóm nhân viên: ${r.groups.map((x) => x.source).join(',')}`);
  assert.deepEqual(g.hits.map((x) => [x.title, x.href]), [['Lan Tìm Thử', `/man/vidu.nhan-vien/${a.id}`]], 'chỉ bản đang dùng, có đường chi tiết');
  assert.deepEqual(R.navOrder([], r.groups).includes(`/man/vidu.nhan-vien/${a.id}`), true);
  const anon = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({}) });
  assert.deepEqual(await R.runRecordSearch(anon, 'Lan', t, hrefOf), { kind: 'error', text: t('nav.records_session') });
});
