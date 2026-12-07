// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 12:12 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 2 — PageHeader của open-ketoan về lõi:
//   cùng props vẽ (title · code · subtitle · note · actions), Làm mới / In / Hướng dẫn chỉ hiện khi app cắm hàm, tên đơn vị chỉ khi in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ui = await import('../dist/ui-kit.js');
const W = await import('../dist/index.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

test('PageHeader: tên + mã + mô tả rê chuột + ghi chú + nút của màn; không cắm hàm ⇒ không có Làm mới / In / Hướng dẫn', () => {
  const out = html(h(ui.PageHeader, { title: 'Phiếu thu', code: 'TC01', subtitle: 'Ghi nhận tiền thu vào quỹ', note: 'Kỳ 11/2026', actions: h('button', null, '+ Thêm') }));
  assert.match(out, /^<header class="bz-page-head">/);
  assert.match(out, /<h1>Phiếu thu<\/h1><span class="bz-page-code">TC01<\/span>/);
  assert.match(out, /title="Ghi nhận tiền thu vào quỹ" aria-label="Về màn này: Ghi nhận tiền thu vào quỹ"/);
  assert.match(out, /<p class="bz-page-note">Kỳ 11\/2026<\/p>/);
  assert.match(out, /<button>\+ Thêm<\/button>/);
  for (const w of ['Làm mới', '>In<', 'Hướng dẫn', 'bz-print-org']) assert.ok(!out.includes(w), `không cắm hàm mà vẫn có ${w}`);
});

test('PageHeader: cắm hàm ⇒ Làm mới (xoay khi đang nạp) đứng trước nút màn; In, Hướng dẫn, nút riêng đứng sau; tên đơn vị chỉ để in', () => {
  const out = html(h(ui.PageHeader, { title: 'Sổ quỹ', code: 'TC10', orgName: 'Công ty Hoa Mai', actions: h('button', null, 'Xuất'),
    onRefresh() {}, refreshing: true, onPrint: true, onHelp() {}, extra: h('button', null, 'Khôi phục dữ liệu chuẩn') }));
  assert.match(out, /<div class="bz-print-org">Công ty Hoa Mai<\/div>/);
  const order = ['Làm mới', '>Xuất<', '> In<', 'Hướng dẫn', 'Khôi phục dữ liệu chuẩn'].map((w) => out.indexOf(w));
  assert.ok(order.every((p) => p > 0), `thiếu nút: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'thứ tự nút như open-ketoan');
  assert.match(out, /class="bz-page-ico bz-spin"/);
  assert.match(out, /data-refreshing=""/);
  assert.ok(!html(h(ui.PageHeader, { title: 'x', onRefresh() {} })).includes('bz-spin'), 'không nạp thì không xoay');
  assert.match(ui.UI_KIT_CSS, /@media print\{\.bz-print-org\{display:block[^}]*\}\.bz-page-actions,\.bz-page-info\{display:none\}\}/);
});

test('PageHeader: chữ nút theo ngôn ngữ của provider', () => {
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(ui.PageHeader, { title: 'Receipts', subtitle: 's', onRefresh() {}, onPrint() {}, onHelp() {} })));
  for (const w of ['Refresh', 'Print', 'Guide', 'About this screen: s']) assert.ok(en.includes(w), `thiếu ${w}`);
});
