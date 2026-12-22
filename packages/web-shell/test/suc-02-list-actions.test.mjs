// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 11:26 AM Võ Hoàng] PHASE-008 SUC-02 — G3 CreateMenu / StatusChip, G4 luật bỏ chọn khi lọc / tải lại, chỗ cắm ListToolbar / RowActionMenu / BulkActionBar (= open-ketoan S047-46) (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const M = await import('../dist/list-actions-model.js');
const A = await import('../dist/list-actions.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const can = (p) => p !== 'po:create-return';
const PO = { id: 'po', label: 'Phiếu mua', run: noop };
const RET = { id: 'ret', label: 'Phiếu trả', permission: 'po:create-return', run: noop };
const SVC = { id: 'svc', label: 'Phiếu dịch vụ', run: noop };

test('G3 createMenuParts: có loại chính ⇒ phần chữ lập loại đó; loại không có quyền bị ẩn; còn loại khác thì có mũi tên', () => {
  const p = M.createMenuParts(PO, [PO, RET, SVC], undefined, { can });
  assert.equal(p.main.def.id, 'po');
  assert.deepEqual(p.options.map((a) => a.def.id), ['po', 'svc']);
  assert.equal(p.caret, true);
});

test('G3 createMenuParts: không loại chính ⇒ phần chữ mở danh sách; không lựa chọn nào ⇒ không mũi tên; không gì cả ⇒ null', () => {
  const all = M.createMenuParts(undefined, [PO, SVC], undefined);
  assert.equal(all.main, null); assert.equal(all.caret, true);
  const one = M.createMenuParts(PO, [], undefined);
  assert.equal(one.caret, false);
  assert.equal(M.createMenuParts(undefined, [RET], undefined, { can }), null, 'mọi lựa chọn bị ẩn vì quyền');
  assert.equal(M.createMenuParts(RET, [], undefined, { can }), null, 'loại chính không có quyền');
});

test('G3 trạng thái: currentStatus lấy mục đang chọn (không có thì mục đầu); statusText kèm số đếm theo bộ định dạng', () => {
  const items = [{ key: '', label: 'Tất cả', count: 1200 }, { key: 'lech', label: 'Lệch', count: 2, warn: true }, { key: 'nhap', label: 'Nháp' }];
  assert.equal(M.currentStatus(items, 'lech').key, 'lech');
  assert.equal(M.currentStatus(items, 'khong-co').key, '');
  assert.equal(M.currentStatus([], 'x'), undefined);
  assert.equal(M.statusText(items[0], (n) => n.toLocaleString('vi-VN')), 'Tất cả (1.200)');
  assert.equal(M.statusText(items[2]), 'Nháp');
});

test('G4 pruneSelection: giữ đúng các mã còn trong danh sách; không bớt gì thì trả lại đúng tập cũ (không vẽ lại thừa)', () => {
  const sel = new Set(['a', 'b', 'c']);
  assert.deepEqual([...M.pruneSelection(sel, ['a', 'c', 'd'])], ['a', 'c']);
  assert.equal(M.pruneSelection(sel, new Set(['a', 'b', 'c', 'd'])), sel);
  const none = new Set();
  assert.equal(M.pruneSelection(none, []), none);
});

test('G4 selectionAfter: áp lọc hoặc tải lại ⇒ xoá hết; danh sách đổi dòng ⇒ chỉ bỏ dòng đã rời', () => {
  const sel = new Set(['a', 'b']);
  assert.equal(M.selectionAfter('filter', sel, ['a', 'b']).size, 0);
  assert.equal(M.selectionAfter('reload', sel, ['a', 'b']).size, 0);
  assert.deepEqual([...M.selectionAfter('rows', sel, ['b'])], ['b']);
  const none = new Set();
  assert.equal(M.selectionAfter('filter', none, []), none, 'đang trống thì giữ nguyên tập');
});

test('G4 toggleSelection / selectAllIds: tích, bỏ tích, chọn hết, bỏ hết — không sửa tập cũ', () => {
  const sel = new Set(['a']);
  const on = M.toggleSelection(sel, 'b');
  assert.deepEqual([...on].sort(), ['a', 'b']); assert.equal(sel.size, 1);
  assert.deepEqual([...M.toggleSelection(on, 'a')], ['b']);
  assert.deepEqual([...M.toggleSelection(on, 'a', true)].sort(), ['a', 'b']);
  assert.deepEqual([...M.selectAllIds(['x', 'y'], true)], ['x', 'y']);
  assert.equal(M.selectAllIds(['x'], false).size, 0);
});

test('useSelection: vẽ lần đầu trống, cột ô tích dùng được ngay', () => {
  let got;
  const Probe = () => { got = A.useSelection([{ id: 'a' }, { id: 'b' }], (r) => r.id, { resetOn: ['f1'] }); return null; };
  html(h(Probe));
  assert.equal(got.count, 0); assert.deepEqual(got.rows, []); assert.equal(got.all, false); assert.equal(got.has('a'), false);
  for (const k of ['toggle', 'setAll', 'set', 'clear']) assert.equal(typeof got[k], 'function', k);
});

test('ListToolbar: mặc định không đổi; start đứng trước các nhóm; className cộng thêm; renderAction thay nút; icon nhận phần tử', () => {
  const acts = [{ id: 'nap', label: 'Làm mới', group: 'utility', icon: h('svg', { className: 'ic' }), className: 'btn-nap', run: noop }];
  const base = html(h(A.ListToolbar, { actions: acts }));
  assert.match(base, /^<div class="bz-actbar" role="toolbar"/);
  assert.match(base, /<button type="button" data-act="nap" aria-label="Làm mới" class="bz-btn btn-nap"><span aria-hidden="true"><svg class="ic"><\/svg><\/span><\/button>/);
  const slot = html(h(A.ListToolbar, { actions: acts, start: h('i', { id: 'trai' }), className: 'ct-toolbar' }));
  assert.match(slot, /^<div class="bz-actbar ct-toolbar" role="toolbar" aria-label="[^"]+"><i id="trai"><\/i><div class="bz-actbar-group bz-actbar-utility"/);
  const own = html(h(A.ListToolbar, { actions: acts, renderAction: (a, c) => h('button', { className: 'nut-icon', 'data-tip': a.def.label, 'data-locked': String(c.locked) }) }));
  assert.match(own, /<button class="nut-icon" data-tip="Làm mới" data-locked="false"><\/button>/);
  assert.doesNotMatch(own, /bz-btn/);
});

test('ListToolbar: nút không có quyền thì ẩn; keepWhenDenied thì khoá và nói vì sao', () => {
  const out = html(h(A.ListToolbar, { can, actions: [RET, { ...RET, id: 'ret2', keepWhenDenied: true, deniedReason: 'Chưa có quyền lập phiếu trả' }] }));
  assert.doesNotMatch(out, /data-act="ret"/);
  assert.match(out, /title="Chưa có quyền lập phiếu trả"><button type="button" data-act="ret2"[^>]*disabled=""/);
});

test('RowActionMenu: mặc định không đổi (⋮); primary vẽ nút chính; trigger thay ⋮; children vào menu khi mở; anchor end neo mép phải', () => {
  const acts = [{ id: 'in', label: 'In phiếu', run: noop }];
  assert.match(html(h(A.RowActionMenu, { row: 1, actions: acts })), /^<span class="bz-rowmenu"><button type="button" class="bz-rowmenu-btn" aria-haspopup="menu" aria-expanded="false" aria-label="[^"]+" title="[^"]+">⋮<\/button><\/span>$/);
  const own = html(h(A.RowActionMenu, { row: 1, actions: acts, primary: { id: 'xem', label: 'Xem', run: noop }, trigger: h('svg', { className: 'v' }), className: 'ct-chuc-nang', primaryClass: 'ct-xem', buttonClass: 'ct-xem-mui' }));
  assert.match(own, /^<span class="bz-rowmenu ct-chuc-nang"><button type="button" class="ct-xem" data-act="xem">Xem<\/button><button type="button" class="ct-xem-mui" aria-haspopup="menu"[^>]*><svg class="v"><\/svg><\/button><\/span>$/);
  const open = html(h(A.RowActionMenu, { row: 1, actions: [], initialOpen: true, anchor: 'end', menuClass: 'ct-dong-menu', children: h('button', { className: 'ct-dong-muc' }, 'Huỷ') }));
  assert.match(open, /<div class="bz-rowmenu-pop ct-dong-menu" role="menu" style="right:0;top:0"><button class="ct-dong-muc">Huỷ<\/button><\/div>/);
  assert.equal(html(h(A.RowActionMenu, { row: 1, actions: [] })), '', 'không việc nào ⇒ không vẽ như cũ');
  assert.match(html(h(A.RowActionMenu, { row: 1, actions: [], primary: { id: 'xem', label: 'Xem', run: noop } })), /^<span class="bz-rowmenu"><button type="button" class="bz-rowmenu-primary" data-act="xem">Xem<\/button><\/span>$/, 'chỉ nút chính ⇒ không mũi tên');
});

test('BulkActionBar: mặc định không đổi; label / clearLabel / clearFirst / children / className cho app giữ khuôn riêng', () => {
  const base = html(h(A.BulkActionBar, { ids: ['a', 'b'], actions: [], onSelect: noop }));
  assert.match(base, /<div class="bz-bulkbar"><div class="bz-bulkbar-row" role="toolbar" aria-label="[^"]+"><b>2 dòng đã chọn<\/b><button type="button" class="bz-btn bz-btn-ghost bz-btn-sm">Bỏ chọn<\/button><\/div><\/div>/);
  const own = html(h(A.BulkActionBar, { ids: ['a'], actions: [], onSelect: noop, label: 'Đã chọn 1', clearLabel: 'Bỏ chọn hết', clearFirst: true, clearClass: 'lk', className: 'uxc-chon-bar', children: h('i', { id: 'viec' }) }));
  assert.match(own, /<div class="bz-bulkbar uxc-chon-bar"><div class="bz-bulkbar-row" role="toolbar" aria-label="[^"]+"><b>Đã chọn 1<\/b><button type="button" class="lk">Bỏ chọn hết<\/button><i id="viec"><\/i><\/div><\/div>/);
});

test('CreateMenu: phần chữ + mũi tên; không lựa chọn ⇒ không mũi tên; không gì cả ⇒ không vẽ; mở ⇒ mục theo quyền', () => {
  const split = html(h(A.CreateMenu, { primary: PO, options: [PO, SVC] }));
  assert.match(split, /^<span class="bz-create"><button type="button" class="bz-create-main" data-act="po" title="Phiếu mua">Thêm<\/button><button type="button" class="bz-create-caret" aria-haspopup="menu" aria-expanded="false" aria-label="Chọn loại khác" title="Chọn loại khác">▾<\/button><\/span>$/);
  assert.doesNotMatch(html(h(A.CreateMenu, { primary: PO, options: [] })), /bz-create-caret/);
  assert.equal(html(h(A.CreateMenu, { options: [RET], can })), '');
  const open = html(h(A.CreateMenu, { options: [PO, RET, SVC], can, initialOpen: true, label: 'Lập', icon: h('svg', { className: 'plus' }), mainClass: 'btn ct-them-chinh', menuClass: 'ct-them-menu' }));
  assert.match(open, /<button type="button" class="btn ct-them-chinh" aria-haspopup="menu" aria-expanded="true" title="Chọn loại khác"><svg class="plus"><\/svg>Lập<\/button>/);
  assert.match(open, /<div class="bz-create-pop ct-them-menu" role="menu"[^>]*><button type="button" role="menuitem" data-act="po" tabindex="0">Phiếu mua<\/button><button type="button" role="menuitem" data-act="svc" tabindex="-1">Phiếu dịch vụ<\/button><\/div>/);
});

test('StatusChip: chip ghi nhãn + mục đang chọn kèm số; mở ⇒ mọi mục, mục chọn aria-checked, mục cảnh báo có lớp riêng', () => {
  const items = [{ key: '', label: 'Tất cả', count: 12 }, { key: 'lech', label: 'Lệch', count: 2, warn: true, title: 'Sổ khác kho' }];
  const chip = html(h(A.StatusChip, { label: 'Tình trạng', items, value: 'lech', onChange: noop }));
  assert.match(chip, /^<span class="bz-statuschip"><button type="button" class="bz-statuschip-btn" aria-haspopup="menu" aria-expanded="false" title="Sổ khác kho"><span class="bz-statuschip-label">Tình trạng<\/span> <b>Lệch \(2\)<\/b> ▾<\/button><\/span>$/);
  const open = html(h(A.StatusChip, { label: 'Tình trạng', items, value: '', onChange: noop, initialOpen: true, className: 'ct-chi-nhanh' }));
  assert.match(open, /<button type="button" role="menuitemradio" aria-checked="true" tabindex="0">Tất cả \(12\)<\/button><button type="button" role="menuitemradio" aria-checked="false" tabindex="-1" title="Sổ khác kho" class="bz-statuschip-warn">Lệch \(2\)<\/button>/);
  assert.equal(html(h(A.StatusChip, { label: 'x', items: [], value: '', onChange: noop })), '');
});

test('chữ mới có đủ vi và en', () => {
  for (const k of ['act.create', 'act.create_more', 'act.status']) {
    assert.ok(SHELL_MESSAGES.vi[k], `vi ${k}`); assert.ok(SHELL_MESSAGES.en[k], `en ${k}`);
  }
});
