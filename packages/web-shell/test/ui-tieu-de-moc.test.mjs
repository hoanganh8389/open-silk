// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-10 06:25 PM Johnny Chu - Chu Hoàng Anh] S046-9 #593 — PageHeader: lớp ổn định cho từng nút, extra trong bz-page-extra, className cho đầu trang
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ui = await import('../dist/ui-kit.js');
const css = await import('../dist/ui-kit-css.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};

test('mỗi nút sẵn có một lớp riêng, không phụ thuộc chữ đã dịch', () => {
  const out = html(h(ui.PageHeader, { title: 'Phiếu thu', onRefresh: noop, onPrint: noop, onHelp: noop, labels: { refresh: 'Refresh', print: 'Print', help: 'Help' } }));
  assert.match(out, /<button type="button" class="bz-btn bz-page-refresh"/);
  assert.match(out, /<button type="button" class="bz-btn bz-page-print"/);
  assert.match(out, /<button type="button" class="bz-btn bz-page-help"/);
});

test('extra nằm trong bz-page-extra, đứng sau In / Hướng dẫn; không có extra ⇒ không có vỏ', () => {
  const out = html(h(ui.PageHeader, { title: 'Danh mục', onHelp: noop, extra: h('button', { className: 'khoi-phuc' }, 'Khôi phục') }));
  assert.match(out, /bz-page-help[^]*<span class="bz-page-extra"><button class="khoi-phuc">Khôi phục<\/button><\/span><\/div><\/header>$/);
  assert.doesNotMatch(html(h(ui.PageHeader, { title: 'Danh mục' })), /bz-page-extra/);
  assert.doesNotMatch(html(h(ui.PageHeader, { title: 'Danh mục', extra: false })), /bz-page-extra/);
});

test('className thêm vào thẻ đầu trang, giữ bz-page-head', () => {
  assert.match(html(h(ui.PageHeader, { title: 'Kho', className: 'man-kho' })), /^<header class="bz-page-head man-kho">/);
  assert.match(html(h(ui.PageHeader, { title: 'Kho' })), /^<header class="bz-page-head">/);
});

test('vỏ extra không đổi bố cục: display:contents', () => {
  const all = Object.values(css).filter((v) => typeof v === 'string').join('\n');
  assert.match(all, /\.bz-page-extra\{display:contents\}/);
});
