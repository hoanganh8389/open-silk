// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-09 12:01 AM Johnny Chu - Chu Hoàng Anh] S003-20c — nhóm "Thao tác" trong ô Ctrl K: lệnh "Thêm …" suy từ metadata màn (có form + action create; lõi chỉ gửi action
//   người xem được làm), tìm không dấu theo nhãn + tên màn, mọi từ phải có, tối đa 5; vẽ dưới màn, trước bản ghi, thứ tự phím màn ⇒ lệnh ⇒ bản ghi.
//   Ca HTTP thật: owner của app mẫu có lệnh "Thêm …" cho các màn có form; mỗi lệnh khớp đúng nhãn action create mà lõi gửi cho người xem.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_lenh_tim');
const R = await import('../dist/record-search-model.js');
const N = await import('../dist/nav-kit.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const S = (key, label, views, verbs) => ({ key, label, views, actions: verbs.map((v) => ({ verb: v, id: `${key}.${v}`, label: v === 'create' ? `Thêm ${label.toLowerCase()}` : v, effect: 'write', permission: 'x' })) });
const SCREENS = [
  S('vd.nv', 'Nhân viên', ['list', 'form', 'detail'], ['create', 'update']),
  S('vd.bc', 'Báo cáo', ['list'], ['create']),
  S('vd.dn', 'Đơn xin nghỉ', ['list', 'form'], ['update', 'archive']),
  S('vd.ts', 'Tài sản', ['form'], ['create']),
];

test('commandsFromScreens: chỉ màn có form VÀ action create; nhãn là nhãn action, gợi ý là tên màn, đường do app dựng', () => {
  assert.deepEqual(R.commandsFromScreens(SCREENS, (k) => `/m/${k}?new=1`), [
    { key: 'create:vd.nv', label: 'Thêm nhân viên', href: '/m/vd.nv?new=1', hint: 'Nhân viên' },
    { key: 'create:vd.ts', label: 'Thêm tài sản', href: '/m/vd.ts?new=1', hint: 'Tài sản' },
  ]);
  assert.deepEqual(R.commandsFromScreens([], () => '/'), []);
});

test('searchCommands: không dấu, mọi từ phải có (trong nhãn hoặc tên màn), tối đa 5 / theo limit, chữ rỗng ⇒ không lệnh', () => {
  const cmds = R.commandsFromScreens(SCREENS, (k) => `/m/${k}`);
  assert.deepEqual(R.searchCommands(cmds, 'them nhan').map((c) => c.key), ['create:vd.nv']);
  assert.deepEqual(R.searchCommands(cmds, 'THÊM').map((c) => c.key), ['create:vd.nv', 'create:vd.ts']);
  assert.deepEqual(R.searchCommands(cmds, 'tài sản').map((c) => c.key), ['create:vd.ts']);
  assert.deepEqual(R.searchCommands([{ key: 'k', label: 'Thêm mới', href: '/k', hint: 'Phiếu nhập kho' }], 'them kho').map((c) => c.key), ['k'], 'từ chỉ có ở tên màn vẫn khớp');
  assert.deepEqual(R.searchCommands(cmds, 'them xe'), [], 'thiếu một từ ⇒ không');
  assert.deepEqual(R.searchCommands(cmds, '   '), []);
  const many = Array.from({ length: 8 }, (_, i) => ({ key: `c${i}`, label: `Thêm mục ${i}`, href: `/${i}` }));
  assert.equal(R.searchCommands(many, 'them').length, 5);
  assert.equal(R.searchCommands(many, 'them', 2).length, 2);
});

const MENU = [{ key: 'nv', label: 'Nhân viên', code: 'NV01', href: '/m/nv', group: 'g', groupLabel: 'Ví dụ' }];
const CMD = [{ key: 'create:vd.nv', label: 'Thêm nhân viên', href: '/m/vd.nv?new=1', hint: 'Nhân viên' }];
const REC = { kind: 'done', groups: R.recordGroups([{ source: 'a', label: 'Nhân viên', more: false, items: [{ id: '1', title: 'Lan', subtitle: null, route: '/r/1' }] }]) };

test('danh sách thả: màn ⇒ "Thao tác" ⇒ bản ghi; chỉ số chọn xuyên ba phần; chỉ có lệnh ⇒ không câu "không thấy"', () => {
  const at = (index) => html(h(N.MenuSearchDrop, { menu: MENU, commands: CMD, rec: REC, index, onGo() {}, onHover() {} }));
  const out = at(1);
  const pos = (s) => out.indexOf(s);
  assert.ok(pos('>Màn<') < pos('>Thao tác<') && pos('>Thao tác<') < pos('bz-msearch-rec'), 'thứ tự màn ⇒ lệnh ⇒ bản ghi');
  assert.match(out, /<div class="bz-msearch-cmd"><div class="bz-msearch-head">Thao tác<\/div><button type="button" role="option" aria-selected="true" class="bz-msearch-active" data-cmd="create:vd.nv"><span class="bz-msearch-code" aria-hidden="true">＋<\/span><span>Thêm nhân viên<\/span><span class="bz-msearch-group">Nhân viên<\/span><\/button><\/div>/);
  assert.match(at(2), /aria-selected="true" class="bz-msearch-active"><span class="bz-msearch-title">Lan/, 'index 2 = bản ghi đầu');
  assert.equal(R.navOrder([...MENU.map((x) => x.href), ...CMD.map((c) => c.href)], REC.groups)[1], '/m/vd.nv?new=1');
  const only = html(h(N.MenuSearchDrop, { menu: [], commands: CMD, rec: { kind: 'idle' }, index: 0, onGo() {}, onHover() {} }));
  assert.doesNotMatch(only, /bz-msearch-none/);
  assert.doesNotMatch(only, />Màn</, 'không có màn ⇒ không tiêu đề Màn');
  assert.match(only, /aria-selected="true"[^>]*data-cmd="create:vd.nv"/);
  const menuCmd = html(h(N.MenuSearchDrop, { menu: MENU, commands: CMD, rec: { kind: 'idle' }, index: 0, onGo() {}, onHover() {} }));
  assert.match(menuCmd, />Màn</, 'có màn + lệnh ⇒ có tiêu đề Màn');
  const none = html(h(N.MenuSearchDrop, { menu: MENU, rec: { kind: 'idle' }, index: 0, onGo() {}, onHover() {} }));
  assert.doesNotMatch(none, /Thao tác|>Màn</, 'không lệnh ⇒ như cũ');
});

test('chữ nav.search_commands đủ vi + en', async () => {
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  assert.equal(SHELL_MESSAGES.vi['nav.search_commands'], 'Thao tác');
  assert.equal(SHELL_MESSAGES.en['nav.search_commands'], 'Actions');
});

const { buildViDuApp } = url ? await import('../../../examples/app.mjs') : {};
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP (app mẫu): owner có lệnh "Thêm …" cho màn có form, gõ "them nhan vien" ra đúng một lệnh dẫn tới form của vidu.nhan-vien', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const screens = (await call('core.meta.screens', {})).screens;
  const cmds = R.commandsFromScreens(screens, (k) => `/man/${k}?view=form`);
  assert.ok(cmds.some((c) => c.key === 'create:vidu.nhan-vien'), cmds.map((c) => c.key).join(','));
  for (const c of cmds) {
    const s = screens.find((x) => `create:${x.key}` === c.key);
    assert.ok(s.views.includes('form') && s.actions.some((a) => a.verb === 'create' && a.label === c.label), c.key);
  }
  assert.deepEqual(R.searchCommands(cmds, 'them nhan vien').map((c) => [c.key, c.href]), [['create:vidu.nhan-vien', '/man/vidu.nhan-vien?view=form']]);
});
