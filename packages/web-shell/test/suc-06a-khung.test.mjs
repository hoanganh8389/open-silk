// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 02:00 PM Võ Hoàng] PHASE-008 SUC-06a — chỗ cắm khung thẻ (hỏi khi đủ thẻ, kho từ xa, dữ liệu / trạng thái thẻ), G9 giữ hộp thoại dở, menu kéo rộng, đầu trang chỉ biểu tượng (= open-ketoan S047-50) (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const D = await import('../dist/dock-kit.js');
const N = await import('../dist/nav-kit.js');
const P = await import('../dist/page-header-bar.js').catch(() => ({})); // tệp mới: chưa build thì ca của nó đỏ, ca khác vẫn chạy
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const at = (pathname, search = '') => ({ pathname, search });
const paths = (tabs) => tabs.map((t) => t.pathname);
const memStore = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); }, m }; };

test('SUC-06a openTab: evict false ⇒ đủ thẻ thì giữ nguyên danh sách (để app hỏi); mặc định vẫn đóng thẻ cũ nhất', () => {
  let tabs = [];
  for (let i = 0; i < 3; i++) tabs = D.openTab(tabs, at(`/m${i}`), { max: 3 });
  assert.equal(D.openTab(tabs, at('/moi'), { max: 3, evict: false }), tabs);
  assert.deepEqual(paths(D.openTab(tabs, at('/moi'), { max: 3 })), ['/m1', '/m2', '/moi']);
  assert.equal(D.isTabsFull(tabs, at('/moi'), 3), true);
  assert.equal(D.isTabsFull(tabs, at('/m1'), 3), false, 'thẻ đã mở thì không tính là đủ');
  assert.equal(D.isTabsFull(tabs.slice(0, 2), at('/moi'), 3), false);
});

test('SUC-06a openTab: meta gắn vào thẻ mới, thẻ đã có giữ meta cũ', () => {
  const a = D.openTab([], at('/quy'), { meta: { seat: 'S1' } });
  assert.deepEqual(a[0].meta, { seat: 'S1' });
  assert.deepEqual(D.openTab(a, at('/quy', '?x=1'), { meta: { seat: 'S2' } })[0].meta, { seat: 'S1' });
  assert.equal('meta' in D.openTab([], at('/kho'))[0], false, 'không truyền meta ⇒ thẻ như cũ');
});

test('SUC-06a parseTabs / loadTabs: giữ meta đã nhớ, bỏ trùng, bỏ tham số lệnh; mergeTabs: thẻ từ xa đứng trước, không vượt giới hạn', () => {
  const raw = [{ pathname: '/a', search: '?mo=1&k=2', meta: { seat: 'S1' } }, { pathname: '/a' }, { pathname: '/b' }, null, { pathname: 3 }];
  const t = D.parseTabs(raw, ['mo']);
  assert.deepEqual(t.map((x) => [x.pathname, x.search, x.meta]), [['/a', '?k=2', { seat: 'S1' }], ['/b', '', undefined]]);
  assert.deepEqual(D.parseTabs('hỏng'), []);
  const st = memStore({ k: JSON.stringify(raw) });
  assert.deepEqual(paths(D.loadTabs(st, 'k', ['mo'])), ['/a', '/b']);
  assert.deepEqual(D.loadTabs(st, 'k', ['mo'])[0].meta, { seat: 'S1' });
  const cur = D.parseTabs([{ pathname: '/x' }, { pathname: '/b' }]);
  assert.deepEqual(paths(D.mergeTabs(D.parseTabs([{ pathname: '/a' }, { pathname: '/b' }, { pathname: '/c' }]), cur, 3)), ['/a', '/x', '/b']);
});

const titles = new Map([['/quy', { label: 'Tiền mặt', code: 'Q01' }], ['/kho', { label: 'Kho', code: 'K01' }]]);
const ws = (p) => h(D.TabWorkspace, { current: at('/quy'), onNavigate: noop, titles, render: (tab) => h('div', { className: 'than' }, `màn ${tab.pathname}`), store: memStore({ t: JSON.stringify([{ pathname: '/quy' }, { pathname: '/kho' }]) }), storeKey: 't', ...p });

test('SUC-06a TabWorkspace mặc định không đổi: không mã, không nút đóng thẻ khác, không chip', () => {
  const s = html(ws({}));
  assert.doesNotMatch(s, /bz-ws-code|bz-ws-close-others|bz-ws-status|bz-ws-blocked/);
  assert.match(s, /màn \/quy/);
});

test('SUC-06a TabWorkspace: showCode hiện mã, showCloseOthers có nút đóng thẻ khác khi ≥ 2 thẻ', () => {
  const s = html(ws({ showCode: true, showCloseOthers: true }));
  assert.match(s, /<span class="bz-ws-code">Q01<\/span>/);
  assert.match(s, /class="bz-ws-close-others"[^>]*>Đóng các thẻ khác</);
});

test('SUC-06a TabWorkspace status: chip có chữ (không chỉ màu), lý do và bước tiếp đọc được; thẻ bị chặn không dựng màn', () => {
  const status = (tab) => (tab.pathname === '/kho' ? { label: 'Đã đóng · Chưa chuyển', reason: 'Chưa có quyền chuyển sổ', next: 'Nhờ kế toán trưởng cấp quyền', tone: 'warning', blocked: true } : undefined);
  const s = html(ws({ status, current: at('/kho') }));
  assert.match(s, /class="bz-ws-status bz-ws-status-warning"[^>]*>Đã đóng · Chưa chuyển<span class="bz-ws-sr">Chưa có quyền chuyển sổ — Nhờ kế toán trưởng cấp quyền<\/span>/);
  assert.match(s, /title="Chưa có quyền chuyển sổ — Nhờ kế toán trưởng cấp quyền"/);
  assert.match(s, /class="bz-ws-blocked" role="alert"/);
  assert.match(s, /Bước tiếp: Nhờ kế toán trưởng cấp quyền/);
  assert.doesNotMatch(s, /màn \/kho/, 'thẻ bị chặn không dựng màn');
  assert.match(s, /màn \/quy/, 'thẻ khác vẫn dựng');
  const r = html(ws({ status, current: at('/kho'), renderBlocked: (tab, st) => h('p', { className: 'rieng' }, `${tab.pathname}: ${st.reason}`) }));
  assert.match(r, /<p class="rieng">\/kho: Chưa có quyền chuyển sổ<\/p>/);
});

test('SUC-06a localDraftKeeper (G9): ghi / đọc / bỏ theo khoá có tiền tố; dữ liệu hỏng hay không có ⇒ undefined', () => {
  const st = memStore();
  const k = D.localDraftKeeper(st, 'app.nhap:');
  k.write('phieu-1', { dong: 2 });
  assert.equal(st.getItem('app.nhap:phieu-1'), '{"dong":2}');
  assert.deepEqual(k.read('phieu-1'), { dong: 2 });
  k.remove('phieu-1');
  assert.equal(k.read('phieu-1'), undefined);
  st.setItem('app.nhap:x', '{hỏng');
  assert.equal(k.read('x'), undefined);
  const none = D.localDraftKeeper(null);
  none.write('a', 1); assert.equal(none.read('a'), undefined);
});

test('SUC-06a useKeptDraft: đọc bản giữ lúc dựng từ keeper của DockProvider; không có keeper ⇒ undefined', () => {
  const keeper = { read: (k) => (k === 'p1' ? { so: 'PT01' } : undefined), write: noop, remove: noop };
  const Probe = ({ k }) => { const d = D.useKeptDraft(k, { so: '' }); return h('i', null, JSON.stringify(d.restored ?? null)); };
  assert.equal(html(h(D.DockProvider, { current: '/quy', drafts: keeper }, h(Probe, { k: 'p1' }))), '<i>{&quot;so&quot;:&quot;PT01&quot;}</i>');
  assert.equal(html(h(Probe, { k: 'p1' })), '<i>null</i>');
});

const groups = [{ key: 'quy', label: 'Quỹ', sections: [{ items: [{ key: 'pt', label: 'Phiếu thu', href: '/quy/pt' }] }] }];
test('SUC-06a SideNav: width + onResize ⇒ tay nắm kéo rộng (separator, phím ← →); không truyền ⇒ như cũ', () => {
  assert.doesNotMatch(html(h(N.SideNav, { groups, current: '/', onNavigate: noop })), /bz-nav-grip|style="width/);
  const s = html(h(N.SideNav, { groups, current: '/', onNavigate: noop, width: 260, onResize: noop, minWidth: 180, maxWidth: 400 }));
  assert.match(s, /<aside class="bz-nav"[^>]*style="width:260px"/);
  assert.match(s, /class="bz-nav-grip" role="separator" aria-orientation="vertical"[^>]*aria-valuenow="260" aria-valuemin="180" aria-valuemax="400"/);
  assert.doesNotMatch(html(h(N.SideNav, { groups, current: '/', onNavigate: noop, width: 260, onResize: noop, collapsed: true })), /bz-nav-grip/, 'thu gọn thì không kéo');
  assert.equal(N.clampWidth(100, 180, 400), 180);
  assert.equal(N.clampWidth(999, 180, 400), 400);
  assert.equal(N.clampWidth(250.6, 180, 400), 251);
});

test('SUC-06a PageHeaderBar: một hàng nút biểu tượng có aria-label / title, thứ tự MH11, tên màn và đơn vị chỉ để in', () => {
  const s = html(h(P.PageHeaderBar, {
    title: 'Mua hàng', code: 'MH11', subtitle: 'Danh sách phiếu mua', orgName: 'Đơn vị A', actions: h('b', null, 'riêng'), extra: h('u', null, 'thêm'),
    onRefresh: noop, onPrint: true, onHelp: noop, exportSlot: h('s', null, 'xuất'), columnsSlot: h('q', null, 'cột'),
    icons: { refresh: h('svg', { 'data-i': 'r' }) }, buttonClassName: 'btn btn-icon',
  }));
  assert.match(s, /<div class="bz-pagebar-org">Đơn vị A<\/div><div class="bz-pagebar-title"><h1>Mua hàng<\/h1><span class="bz-pagebar-code">MH11<\/span><\/div>/);
  assert.match(s, /<b>riêng<\/b><u>thêm<\/u><button type="button" class="bz-pagebar-btn bz-page-refresh btn btn-icon" aria-label="Làm mới" title="Tải lại số liệu mới nhất của màn hình"><svg data-i="r"><\/svg><\/button><s>xuất<\/s><button type="button" class="bz-pagebar-btn bz-page-print btn btn-icon" aria-label="In"/);
  assert.match(s, /<q>cột<\/q><button type="button" class="bz-pagebar-btn bz-page-help btn btn-icon" aria-label="Hướng dẫn"/);
  assert.match(s, /aria-label="Về màn này: Danh sách phiếu mua"/);
  assert.doesNotMatch(s, />Làm mới<|>In<|>Hướng dẫn</, 'không nút chữ');
  assert.match(P.PAGE_HEADER_BAR_CSS, /\.bz-pagebar-title,\.bz-pagebar-org\{display:none\}/);
  assert.match(P.PAGE_HEADER_BAR_CSS, /@media print\{.*\.bz-pagebar-title\{display:flex/);
});

test('SUC-06a khung thẻ / cửa sổ / đầu trang không phụ thuộc kế toán; chữ mới có đủ vi + en', () => {
  for (const f of ['dock-kit', 'nav-kit', 'page-header-bar']) {
    const src = readFileSync(new URL(`../src/${f}.tsx`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /from ['"][^'"]*(ketoan|ledger|accounting|core\.draft)/i, f);
  }
  for (const k of ['tabs.next', 'tabs.close_others_title', 'tabs.blocked_close', 'nav.resize']) {
    assert.ok(SHELL_MESSAGES.vi[k] && SHELL_MESSAGES.en[k], k);
  }
});
