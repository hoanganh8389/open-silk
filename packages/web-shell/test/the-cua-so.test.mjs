// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 01:21 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6b (Q-UI-3) — dock-kit: mở / chuyển / đóng / kéo xếp thẻ màn, tên thẻ theo màn cha,
//   khôi phục bỏ tham số lệnh, kho cửa sổ (thu nhỏ cửa sổ cùng thẻ, mở lại theo khoá), tên ô từ tiêu đề, thanh cửa sổ + hỏi lại khi đóng phiếu chưa lưu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const D = await import('../dist/dock-kit.js');
const W = await import('../dist/index.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const at = (pathname, search = '') => ({ pathname, search });
const paths = (tabs) => tabs.map((t) => t.pathname + t.search);

test('mở thẻ: chưa có ⇒ thêm cuối; có rồi ⇒ giữ; đổi tham số ⇒ vẽ lại (khoá mới), trừ khi bấm từ thanh thẻ hoặc thay địa chỉ; quá trần ⇒ đóng thẻ cũ nhất', () => {
  let tabs = D.openTab([], at('/quy'));
  tabs = D.openTab(tabs, at('/kho', '?a=1'));
  assert.deepEqual(paths(tabs), ['/quy', '/kho?a=1']);
  assert.equal(D.openTab(tabs, at('/quy')), tabs, 'đã có, cùng tham số ⇒ không đổi');
  const k = tabs[1].key;
  const re = D.openTab(tabs, at('/kho', '?a=2'));
  assert.deepEqual(paths(re), ['/quy', '/kho?a=2']);
  assert.notEqual(re[1].key, k, 'đổi tham số ⇒ khoá mới (vẽ lại màn)');
  assert.equal(re[0], tabs[0], 'thẻ khác giữ nguyên');
  assert.equal(D.openTab(tabs, at('/kho', '?a=2'), { replace: true })[1].key, k, 'thay địa chỉ ⇒ giữ màn');
  assert.equal(D.openTab(tabs, at('/kho', '?a=2'), { fromTab: true }), tabs, 'bấm từ thanh thẻ ⇒ giữ nguyên');
  let many = [];
  for (let i = 0; i < 4; i++) many = D.openTab(many, at(`/m${i}`), { max: 3 });
  assert.deepEqual(paths(many), ['/m1', '/m2', '/m3'], 'đóng thẻ cũ nhất, không đóng thẻ vừa mở');
  assert.equal(D.openTab([], at('/x'), {}).length, 1);
  let twenty = [];
  for (let i = 0; i < 21; i++) twenty = D.openTab(twenty, at(`/n${i}`));
  assert.equal(twenty.length, 20, 'trần mặc định 20');
});

test('đóng thẻ: thẻ đang xem bị đóng ⇒ sang thẻ cùng vị trí, hết thẻ ⇒ về trang chủ; báo các thẻ đã đóng', () => {
  const tabs = ['/a', '/b', '/c'].map((p) => D.openTab([], at(p))[0]);
  assert.deepEqual(D.closeTabs(tabs, (t) => t.pathname !== '/c', '/a'), { tabs: tabs.slice(0, 2), closed: ['/c'] }, 'không đóng thẻ đang xem ⇒ không chuyển');
  const r = D.closeTabs(tabs, (t) => t.pathname !== '/b', '/b');
  assert.equal(r.goTo, '/c', 'thẻ đứng sau lên thế chỗ');
  assert.equal(D.closeTabs(tabs, (t) => t.pathname !== '/c', '/c').goTo, '/b', 'thẻ cuối ⇒ thẻ trước');
  assert.equal(D.closeTabs(tabs, () => false, '/b', '/home').goTo, '/home');
  assert.deepEqual(D.closeTabs(tabs, () => false, '/b').closed, ['/a', '/b', '/c']);
  const q = [{ pathname: '/a', search: '?x=1', key: 1 }, { pathname: '/b', search: '', key: 2 }];
  assert.equal(D.closeTabs(q, (t) => t.pathname === '/a', '/b').goTo, '/a?x=1', 'giữ tham số của thẻ đích');
});

test('kéo xếp thẻ: thả trước / sau; kéo lên chính nó hoặc thẻ lạ ⇒ không đổi', () => {
  const tabs = ['/a', '/b', '/c', '/d'].map((p, i) => ({ pathname: p, search: '', key: i }));
  assert.deepEqual(paths(D.moveTab(tabs, '/a', '/c', false)), ['/b', '/a', '/c', '/d']);
  assert.deepEqual(paths(D.moveTab(tabs, '/a', '/c', true)), ['/b', '/c', '/a', '/d']);
  assert.deepEqual(paths(D.moveTab(tabs, '/d', '/a', false)), ['/d', '/a', '/b', '/c']);
  assert.equal(D.moveTab(tabs, '/b', '/b', true), tabs);
  assert.equal(D.moveTab(tabs, '/z', '/a', true), tabs);
  assert.equal(D.moveTab(tabs, '/a', '/z', true), tabs);
});

test('tên thẻ: tên của màn; không có ⇒ màn cha dài nhất + phần đuôi (giải mã); không có cha ⇒ đường dẫn', () => {
  const titles = new Map([['/', { label: 'Trang chủ' }], ['/quy', { label: 'Tiền mặt', code: 'Q' }], ['/quy/phieu', { label: 'Phiếu thu', code: 'ACC6' }]]);
  assert.deepEqual(D.tabLabel('/quy', titles), { label: 'Tiền mặt', code: 'Q' });
  assert.deepEqual(D.tabLabel('/quy/phieu/PT%2012', titles), { label: 'Phiếu thu · PT 12', code: 'ACC6' }, 'cha dài nhất thắng');
  assert.deepEqual(D.tabLabel('/quyet-toan', titles), { label: '/quyet-toan' }, 'không khớp nửa chữ, không lấy "/"');
  assert.deepEqual(D.tabLabel('/a%20b', titles), { label: '/a b' });
});

test('khôi phục thẻ đã nhớ: bỏ tham số lệnh, bỏ trùng, dữ liệu hỏng ⇒ rỗng', () => {
  assert.equal(D.dropParams('?mo=1&loai=thu&moi=1', ['mo', 'moi']), '?loai=thu');
  assert.equal(D.dropParams('?mo=1', ['mo']), '');
  assert.equal(D.dropParams('', ['mo']), '');
  const mem = (v) => ({ getItem: () => v, setItem: noop });
  assert.deepEqual(paths(D.loadTabs(mem(JSON.stringify([{ pathname: '/a', search: '?mo=5&x=1' }, { pathname: '/a' }, { pathname: '/b' }, { bad: 1 }, null])), 'k', ['mo'])), ['/a?x=1', '/b']);
  assert.deepEqual(D.loadTabs(mem('{không phải json'), 'k'), []);
  assert.deepEqual(D.loadTabs(mem('{"a":1}'), 'k'), []);
  assert.deepEqual(D.loadTabs(null, 'k'), []);
  assert.deepEqual(D.loadTabs({ getItem() { throw new Error('chặn'); }, setItem: noop }, 'k'), []);
});

test('TabWorkspace (máy chủ): thẻ của địa chỉ đang mở có tên + nút đóng, vùng màn của nó hiện; thẻ đã nhớ khác ẩn; chữ theo ngôn ngữ', () => {
  const titles = new Map([['/quy', { label: 'Tiền mặt', code: 'Q' }], ['/kho', { label: 'Kho' }]]);
  const store = { getItem: () => JSON.stringify([{ pathname: '/kho', search: '' }]), setItem: noop };
  const out = html(h(D.TabWorkspace, { current: at('/quy'), onNavigate: noop, titles, store, render: (t, on) => h('p', null, `màn ${t.pathname} ${on}`) }));
  assert.match(out, /role="tablist" aria-label="Các màn đang mở"/);
  assert.match(out, /role="tab" aria-selected="false" tabindex="-1" class="bz-ws-tab" title="Kho" draggable="true"/);
  assert.match(out, /role="tab" aria-selected="true" tabindex="0" class="bz-ws-tab bz-ws-active" title="Tiền mặt \(Q\)"/);
  assert.match(out, /aria-label="Đóng thẻ Tiền mặt"/);
  assert.match(out, /<section class="bz-ws-panel" role="tabpanel" hidden=""><p>màn \/kho false<\/p><\/section><section class="bz-ws-panel" role="tabpanel"><p>màn \/quy true<\/p>/);
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(D.TabWorkspace, { current: at('/x'), onNavigate: noop, titles, store: null, render: () => null })));
  assert.match(en, /aria-label="Open screens"/);
  assert.match(en, /aria-label="Close tab \/x"/);
});

test('kho cửa sổ: thêm cửa sổ ⇒ cửa sổ khác cùng thẻ tự thu nhỏ; cập nhật chỉ báo khi đổi; mở lại theo khoá; nhường thẻ; gỡ', () => {
  const s = D.createDockStore();
  const log = [];
  const off = s.subscribe(() => log.push(s.snapshot().length));
  const mins = [];
  const win = (id, tab, extra = {}) => ({ id, label: id, tab, minimized: false, dirty: false, minimize: () => { mins.push(id); s.update(id, { minimized: true }); }, restore: () => mins.push(`+${id}`), close: noop, ...extra });
  s.add(win('a', '/quy?x=1'));
  s.add(win('b', '/kho'));
  s.add(win('c', '/quy?x=2', { key: 'PT1' }));
  assert.deepEqual(mins, ['a'], 'cùng thẻ /quy (bỏ tham số) ⇒ a thu nhỏ; b ở thẻ khác giữ nguyên');
  assert.deepEqual(s.snapshot().map((w) => [w.id, w.minimized, w.order]), [['a', true, 1], ['b', false, 2], ['c', false, 3]]);
  const before = s.snapshot();
  const n = log.length;
  s.update('b', { label: 'b' });
  assert.equal(log.length, n, 'không đổi ⇒ không báo');
  assert.equal(s.snapshot(), before);
  s.update('b', { dirty: true });
  assert.equal(log.length, n + 1);
  assert.notEqual(s.snapshot(), before, 'ảnh chụp mới khi đổi (React thấy)');
  s.update('zz', { dirty: true });
  assert.equal(log.length, n + 1, 'id lạ ⇒ bỏ qua');
  s.restore('PT1');
  assert.deepEqual(mins.at(-1), '+c');
  s.restore('không-có');
  s.update('a', { minimized: false });
  const k0 = mins.length;
  s.yieldTab('a', '/quy');
  assert.deepEqual(mins.slice(k0), ['c'], 'mở lại a ⇒ c cùng thẻ thu nhỏ, a không tự thu nhỏ');
  s.remove('a');
  assert.deepEqual(s.snapshot().map((w) => w.id), ['b', 'c']);
  const m = log.length;
  s.remove('a');
  assert.equal(log.length, m, 'gỡ lần hai ⇒ không báo');
  off();
  s.remove('b');
  assert.equal(log.length, m, 'đã huỷ theo dõi');
  assert.equal(D.dockActive({ minimized: false, tab: '/quy?x=1' }, '/quy'), true);
  assert.equal(D.dockActive({ minimized: true, tab: '/quy' }, '/quy'), false);
  assert.equal(D.dockActive({ minimized: false, tab: '/kho' }, '/quy'), false);
  assert.deepEqual(D.dirtyOf([{ id: 1, dirty: true }, { id: 2, dirty: false }]).map((w) => w.id), [1]);
});

test('tên ô từ tiêu đề: lấy chữ, bỏ chữ của nút / ô chọn / nhãn trạng thái', () => {
  const txt = (s) => ({ nodeType: 3, textContent: s });
  const el = (tagName, kids, cls = []) => ({ nodeType: 1, tagName, childNodes: kids, classList: { contains: (c) => cls.includes(c) } });
  const head = el('DIV', [el('H3', [txt('Phiếu thu'), txt(' PT0012')]), el('BUTTON', [txt('✕')]), el('SELECT', [txt('A4')]), el('SPAN', [txt('Đang xem')], ['bz-modal-viewing']), el('SPAN', [txt('1.000')], ['bz-modal-total']), el('SMALL', [txt('nháp')])]);
  assert.equal(D.headText(head).replace(/\s+/g, ' ').trim(), 'Phiếu thu PT0012 nháp');
  assert.equal(D.headText(null), '');
});

test('WindowDock (máy chủ): không có cửa sổ ⇒ không hiện; có ⇒ một ô mỗi cửa sổ (chấm chưa lưu, đang mở / thu nhỏ), nút đóng tất cả; không dùng window.confirm', () => {
  const s = D.createDockStore();
  assert.equal(html(h(D.WindowDock, { store: s })), '');
  s.add({ id: 'a', label: 'Phiếu thu PT1', tab: '/quy', minimized: false, dirty: true, minimize: noop, restore: noop, close: noop });
  s.add({ id: 'b', label: '', tab: '/kho', minimized: false, dirty: false, minimize: noop, restore: noop, close: noop });
  const out = html(h(D.DockProvider, { store: s, current: '/quy' }, h(D.WindowDock)));
  assert.match(out, /<nav class="bz-dock" aria-label="Các cửa sổ đang mở">/);
  assert.match(out, /class="bz-dock-chip bz-dock-on" role="button" tabindex="0" title="Phiếu thu PT1 — chưa lưu\nBấm để thu nhỏ"><i class="bz-dock-dirty" aria-label="chưa lưu"><\/i><span class="bz-dock-label">Phiếu thu PT1<\/span>/);
  assert.match(out, /class="bz-dock-chip" role="button" tabindex="0" title="Hộp thoại\nBấm để mở lại \(ở thẻ khác\)"><span class="bz-dock-label">Hộp thoại<\/span>/, 'không có tên ⇒ "Hộp thoại"; ở thẻ khác');
  assert.match(out, /class="bz-dock-chip bz-dock-all" title="Đóng mọi cửa sổ đang mở">Đóng tất cả<\/button>/);
  assert.doesNotMatch(out, /alertdialog/, 'chưa hỏi gì');
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(D.WindowDock, { store: s })));
  assert.match(en, /aria-label="Open windows"/);
  assert.match(en, />Close all<\/button>/);
});

test('hộp thoại gắn thanh cửa sổ: ngoài DockProvider / trong DockScope ⇒ không đăng ký, không có nút thu nhỏ; trong ⇒ có nút "—" (giữ dữ liệu)', () => {
  const Probe = ({ out }) => { const d = D.useDockWindow(noop, { dirty: true }); const p = D.dockModalProps(d); out.push([d.top, d.minimized, !!p.headExtra, typeof p.headRef]); return p.headExtra ?? null; };
  const got = [];
  html(h(Probe, { out: got }));
  const inside = html(h(D.DockProvider, { current: '/quy' }, h(Probe, { out: got })));
  html(h(D.DockProvider, { current: '/quy' }, h(D.DockScope, null, h(Probe, { out: got }))));
  assert.deepEqual(got, [[false, false, false, 'function'], [true, false, true, 'function'], [false, false, false, 'function']]);
  assert.equal(inside, '<button type="button" class="bz-dock-min" data-view-ok="true" aria-label="Thu nhỏ" title="Thu nhỏ xuống thanh dưới (giữ nguyên dữ liệu đang nhập)">—</button>');
  const d = { headRef: { current: null }, minimized: true, minimize: noop, top: true };
  D.dockModalProps(d).headRef('EL');
  assert.equal(d.headRef.current, 'EL');
  assert.equal(D.dockModalProps(d).minimized, true);
});

test('CSS dock-kit: chỉ token, tiền tố bz-, không mã màu; ScreenStyles kèm; khoá chữ đủ hai ngôn ngữ', async () => {
  assert.doesNotMatch(D.DOCK_KIT_CSS, /#[0-9a-f]{3,8}\b|rgba?\(|url\(/i);
  for (const m of D.DOCK_KIT_CSS.matchAll(/\.([a-z][\w-]*)/g)) assert.match(m[1], /^bz-/, m[1]);
  const { TOKEN_NAMES } = await import('../dist/ui-kit-tokens.js');
  for (const m of D.DOCK_KIT_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)) assert.ok(TOKEN_NAMES.includes(m[1]), m[1]);
  assert.match(html(h(W.ScreenStyles)), /data-bz-style="dock-kit"|bz-dock-chip/);
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  for (const k of ['tabs.close_others', 'dock.confirm_body', 'dock.minimize_title']) for (const l of Object.keys(SHELL_MESSAGES)) assert.ok(SHELL_MESSAGES[l][k], `${l} ${k}`);
});
