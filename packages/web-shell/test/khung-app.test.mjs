// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 01:11 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6a (Q-UI-3) — nav-kit: mục đang mở theo địa chỉ, tìm chức năng theo mã / tên, bấm thường vs mở tab mới,
//   menu trái / điện thoại / khung app là liên kết thật (R-ROUTE), ghim, thu gọn; menu của lõi (`core.meta.menu`) qua HTTP thật ⇒ NavGroup[].
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_khung_app');
const N = await import('../dist/nav-kit.js');
const W = await import('../dist/index.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const MENU = [
  { key: 'quy', label: 'Tiền mặt', icon: '¤', home: '/quy', homeLabel: 'Bàn làm việc', sections: [
    { label: 'Nghiệp vụ', items: [{ key: 'thu', label: 'Phiếu thu', code: 'ACC6', href: '/quy/phieu?loai=thu' }, { key: 'chi', label: 'Phiếu chi', code: 'ACC65', href: '/quy/phieu?loai=chi' }, { key: 'kiem', label: 'Kiểm kê quỹ' }] },
    { label: 'Báo cáo', items: [{ key: 'so-quy', label: 'Sổ quỹ tiền mặt', code: 'ACC88', href: '/bao-cao/so-quy' }] }] },
  { key: 'thue', label: 'Thuế', sections: [{ items: [{ key: 'gtgt', label: 'Tờ khai thuế GTGT', code: 'TAX01', href: '/thue/gtgt' }, { key: 'so-quy-2', label: 'Sổ quỹ (thuế)', href: '/bao-cao/so-quy' }, { key: 'bk', label: 'Bảng kê', code: 'ACC165', href: '/thue/bk' }] }] },
];

test('mục đang mở: khớp dài nhất, mục có ?tham số chỉ khớp khi địa chỉ có đúng tham số và sát hơn; trùng màn ⇒ ưu tiên nhóm đang chọn', () => {
  assert.equal(N.matchScore('/quy', '/quy/phieu/12'), 4);
  assert.equal(N.matchScore('/quy/phieu?loai=thu', '/quy/phieu?loai=thu&page=2'), 11);
  assert.equal(N.matchScore('/quy/phieu?loai=thu', '/quy/phieu?loai=chi'), 0);
  assert.equal(N.matchScore('/quy', '/quyet-toan'), 0, 'không khớp nửa chữ');
  assert.equal(N.matchScore(undefined, '/x'), 0);
  assert.deepEqual(N.activeOf(MENU, '/quy/phieu?loai=chi'), { group: 'quy', item: 'chi' });
  assert.deepEqual(N.activeOf(MENU, '/quy'), { group: 'quy', item: undefined }, 'màn chính của nhóm');
  assert.deepEqual(N.activeOf(MENU, '/bao-cao/so-quy'), { group: 'quy', item: 'so-quy' });
  assert.deepEqual(N.activeOf(MENU, '/bao-cao/so-quy', 'thue'), { group: 'thue', item: 'so-quy-2' });
  assert.deepEqual(N.activeOf(MENU, '/khac'), {});
});

test('tìm chức năng: gõ số khớp phần số của mã (mã ngắn trước), gõ chữ khớp mã / tên không dấu; bỏ chức năng chưa làm; một màn một dòng', () => {
  const codes = (xs) => xs.map((x) => x.code ?? x.label);
  assert.deepEqual(codes(N.searchMenu(MENU, '6')), ['ACC6', 'ACC65']);
  assert.deepEqual(codes(N.searchMenu(MENU, '65')), ['ACC65'], 'ACC165 không ra: số gõ khớp đầu phần số của mã');
  assert.deepEqual(codes(N.searchMenu(MENU, 'acc65')), ['ACC65']);
  assert.deepEqual(codes(N.searchMenu(MENU, 'thue gt')), ['TAX01']);
  assert.deepEqual(codes(N.searchMenu(MENU, 'so quy')), ['ACC88'], 'cùng địa chỉ ⇒ một dòng');
  assert.deepEqual(N.searchMenu(MENU, 'kiem ke'), [], 'chưa làm ⇒ không ra');
  assert.deepEqual(N.searchMenu(MENU, '  '), []);
  assert.equal(N.searchMenu(MENU, 'phieu')[0].groupLabel, 'Tiền mặt');
  assert.equal(N.flyColumns(MENU[0]), 1);
  assert.equal(N.flyColumns({ key: 'x', label: 'x', sections: [{ items: Array.from({ length: 20 }, (_, i) => ({ key: `${i}`, label: 'a', href: '/' })) }] }), 2);
});

test('bấm thường ⇒ app điều hướng; Ctrl / ⌘ / Shift / Alt / chuột giữa / target khác ⇒ để trình duyệt mở như link thật', () => {
  const base = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
  assert.equal(N.isPlainClick(base), true);
  for (const k of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) assert.equal(N.isPlainClick({ ...base, [k]: true }), false, k);
  assert.equal(N.isPlainClick({ ...base, button: 1 }), false);
  assert.equal(N.isPlainClick({ ...base, defaultPrevented: true }), false);
  assert.equal(N.isPlainClick(base, '_blank'), false);
  assert.equal(N.isPlainClick(base, '_self'), true);
});

test('menu trái: dòng nhóm là liên kết thật tới màn chính + nút › anh em (không lồng); nhóm không có màn chính là nút; tô nhóm đang mở; thu gọn', () => {
  const out = html(h(N.SideNav, { groups: MENU, current: '/quy/phieu?loai=thu', onNavigate: noop, onCollapse: noop, extra: h('a', { href: '/bao-cao' }, 'Báo cáo') }));
  assert.match(out, /^<aside class="bz-nav" aria-label="Menu chức năng"><nav class="bz-nav-body">/);
  assert.match(out, /<div class="bz-nav-row bz-nav-active"><a href="\/quy" class="bz-nav-link" title="Tiền mặt — bấm để vào Bàn làm việc, rê chuột để xem mọi màn"><span class="bz-nav-ico" aria-hidden="true">¤<\/span><span class="bz-nav-label">Tiền mặt<\/span><\/a><button type="button" tabindex="-1" class="bz-nav-arrow" title="Xem mọi màn của nhóm" aria-label="Xem mọi màn của nhóm" aria-expanded="false">›<\/button><\/div>/);
  assert.match(out, /<div class="bz-nav-row"><button type="button" class="bz-nav-link" title="Thuế"><span class="bz-nav-label">Thuế<\/span><\/button>/);
  assert.ok(!/<a[^>]*>(?:(?!<\/a>).)*<button/.test(out), 'không có nút nằm trong liên kết');
  assert.match(out, /<a href="\/bao-cao">Báo cáo<\/a><\/nav><button type="button" class="bz-nav-toggle" title="Thu gọn menu \(Ctrl \+ B\)"[^>]*>« Thu gọn<\/button><\/aside>$/);
  assert.match(html(h(N.SideNav, { groups: MENU, current: '/', onNavigate: noop, collapsed: true, onCollapse: noop })), /^<aside class="bz-nav bz-nav-collapsed".*>»<\/button><\/aside>$/);
  assert.ok(!/bz-nav-toggle/.test(html(h(N.SideNav, { groups: MENU, current: '/', onNavigate: noop }))), 'không cắm onCollapse ⇒ không nút');
});

test('menu điện thoại: nhóm đang mở bung sẵn, mục là liên kết thật, mục đang mở được tô, chức năng chưa làm hiện mờ; khung app có ☰ khi app cắm onMenu', () => {
  const out = html(h(N.MobileNav, { groups: MENU, current: '/quy/phieu?loai=chi', onNavigate: noop, onClose: noop }));
  assert.match(out, /<button type="button" class="bz-mnav-group-head bz-nav-active" aria-expanded="true"><span aria-hidden="true">▾<\/span>/);
  assert.match(out, /<a href="\/quy\/phieu\?loai=chi" class="bz-mnav-item bz-nav-active"><span>Phiếu chi<\/span><small class="bz-nav-code">ACC65<\/small><\/a>/);
  assert.match(out, /<a href="\/quy\/phieu\?loai=thu" class="bz-mnav-item"><span>Phiếu thu/);
  assert.match(out, /<div class="bz-mnav-item bz-nav-soon"><span>Kiểm kê quỹ<\/span><small>Đang phát triển<\/small><\/div>/);
  assert.match(out, /aria-expanded="false"><span aria-hidden="true">▸<\/span><span>Thuế<\/span>/);
  const frame = html(h(N.AppFrame, { header: h('b', null, 'Open Silk'), nav: h('nav', null, 'M'), footer: h('footer', null, 'F'), onMenu: noop }, h('p', null, 'NỘI DUNG')));
  assert.equal(frame, '<div class="bz-app"><header class="bz-app-head"><button type="button" class="bz-btn bz-btn-ghost bz-app-burger" aria-label="Mở menu">☰</button><b>Open Silk</b></header><div class="bz-app-body"><nav>M</nav><main class="bz-app-main"><p>NỘI DUNG</p></main></div><footer>F</footer></div>');
  assert.match(html(h(N.MenuSearch, { groups: MENU, onNavigate: noop })), /<input placeholder="Tìm chức năng \(Ctrl \+ K\)" aria-label="Tìm chức năng theo mã hoặc tên \(Ctrl \+ K\)" type="search" name="bz-menu-search" autoComplete="off"/);
});

test('chữ theo ngôn ngữ; CSS chỉ token, ẩn menu trái trên màn hẹp, bản in bỏ menu; ScreenStyles kèm nav-kit', async () => {
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(N.SideNav, { groups: MENU, current: '/', onNavigate: noop, onCollapse: noop }), h(N.MenuSearch, { groups: MENU, onNavigate: noop }), h(N.AppFrame, { onMenu: noop })));
  for (const w of ['Function menu', 'See every screen of the group', 'Collapse menu (Ctrl + B)', 'Find a function (Ctrl + K)', 'Open menu', 'click to open Bàn làm việc']) assert.ok(en.includes(w), `thiếu ${w}`);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|url\(/.test(N.NAV_KIT_CSS));
  const ui = await import('../dist/ui-kit.js');
  const used = new Set([...N.NAV_KIT_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((x) => !ui.TOKEN_NAMES.includes(x)), [], 'token chưa khai');
  assert.match(N.NAV_KIT_CSS, /@media \(max-width:900px\)\{\.bz-app-body>\.bz-nav\{display:none\}/);
  assert.match(N.NAV_KIT_CSS, /@media print\{/);
  const { ScreenStyles } = await import('../dist/screen-css.js');
  assert.match(html(h(ScreenStyles)), /<style data-bz="nav-kit">/);
});

// ---- menu của lõi qua HTTP thật (cần TEST_DATABASE_URL) ----
const { buildViDuApp } = await import('../../../examples/app.mjs');
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: core.meta.menu của app mẫu ⇒ menuFromMeta ⇒ menu trái có liên kết tới màn; tìm được màn theo tên; mục đang mở đúng', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const meta = await call('core.meta.menu', {});
  assert.ok(meta.groups.length > 0, 'app mẫu có menu');
  const groups = N.menuFromMeta(meta, (screen) => `/s/${screen}`, (g) => (g === 'vidu' ? 'Ví dụ' : g));
  const g = groups.find((x) => x.key === 'vidu');
  assert.ok(g, 'nhóm vidu');
  const item = g.sections[0].items.find((i) => i.key === 'vidu.tai-san');
  assert.deepEqual(item, { key: 'vidu.tai-san', label: 'Sổ tài sản', href: '/s/vidu.tai-san' });
  assert.equal(N.searchMenu(groups, 'so tai san')[0].href, '/s/vidu.tai-san');
  assert.deepEqual(N.activeOf(groups, '/s/vidu.tai-san/123'), { group: 'vidu', item: 'vidu.tai-san' });
  const out = html(h(N.MobileNav, { groups, current: '/s/vidu.tai-san', onNavigate: noop, onClose: noop }));
  assert.match(out, /<a href="\/s\/vidu.tai-san" class="bz-mnav-item bz-nav-active"><span>Sổ tài sản<\/span><\/a>/);
});
